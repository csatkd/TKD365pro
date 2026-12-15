'use client';
import React, { useState, useCallback, useId } from 'react';
import TopBar from '@/components/TopBar';
import Link from '@/lib/next-compat/link';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Trophy, Calendar, MapPin, Shield, Plus, Trash2, Save, Send, ArrowLeft, CheckCircle2, Swords, Star, Layers, FileText, Globe, LayoutGrid, Timer, ChevronRight, Info, RefreshCw, Users,  } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'Kyorugi' | 'Poomsae' | 'Casse';
type CompLevel = 'National' | 'Régional' | 'Local' | 'International' | 'Interclubs';

interface TatamiSlot {
  id: string;
  number: number;
  label: string;
  discipline: Discipline;
  capacity: number;
  isActive: boolean;
}

interface RegistrationDeadline {
  id: string;
  label: string;
  deadline: string;
  time: string;
  type: 'athlete' | 'club' | 'late';
  description: string;
}

interface CompetitionForm {
  name: string;
  discipline: Discipline;
  level: CompLevel;
  dateStart: string;
  timeStart: string;
  dateEnd: string;
  timeEnd: string;
  venue: string;
  city: string;
  address: string;
  organizer: string;
  description: string;
  capacity: number;
  tatamiSlots: TatamiSlot[];
  registrationDeadlines: RegistrationDeadline[];
  requireMedicalCert: boolean;
  requireLicence: boolean;
  requireFederalInsurance: boolean;
  contactEmail: string;
  contactPhone: string;
  isPublic: boolean;
  lateRegistrationAllowed: boolean;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const DISCIPLINES: Discipline[] = ['Kyorugi', 'Poomsae', 'Casse'];

const DISCIPLINE_META: Record<Discipline, {
  icon: React.ReactNode;
  color: string;
  active: string;
  desc: string;
  bg: string;
  ring: string;
}> = {
  Kyorugi: {
    icon: <Swords className="w-5 h-5" />,
    color: 'border-orange-200 text-orange-700',
    active: 'bg-orange-500 text-white border-transparent shadow-md',
    desc: 'Combat — catégories de poids',
    bg: 'bg-orange-50',
    ring: 'ring-orange-400',
  },
  Poomsae: {
    icon: <Star className="w-5 h-5" />,
    color: 'border-blue-200 text-blue-700',
    active: 'bg-blue-600 text-white border-transparent shadow-md',
    desc: 'Formes — individuel & équipe',
    bg: 'bg-blue-50',
    ring: 'ring-blue-400',
  },
  Casse: {
    icon: <Layers className="w-5 h-5" />,
    color: 'border-purple-200 text-purple-700',
    active: 'bg-purple-600 text-white border-transparent shadow-md',
    desc: 'Cassage — vitesse & puissance',
    bg: 'bg-purple-50',
    ring: 'ring-purple-400',
  },
};

const LEVELS: CompLevel[] = ['National', 'Régional', 'Local', 'International', 'Interclubs'];

const DEADLINE_TYPE_LABELS: Record<RegistrationDeadline['type'], { label: string; color: string }> = {
  athlete: { label: 'Athlètes', color: 'bg-blue-100 text-blue-700' },
  club: { label: 'Clubs', color: 'bg-green-100 text-green-700' },
  late: { label: 'Tardive', color: 'bg-amber-100 text-amber-700' },
};

const DEFAULT_DEADLINE_LABELS = [
  'Clôture inscriptions athlètes',
  'Clôture inscriptions clubs',
  'Délai paiement frais',
  'Inscriptions tardives',
  'Dépôt documents médicaux',
];

const defaultForm: CompetitionForm = {
  name: '',
  discipline: 'Kyorugi',
  level: 'Régional',
  dateStart: '',
  timeStart: '08:00',
  dateEnd: '',
  timeEnd: '18:00',
  venue: '',
  city: '',
  address: '',
  organizer: '',
  description: '',
  capacity: 128,
  tatamiSlots: [],
  registrationDeadlines: [],
  requireMedicalCert: true,
  requireLicence: true,
  requireFederalInsurance: true,
  contactEmail: '',
  contactPhone: '',
  isPublic: true,
  lateRegistrationAllowed: false,
};

// ─── Steps ────────────────────────────────────────────────────────────────────

const STEPS = [
  { id: 1, label: 'Discipline & Infos', icon: <Trophy className="w-4 h-4" /> },
  { id: 2, label: 'Tatamis / Rings', icon: <LayoutGrid className="w-4 h-4" /> },
  { id: 3, label: 'Délais d\'inscription', icon: <Timer className="w-4 h-4" /> },
  { id: 4, label: 'Récapitulatif', icon: <CheckCircle2 className="w-4 h-4" /> },
];

// ─── Component ────────────────────────────────────────────────────────────────

export default function FederationCompetitionCreationPage() {
  const { user } = useAuth();
  const { toasts, addToast, removeToast } = useToast();
  const [step, setStep] = useState(1);
  const [form, setForm] = useState<CompetitionForm>(defaultForm);
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const uid = useId();

  const updateForm = useCallback(<K extends keyof CompetitionForm>(key: K, value: CompetitionForm[K]) => {
    setForm(prev => ({ ...prev, [key]: value }));
  }, []);

  // ─── Tatami Slots ────────────────────────────────────────────────────────────

  const addTatami = useCallback(() => {
    const num = form.tatamiSlots.length + 1;
    const newTatami: TatamiSlot = {
      id: `tatami-${Date.now()}`,
      number: num,
      label: `Tatami ${num}`,
      discipline: form.discipline,
      capacity: 2,
      isActive: true,
    };
    setForm(prev => ({ ...prev, tatamiSlots: [...prev.tatamiSlots, newTatami] }));
  }, [form.tatamiSlots.length, form.discipline]);

  const updateTatami = useCallback((id: string, key: keyof TatamiSlot, value: unknown) => {
    setForm(prev => ({
      ...prev,
      tatamiSlots: prev.tatamiSlots.map(t => t.id === id ? { ...t, [key]: value } : t),
    }));
  }, []);

  const removeTatami = useCallback((id: string) => {
    setForm(prev => ({ ...prev, tatamiSlots: prev.tatamiSlots.filter(t => t.id !== id) }));
  }, []);

  const generateTatamis = useCallback((count: number) => {
    const tatamis: TatamiSlot[] = Array.from({ length: count }, (_, i) => ({
      id: `tatami-gen-${i + 1}-${Date.now() + i}`,
      number: i + 1,
      label: `Tatami ${i + 1}`,
      discipline: form.discipline,
      capacity: 2,
      isActive: true,
    }));
    setForm(prev => ({ ...prev, tatamiSlots: tatamis }));
  }, [form.discipline]);

  // ─── Registration Deadlines ──────────────────────────────────────────────────

  const addDeadline = useCallback(() => {
    const newDeadline: RegistrationDeadline = {
      id: `dl-${Date.now()}`,
      label: DEFAULT_DEADLINE_LABELS[form.registrationDeadlines.length % DEFAULT_DEADLINE_LABELS.length],
      deadline: '',
      time: '23:59',
      type: 'athlete',
      description: '',
    };
    setForm(prev => ({ ...prev, registrationDeadlines: [...prev.registrationDeadlines, newDeadline] }));
  }, [form.registrationDeadlines.length]);

  const updateDeadline = useCallback((id: string, key: keyof RegistrationDeadline, value: unknown) => {
    setForm(prev => ({
      ...prev,
      registrationDeadlines: prev.registrationDeadlines.map(d => d.id === id ? { ...d, [key]: value } : d),
    }));
  }, []);

  const removeDeadline = useCallback((id: string) => {
    setForm(prev => ({ ...prev, registrationDeadlines: prev.registrationDeadlines.filter(d => d.id !== id) }));
  }, []);

  // ─── Save ────────────────────────────────────────────────────────────────────

  const handleSave = useCallback(async (publish = false) => {
    if (!form.name.trim()) {
      addToast('Le nom de la compétition est requis.', 'error');
      setStep(1);
      return;
    }
    if (!form.dateStart) {
      addToast('La date de début est requise.', 'error');
      setStep(1);
      return;
    }
    setSaving(true);
    try {
      const supabase = createClient();

      // Build registration_deadline from first athlete deadline
      const athleteDeadline = form.registrationDeadlines.find(d => d.type === 'athlete');

      const payload = {
        name: form.name,
        comp_type: form.discipline,
        status: 'à venir' as const,
        date_start: form.dateStart,
        date_end: form.dateEnd || form.dateStart,
        registration_deadline: athleteDeadline?.deadline ?? null,
        venue: form.venue,
        city: form.city,
        address: form.address,
        organizer: form.organizer,
        capacity: form.capacity,
        tatami_count: form.tatamiSlots.length,
        tatami_configs: form.tatamiSlots,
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

      // Insert phase dates for registration deadlines
      if (form.registrationDeadlines.length > 0 && competitionId) {
        if (savedId) {
          await supabase.from('competition_phase_dates').delete().eq('competition_id', competitionId);
        }
        const phasePayload = form.registrationDeadlines
          .filter(d => d.deadline)
          .map((d, idx) => ({
            competition_id: competitionId,
            label: d.label,
            phase_date: d.deadline,
            phase_time: d.time,
            description: d.description || `Délai ${DEADLINE_TYPE_LABELS[d.type].label}`,
            sort_order: idx,
            created_by: user?.id ?? null,
          }));
        if (phasePayload.length > 0) {
          const { error: phaseError } = await supabase.from('competition_phase_dates').insert(phasePayload);
          if (phaseError) throw phaseError;
        }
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

  const canProceed = (fromStep: number): boolean => {
    if (fromStep === 1) return form.name.trim().length > 0 && form.dateStart.length > 0;
    return true;
  };

  const discMeta = DISCIPLINE_META[form.discipline];

  // ─── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-4xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex items-center gap-3 mb-6">
          <Link
            href="/federation-management-panel"
            className="p-2 rounded-lg hover:bg-gray-100 transition-colors text-gray-500"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              <Trophy className="w-6 h-6 text-orange-500 flex-shrink-0" />
              Nouvelle Compétition — Panneau Fédéral
            </h1>
            <p className="text-sm text-gray-500 mt-0.5">
              Discipline, créneaux tatamis, date/heure & délais d'inscription athlètes
            </p>
          </div>
          {savedId && (
            <span className="flex items-center gap-1.5 text-xs bg-green-50 text-green-700 border border-green-200 px-3 py-1.5 rounded-full font-medium whitespace-nowrap">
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

        {/* ── STEP 1: Discipline & Infos ──────────────────────────────────────── */}
        {step === 1 && (
          <div className="space-y-6">
            {/* Discipline Selector */}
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
                    <span className={`text-xs text-center leading-tight ${form.discipline === d ? 'opacity-80' : 'opacity-60'}`}>
                      {DISCIPLINE_META[d].desc}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* General Info */}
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
              </div>
            </div>

            {/* Date & Time */}
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <h2 className="text-base font-semibold text-gray-900 mb-4 flex items-center gap-2">
                <Calendar className="w-4 h-4 text-gray-500" /> Date & Heure
              </h2>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Date début <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="date"
                    value={form.dateStart}
                    onChange={e => updateForm('dateStart', e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Heure début</label>
                  <input
                    type="time"
                    value={form.timeStart}
                    onChange={e => updateForm('timeStart', e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Date fin</label>
                  <input
                    type="date"
                    value={form.dateEnd}
                    onChange={e => updateForm('dateEnd', e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Heure fin</label>
                  <input
                    type="time"
                    value={form.timeEnd}
                    onChange={e => updateForm('timeEnd', e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                  />
                </div>
              </div>
            </div>

            {/* Venue */}
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <h2 className="text-base font-semibold text-gray-900 mb-4 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-gray-500" /> Lieu
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Salle / Complexe</label>
                  <input
                    type="text"
                    value={form.venue}
                    onChange={e => updateForm('venue', e.target.value)}
                    placeholder="Salle omnisports..."
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Ville</label>
                  <input
                    type="text"
                    value={form.city}
                    onChange={e => updateForm('city', e.target.value)}
                    list="ci-municipalities"
                    placeholder="Commune"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Adresse complète</label>
                  <input
                    type="text"
                    value={form.address}
                    onChange={e => updateForm('address', e.target.value)}
                    placeholder="Rue, quartier..."
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                  />
                </div>
              </div>
            </div>

            {/* Settings */}
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <h2 className="text-base font-semibold text-gray-900 mb-4 flex items-center gap-2">
                <Shield className="w-4 h-4 text-gray-500" /> Paramètres & Prérequis
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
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
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Email contact</label>
                  <input
                    type="email"
                    value={form.contactEmail}
                    onChange={e => updateForm('contactEmail', e.target.value)}
                    placeholder="fitkd@aviso.ci"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                  />
                </div>
              </div>
              <div className="space-y-2">
                {[
                  { key: 'requireMedicalCert' as const, label: 'Certificat médical obligatoire' },
                  { key: 'requireLicence' as const, label: 'Licence fédérale obligatoire' },
                  { key: 'requireFederalInsurance' as const, label: 'Assurance fédérale obligatoire' },
                  { key: 'isPublic' as const, label: 'Compétition publique (visible sur le portail)' },
                  { key: 'lateRegistrationAllowed' as const, label: 'Autoriser les inscriptions tardives' },
                ].map(({ key, label }) => (
                  <div key={key} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg border border-gray-100">
                    <span className="text-sm text-gray-700">{label}</span>
                    <button
                      onClick={() => updateForm(key, !form[key])}
                      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${form[key] ? 'bg-orange-500' : 'bg-gray-300'}`}
                    >
                      <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${form[key] ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ── STEP 2: Tatami Slots ────────────────────────────────────────────── */}
        {step === 2 && (
          <div className="space-y-6">
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2">
                  <LayoutGrid className="w-4 h-4 text-orange-500" />
                  Créneaux Tatamis / Rings
                  <span className="ml-2 text-xs bg-orange-100 text-orange-700 px-2 py-0.5 rounded-full font-medium">
                    {form.tatamiSlots.length} tatami{form.tatamiSlots.length !== 1 ? 's' : ''}
                  </span>
                </h2>
                <button
                  onClick={addTatami}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-white bg-orange-500 rounded-lg hover:bg-orange-600 transition-colors"
                >
                  <Plus className="w-4 h-4" /> Ajouter
                </button>
              </div>

              {/* Quick generate */}
              <div className="flex items-center gap-2 mb-5 p-3 bg-gray-50 rounded-lg border border-gray-200">
                <RefreshCw className="w-4 h-4 text-gray-400 flex-shrink-0" />
                <span className="text-sm text-gray-600">Générer rapidement :</span>
                {[2, 4, 6, 8, 10].map(n => (
                  <button
                    key={n}
                    onClick={() => generateTatamis(n)}
                    className="px-2.5 py-1 text-xs font-semibold bg-white border border-gray-300 rounded-md hover:bg-orange-50 hover:border-orange-300 hover:text-orange-700 transition-colors"
                  >
                    {n}
                  </button>
                ))}
                <span className="text-xs text-gray-400">tatamis</span>
              </div>

              {form.tatamiSlots.length === 0 ? (
                <div className="py-12 text-center border-2 border-dashed border-gray-200 rounded-xl">
                  <LayoutGrid className="w-10 h-10 text-gray-300 mx-auto mb-3" />
                  <p className="text-sm text-gray-500 font-medium">Aucun tatami configuré</p>
                  <p className="text-xs text-gray-400 mt-1">Ajoutez des tatamis ou utilisez la génération rapide</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {form.tatamiSlots.map((t, idx) => (
                    <div key={t.id} className="border border-gray-200 rounded-xl p-4 bg-gray-50">
                      <div className="flex items-center gap-3 mb-3">
                        <span className="w-7 h-7 rounded-full bg-orange-500 text-white text-xs font-bold flex items-center justify-center flex-shrink-0">
                          {t.number}
                        </span>
                        <div className="flex-1 grid grid-cols-2 md:grid-cols-4 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-gray-500 mb-1">Libellé</label>
                            <input
                              type="text"
                              value={t.label}
                              onChange={e => updateTatami(t.id, 'label', e.target.value)}
                              className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-orange-400"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-gray-500 mb-1">Discipline</label>
                            <select
                              value={t.discipline}
                              onChange={e => updateTatami(t.id, 'discipline', e.target.value as Discipline)}
                              className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-orange-400"
                            >
                              {DISCIPLINES.map(d => <option key={d} value={d}>{d}</option>)}
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-gray-500 mb-1">Capacité (matchs)</label>
                            <input
                              type="number"
                              min={1}
                              value={t.capacity}
                              onChange={e => updateTatami(t.id, 'capacity', parseInt(e.target.value) || 1)}
                              className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-orange-400"
                            />
                          </div>
                          <div className="flex items-end gap-2">
                            <div className="flex-1">
                              <label className="block text-xs font-medium text-gray-500 mb-1">Statut</label>
                              <button
                                onClick={() => updateTatami(t.id, 'isActive', !t.isActive)}
                                className={`w-full px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                                  t.isActive
                                    ? 'bg-green-50 border-green-200 text-green-700' :'bg-gray-100 border-gray-200 text-gray-500'
                                }`}
                              >
                                {t.isActive ? '✓ Actif' : '✗ Inactif'}
                              </button>
                            </div>
                            <button
                              onClick={() => removeTatami(t.id)}
                              className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors mb-0.5"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Summary */}
            {form.tatamiSlots.length > 0 && (
              <div className="bg-orange-50 border border-orange-200 rounded-xl p-4">
                <div className="flex items-start gap-3">
                  <Info className="w-4 h-4 text-orange-500 mt-0.5 flex-shrink-0" />
                  <div className="text-sm text-orange-800">
                    <p className="font-medium mb-1">Récapitulatif tatamis</p>
                    <div className="flex flex-wrap gap-3 text-xs">
                      <span>{form.tatamiSlots.filter(t => t.isActive).length} actif{form.tatamiSlots.filter(t => t.isActive).length !== 1 ? 's' : ''}</span>
                      <span>·</span>
                      {DISCIPLINES.map(d => {
                        const count = form.tatamiSlots.filter(t => t.discipline === d).length;
                        return count > 0 ? <span key={d}>{count} {d}</span> : null;
                      })}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── STEP 3: Registration Deadlines ─────────────────────────────────── */}
        {step === 3 && (
          <div className="space-y-6">
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2">
                  <Timer className="w-4 h-4 text-orange-500" />
                  Délais d'inscription
                  <span className="ml-2 text-xs bg-orange-100 text-orange-700 px-2 py-0.5 rounded-full font-medium">
                    {form.registrationDeadlines.length} délai{form.registrationDeadlines.length !== 1 ? 's' : ''}
                  </span>
                </h2>
                <button
                  onClick={addDeadline}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-white bg-orange-500 rounded-lg hover:bg-orange-600 transition-colors"
                >
                  <Plus className="w-4 h-4" /> Ajouter un délai
                </button>
              </div>

              {/* Quick add presets */}
              <div className="flex flex-wrap gap-2 mb-5 p-3 bg-gray-50 rounded-lg border border-gray-200">
                <span className="text-xs text-gray-500 self-center mr-1">Ajouter rapidement :</span>
                {[
                  { label: 'Clôture athlètes', type: 'athlete' as const },
                  { label: 'Clôture clubs', type: 'club' as const },
                  { label: 'Inscriptions tardives', type: 'late' as const },
                ].map(preset => (
                  <button
                    key={preset.type}
                    onClick={() => {
                      const newDeadline: RegistrationDeadline = {
                        id: `dl-${Date.now()}-${preset.type}`,
                        label: preset.label,
                        deadline: '',
                        time: '23:59',
                        type: preset.type,
                        description: '',
                      };
                      setForm(prev => ({ ...prev, registrationDeadlines: [...prev.registrationDeadlines, newDeadline] }));
                    }}
                    className="px-2.5 py-1 text-xs font-medium bg-white border border-gray-300 rounded-md hover:bg-orange-50 hover:border-orange-300 hover:text-orange-700 transition-colors"
                  >
                    + {preset.label}
                  </button>
                ))}
              </div>

              {form.registrationDeadlines.length === 0 ? (
                <div className="py-12 text-center border-2 border-dashed border-gray-200 rounded-xl">
                  <Timer className="w-10 h-10 text-gray-300 mx-auto mb-3" />
                  <p className="text-sm text-gray-500 font-medium">Aucun délai configuré</p>
                  <p className="text-xs text-gray-400 mt-1">Ajoutez des délais d'inscription pour les athlètes et clubs</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {form.registrationDeadlines.map(d => (
                    <div key={d.id} className="border border-gray-200 rounded-xl p-4 bg-gray-50">
                      <div className="flex items-start gap-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold flex-shrink-0 mt-1 ${DEADLINE_TYPE_LABELS[d.type].color}`}>
                          {DEADLINE_TYPE_LABELS[d.type].label}
                        </span>
                        <div className="flex-1 grid grid-cols-1 md:grid-cols-3 gap-3">
                          <div className="md:col-span-1">
                            <label className="block text-xs font-medium text-gray-500 mb-1">Libellé</label>
                            <input
                              type="text"
                              value={d.label}
                              onChange={e => updateDeadline(d.id, 'label', e.target.value)}
                              className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-orange-400"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-gray-500 mb-1">Date limite</label>
                            <input
                              type="date"
                              value={d.deadline}
                              onChange={e => updateDeadline(d.id, 'deadline', e.target.value)}
                              className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-orange-400"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-gray-500 mb-1">Heure limite</label>
                            <input
                              type="time"
                              value={d.time}
                              onChange={e => updateDeadline(d.id, 'time', e.target.value)}
                              className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-orange-400"
                            />
                          </div>
                          <div className="md:col-span-2">
                            <label className="block text-xs font-medium text-gray-500 mb-1">Type</label>
                            <div className="flex gap-2">
                              {(['athlete', 'club', 'late'] as const).map(t => (
                                <button
                                  key={t}
                                  onClick={() => updateDeadline(d.id, 'type', t)}
                                  className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors ${
                                    d.type === t
                                      ? DEADLINE_TYPE_LABELS[t].color + 'border-transparent' :'bg-white border-gray-200 text-gray-500 hover:bg-gray-100'
                                  }`}
                                >
                                  {DEADLINE_TYPE_LABELS[t].label}
                                </button>
                              ))}
                            </div>
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-gray-500 mb-1">Note</label>
                            <input
                              type="text"
                              value={d.description}
                              onChange={e => updateDeadline(d.id, 'description', e.target.value)}
                              placeholder="Optionnel..."
                              className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-orange-400"
                            />
                          </div>
                        </div>
                        <button
                          onClick={() => removeDeadline(d.id)}
                          className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors flex-shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Info banner */}
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
              <div className="flex items-start gap-3">
                <Info className="w-4 h-4 text-blue-500 mt-0.5 flex-shrink-0" />
                <div className="text-sm text-blue-800">
                  <p className="font-medium mb-1">Délais d'inscription athlètes</p>
                  <p className="text-xs text-blue-700">
                    Le premier délai de type <strong>Athlètes</strong> sera utilisé comme date de clôture principale des inscriptions.
                    Les délais tardifs s'appliquent si l'option "Inscriptions tardives" est activée.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── STEP 4: Summary ─────────────────────────────────────────────────── */}
        {step === 4 && (
          <div className="space-y-4">
            {/* Competition summary card */}
            <div className={`rounded-xl border-2 p-6 ${discMeta.bg} ${discMeta.color}`}>
              <div className="flex items-start gap-4">
                <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${form.discipline === 'Kyorugi' ? 'bg-orange-500' : form.discipline === 'Poomsae' ? 'bg-blue-600' : 'bg-purple-600'} text-white`}>
                  {discMeta.icon}
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-lg font-bold text-gray-900 truncate">{form.name || '(Sans nom)'}</h3>
                  <div className="flex flex-wrap gap-2 mt-1">
                    <span className="text-xs font-medium px-2 py-0.5 bg-white/70 rounded-full">{form.discipline}</span>
                    <span className="text-xs font-medium px-2 py-0.5 bg-white/70 rounded-full">{form.level}</span>
                    {form.isPublic && <span className="text-xs font-medium px-2 py-0.5 bg-white/70 rounded-full flex items-center gap-1"><Globe className="w-3 h-3" /> Public</span>}
                  </div>
                </div>
              </div>
            </div>

            {/* Details grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Dates */}
              <div className="bg-white rounded-xl border border-gray-200 p-4">
                <h4 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-orange-400" /> Dates & Horaires
                </h4>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-500">Début</span>
                    <span className="font-medium text-gray-800">
                      {form.dateStart ? `${new Date(form.dateStart).toLocaleDateString('fr-FR')} à ${form.timeStart}` : '—'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500">Fin</span>
                    <span className="font-medium text-gray-800">
                      {form.dateEnd ? `${new Date(form.dateEnd).toLocaleDateString('fr-FR')} à ${form.timeEnd}` : '—'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Venue */}
              <div className="bg-white rounded-xl border border-gray-200 p-4">
                <h4 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-orange-400" /> Lieu
                </h4>
                <div className="space-y-1 text-sm">
                  <p className="font-medium text-gray-800">{form.venue || '—'}</p>
                  <p className="text-gray-500">{form.city || '—'}</p>
                  {form.address && <p className="text-gray-400 text-xs">{form.address}</p>}
                </div>
              </div>

              {/* Tatamis */}
              <div className="bg-white rounded-xl border border-gray-200 p-4">
                <h4 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
                  <LayoutGrid className="w-4 h-4 text-orange-400" /> Tatamis
                </h4>
                {form.tatamiSlots.length === 0 ? (
                  <p className="text-sm text-gray-400">Aucun tatami configuré</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {form.tatamiSlots.map(t => (
                      <span
                        key={t.id}
                        className={`text-xs px-2 py-0.5 rounded-full font-medium border ${
                          t.isActive ? 'bg-green-50 border-green-200 text-green-700' : 'bg-gray-100 border-gray-200 text-gray-400'
                        }`}
                      >
                        {t.label} · {t.discipline}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Deadlines */}
              <div className="bg-white rounded-xl border border-gray-200 p-4">
                <h4 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
                  <Timer className="w-4 h-4 text-orange-400" /> Délais d'inscription
                </h4>
                {form.registrationDeadlines.length === 0 ? (
                  <p className="text-sm text-gray-400">Aucun délai configuré</p>
                ) : (
                  <div className="space-y-1.5">
                    {form.registrationDeadlines.map(d => (
                      <div key={d.id} className="flex items-center justify-between text-xs">
                        <span className="text-gray-600 truncate">{d.label}</span>
                        <span className="font-medium text-gray-800 ml-2 whitespace-nowrap">
                          {d.deadline ? `${new Date(d.deadline).toLocaleDateString('fr-FR')} ${d.time}` : '—'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Requirements */}
            <div className="bg-white rounded-xl border border-gray-200 p-4">
              <h4 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
                <Shield className="w-4 h-4 text-orange-400" /> Prérequis & Paramètres
              </h4>
              <div className="flex flex-wrap gap-2">
                {form.requireMedicalCert && <span className="text-xs px-2 py-0.5 bg-blue-50 border border-blue-200 text-blue-700 rounded-full">Certificat médical</span>}
                {form.requireLicence && <span className="text-xs px-2 py-0.5 bg-blue-50 border border-blue-200 text-blue-700 rounded-full">Licence fédérale</span>}
                {form.requireFederalInsurance && <span className="text-xs px-2 py-0.5 bg-blue-50 border border-blue-200 text-blue-700 rounded-full">Assurance fédérale</span>}
                {form.lateRegistrationAllowed && <span className="text-xs px-2 py-0.5 bg-amber-50 border border-amber-200 text-amber-700 rounded-full">Inscriptions tardives</span>}
                <span className="text-xs px-2 py-0.5 bg-gray-100 border border-gray-200 text-gray-600 rounded-full">
                  <Users className="w-3 h-3 inline mr-1" />{form.capacity} places
                </span>
              </div>
            </div>

            {/* Validation warning */}
            {(!form.name.trim() || !form.dateStart) && (
              <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3">
                <Info className="w-4 h-4 text-red-500 mt-0.5 flex-shrink-0" />
                <div className="text-sm text-red-700">
                  <p className="font-medium">Champs requis manquants</p>
                  <ul className="mt-1 text-xs space-y-0.5">
                    {!form.name.trim() && <li>• Nom de la compétition</li>}
                    {!form.dateStart && <li>• Date de début</li>}
                  </ul>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Navigation Buttons ──────────────────────────────────────────────── */}
        <div className="flex items-center justify-between mt-8 pt-6 border-t border-gray-200">
          <button
            onClick={() => setStep(s => Math.max(1, s - 1))}
            disabled={step === 1}
            className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-gray-600 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <ArrowLeft className="w-4 h-4" /> Précédent
          </button>

          <div className="flex items-center gap-2">
            {/* Save draft */}
            <button
              onClick={() => handleSave(false)}
              disabled={saving || !form.name.trim()}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Sauvegarde...' : 'Brouillon'}
            </button>

            {step < STEPS.length ? (
              <button
                onClick={() => {
                  if (!canProceed(step)) {
                    addToast('Veuillez remplir les champs requis avant de continuer.', 'error');
                    return;
                  }
                  setStep(s => s + 1);
                }}
                className="flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-orange-500 rounded-lg hover:bg-orange-600 transition-colors shadow-sm"
              >
                Suivant <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                onClick={() => handleSave(true)}
                disabled={saving || !form.name.trim() || !form.dateStart}
                className="flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-green-600 rounded-lg hover:bg-green-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shadow-sm"
              >
                <Send className="w-4 h-4" />
                {saving ? 'Publication...' : 'Publier la compétition'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
