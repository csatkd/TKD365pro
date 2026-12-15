'use client';
import React, { useState, useCallback, useId } from 'react';
import TopBar from '@/components/TopBar';
import Link from '@/lib/next-compat/link';
import { createClient } from '@/lib/supabase/client';
import { syncCompetitionCategoriesNonDestructive } from '@/lib/competitionCategoriesSync';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Trophy, Calendar, MapPin, Shield, Plus, Trash2, Save, Send, ArrowLeft, CheckCircle2, AlertCircle, Swords, Star, Layers, Radio, Tag, Globe, ChevronDown, ChevronUp, Zap, Users, Hash, Info, Wifi, WifiOff, Loader2, BookOpen } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'Kyorugi' | 'Poomsae' | 'Casse';
type CompLevel = 'National' | 'Régional' | 'Local' | 'International' | 'Interclubs';

const RULES_VERSIONS = [
  'WT Rules 2024',
  'WT Rules 2023',
  'WT Rules 2022',
  'WT Rules 2021',
  'WTF Rules 2019',
  'Règlement Fédéral 2024',
  'Règlement Fédéral 2023',
  'Règlement National 2024',
];

interface CategoryEntry {
  id: string;
  name: string;
  gender: 'H' | 'F' | 'Mixte';
  ageGroup: string;
  maxParticipants: number;
  entryFee: string;
}

interface SetupForm {
  name: string;
  discipline: Discipline;
  level: CompLevel;
  dateStart: string;
  dateEnd: string;
  registrationDeadline: string;
  venue: string;
  city: string;
  address: string;
  organizer: string;
  description: string;
  rulesVersion: string;
  categories: CategoryEntry[];
  requireMedicalCert: boolean;
  requireLicence: boolean;
  contactEmail: string;
  contactPhone: string;
  isPublic: boolean;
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

const LEVELS: CompLevel[] = ['National', 'Régional', 'Local', 'International', 'Interclubs'];
const AGE_GROUPS = ['Poussin', 'Benjamin', 'Minime', 'Cadet', 'Junior', 'Senior', 'Vétéran', 'Tous âges'];

const KYORUGI_CATS = [
  'Senior -54kg', 'Senior -58kg', 'Senior -63kg', 'Senior -68kg', 'Senior -74kg', 'Senior -80kg', 'Senior -87kg', 'Senior +87kg',
  'Junior -45kg', 'Junior -48kg', 'Junior -51kg', 'Junior -55kg', 'Junior -59kg', 'Junior -63kg', 'Junior -68kg', 'Junior -73kg',
  'Cadet -37kg', 'Cadet -41kg', 'Cadet -45kg', 'Cadet -49kg', 'Cadet -53kg', 'Cadet -57kg', 'Cadet -61kg',
  'Minime -33kg', 'Minime -37kg', 'Minime -41kg', 'Minime -45kg',
];
const POOMSAE_CATS = ['Individuel', 'Paire', 'Équipe', 'Mixte', 'Freestyle Individuel', 'Freestyle Paire'];
const CASSE_CATS = ['Vitesse', 'Puissance', 'Technique', 'Combiné'];

function getCatSuggestions(d: Discipline) {
  if (d === 'Kyorugi') return KYORUGI_CATS;
  if (d === 'Poomsae') return POOMSAE_CATS;
  return CASSE_CATS;
}

function newCategory(d: Discipline): CategoryEntry {
  return {
    id: `cat-${Date.now()}-${Math.floor(Math.random() * 9999)}`,
    name: getCatSuggestions(d)[0] ?? '',
    gender: 'H',
    ageGroup: 'Senior',
    maxParticipants: 32,
    entryFee: '',
  };
}

const defaultForm: SetupForm = {
  name: '',
  discipline: 'Kyorugi',
  level: 'Régional',
  dateStart: '',
  dateEnd: '',
  registrationDeadline: '',
  venue: '',
  city: '',
  address: '',
  organizer: '',
  description: '',
  rulesVersion: 'WT Rules 2024',
  categories: [],
  requireMedicalCert: true,
  requireLicence: true,
  contactEmail: '',
  contactPhone: '',
  isPublic: true,
};

// ─── Shared Styles ────────────────────────────────────────────────────────────

const inputCls = "w-full px-3 py-2.5 rounded-xl border border-gray-200 bg-white text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-400/30 focus:border-orange-400 transition-all placeholder:text-gray-400";
const selectCls = `${inputCls} appearance-none cursor-pointer`;
const labelCls = "block text-xs font-semibold text-gray-600 mb-1.5 uppercase tracking-wide";

// ─── Realtime Channel Initializer ─────────────────────────────────────────────

async function initRealtimeChannels(competitionId: string): Promise<() => void> {
  const supabase = createClient();

  const channels = [
    supabase
      .channel(`comp-setup:final:${competitionId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'competition_final_results', filter: `competition_id=eq.${competitionId}` }, () => {})
      .subscribe(),

    supabase
      .channel(`comp-setup:kyorugi:${competitionId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kyorugi_final_results', filter: `competition_id=eq.${competitionId}` }, () => {})
      .subscribe(),

    supabase
      .channel(`comp-setup:poomsae:${competitionId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'poomsae_final_results', filter: `competition_id=eq.${competitionId}` }, () => {})
      .subscribe(),

    supabase
      .channel(`comp-setup:casse:${competitionId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'casse_final_results', filter: `competition_id=eq.${competitionId}` }, () => {})
      .subscribe(),

    supabase
      .channel(`comp-setup:medals:${competitionId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'club_medal_leaderboard', filter: `competition_id=eq.${competitionId}` }, () => {})
      .subscribe(),

    supabase
      .channel(`comp-setup:workflow:${competitionId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'competition_workflow_states', filter: `competition_id=eq.${competitionId}` }, () => {})
      .subscribe(),
  ];

  return () => {
    channels.forEach(ch => supabase.removeChannel(ch));
  };
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function FederationCompetitionSetupPage() {
  const { user } = useAuth();
  const { toasts, addToast, removeToast } = useToast();
  const uid = useId();

  const [form, setForm] = useState<SetupForm>(defaultForm);
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [channelStatus, setChannelStatus] = useState<'idle' | 'connecting' | 'connected' | 'error'>('idle');
  const [expandedCat, setExpandedCat] = useState<string | null>(null);
  const [showCatSuggestions, setShowCatSuggestions] = useState<string | null>(null);

  const updateForm = useCallback(<K extends keyof SetupForm>(key: K, value: SetupForm[K]) => {
    setForm(prev => ({ ...prev, [key]: value }));
  }, []);

  // ─── Categories ─────────────────────────────────────────────────────────────

  const addCategory = useCallback(() => {
    const cat = newCategory(form.discipline);
    setForm(prev => ({ ...prev, categories: [...prev.categories, cat] }));
    setExpandedCat(cat.id);
  }, [form.discipline]);

  const updateCat = useCallback((id: string, key: keyof CategoryEntry, value: unknown) => {
    setForm(prev => ({
      ...prev,
      categories: prev.categories.map(c => c.id === id ? { ...c, [key]: value } : c),
    }));
  }, []);

  const removeCat = useCallback((id: string) => {
    setForm(prev => ({ ...prev, categories: prev.categories.filter(c => c.id !== id) }));
    if (expandedCat === id) setExpandedCat(null);
  }, [expandedCat]);

  // ─── Validation ──────────────────────────────────────────────────────────────

  const errors: Record<string, string> = {};
  if (!form.name.trim()) errors.name = 'Le nom est requis';
  if (!form.dateStart) errors.dateStart = 'La date de début est requise';
  if (!form.city.trim()) errors.city = 'La ville est requise';
  if (form.categories.length === 0) errors.categories = 'Ajoutez au moins une catégorie';

  const isValid = Object.keys(errors).length === 0;

  // ─── Save ────────────────────────────────────────────────────────────────────

  const handleSave = useCallback(async (publish = false) => {
    if (!isValid) {
      addToast('Veuillez corriger les erreurs avant de continuer.', 'error');
      return;
    }
    setSaving(true);
    try {
      const supabase = createClient();

      const payload = {
        name: form.name.trim(),
        comp_type: form.discipline,
        status: 'à venir' as const,
        date_start: form.dateStart,
        date_end: form.dateEnd || form.dateStart,
        registration_deadline: form.registrationDeadline || null,
        venue: form.venue.trim() || null,
        city: form.city.trim(),
        address: form.address.trim() || null,
        organizer: form.organizer.trim() || null,
        description: form.description.trim() || null,
        level: form.level,
        require_medical_cert: form.requireMedicalCert,
        require_licence: form.requireLicence,
        contact_email: form.contactEmail.trim() || null,
        contact_phone: form.contactPhone.trim() || null,
        is_public: form.isPublic,
        staging_status: publish ? 'open' : 'draft',
        published: publish,
        published_at: publish ? new Date().toISOString() : null,
        created_by: user?.id ?? null,
        // Store rules version in bracket_rules JSONB
        bracket_rules: { rules_version: form.rulesVersion },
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
              name: c.name,
              comp_type: form.discipline,
              gender: c.gender,
              age_group: c.ageGroup,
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

      // Insert/upsert competition_workflow_states
      if (competitionId && !savedId) {
        const { error: wfError } = await supabase
          .from('competition_workflow_states')
          .upsert({
            competition_id: competitionId,
            phase: 'draft',
            last_transition_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          }, { onConflict: 'competition_id' });
        if (wfError) throw new Error(`Impossible d'initialiser le workflow : ${wfError.message}`);
      }

      // Initialize realtime channels for live results
      if (competitionId && !savedId) {
        setChannelStatus('connecting');
        try {
          await initRealtimeChannels(competitionId);
          setChannelStatus('connected');
        } catch {
          setChannelStatus('error');
        }
      }

      addToast(
        publish
          ? `Compétition publiée ! Canaux temps réel activés.`
          : 'Compétition sauvegardée en brouillon.',
        'success'
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.';
      addToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  }, [form, savedId, user, addToast, isValid]);

  // ─── Discipline color ────────────────────────────────────────────────────────

  const discBadge = (d: Discipline) => {
    if (d === 'Kyorugi') return 'bg-orange-100 text-orange-700';
    if (d === 'Poomsae') return 'bg-blue-100 text-blue-700';
    return 'bg-purple-100 text-purple-700';
  };

  // ─── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-4xl mx-auto px-4 py-8">

        {/* ── Header ─────────────────────────────────────────────────────────── */}
        <div className="flex items-start gap-3 mb-8">
          <Link href="/federation-competitions" className="mt-1 p-2 rounded-lg hover:bg-gray-100 transition-colors text-gray-500 flex-shrink-0">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              <Trophy className="w-6 h-6 text-orange-500 flex-shrink-0" />
              Nouvelle Compétition — Staff Fédéral
            </h1>
            <p className="text-sm text-gray-500 mt-0.5">
              Configurez la compétition. Les canaux temps réel sont activés automatiquement à la création.
            </p>
          </div>

          {/* Realtime status badge */}
          {channelStatus !== 'idle' && (
            <div className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full font-medium flex-shrink-0 ${
              channelStatus === 'connected' ? 'bg-green-50 text-green-700 border border-green-200' :
              channelStatus === 'connecting'? 'bg-yellow-50 text-yellow-700 border border-yellow-200' : 'bg-red-50 text-red-700 border border-red-200'
            }`}>
              {channelStatus === 'connected' && <><Wifi className="w-3.5 h-3.5" /> Canaux RT actifs</>}
              {channelStatus === 'connecting' && <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Connexion…</>}
              {channelStatus === 'error' && <><WifiOff className="w-3.5 h-3.5" /> Erreur RT</>}
            </div>
          )}

          {savedId && channelStatus === 'idle' && (
            <span className="flex items-center gap-1.5 text-xs bg-green-50 text-green-700 border border-green-200 px-3 py-1.5 rounded-full font-medium flex-shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" /> Brouillon sauvegardé
            </span>
          )}
        </div>

        <div className="space-y-6">

          {/* ── Section 1: Discipline ──────────────────────────────────────────── */}
          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6">
            <h2 className="text-sm font-bold text-gray-900 mb-4 flex items-center gap-2 uppercase tracking-wide">
              <Swords className="w-4 h-4 text-orange-500" /> Discipline
            </h2>
            <div className="grid grid-cols-3 gap-3">
              {DISCIPLINES.map(d => (
                <button
                  key={d}
                  type="button"
                  onClick={() => updateForm('discipline', d)}
                  className={`flex flex-col items-center gap-2 p-4 rounded-xl border-2 transition-all ${
                    form.discipline === d
                      ? DISCIPLINE_META[d].active
                      : `${DISCIPLINE_META[d].bg} ${DISCIPLINE_META[d].color} hover:shadow-sm`
                  }`}
                >
                  <span className="text-xl">{DISCIPLINE_META[d].icon}</span>
                  <span className="font-semibold text-sm">{d}</span>
                  <span className={`text-xs text-center ${form.discipline === d ? 'opacity-80' : 'opacity-60'}`}>
                    {DISCIPLINE_META[d].desc}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* ── Section 2: Informations Générales ─────────────────────────────── */}
          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6">
            <h2 className="text-sm font-bold text-gray-900 mb-5 flex items-center gap-2 uppercase tracking-wide">
              <Trophy className="w-4 h-4 text-orange-500" /> Informations Générales
            </h2>

            <div className="grid grid-cols-1 gap-4">
              {/* Name */}
              <div>
                <label className={labelCls} htmlFor={`${uid}-name`}>Nom de la compétition *</label>
                <input
                  id={`${uid}-name`}
                  type="text"
                  value={form.name}
                  onChange={e => updateForm('name', e.target.value)}
                  placeholder="ex. Championnat National Senior 2024"
                  className={`${inputCls} ${errors.name ? 'border-red-400 focus:border-red-400 focus:ring-red-400/20' : ''}`}
                />
                {errors.name && (
                  <p className="text-xs text-red-500 mt-1 flex items-center gap-1">
                    <AlertCircle className="w-3 h-3" /> {errors.name}
                  </p>
                )}
              </div>

              {/* Level + Rules Version */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className={labelCls} htmlFor={`${uid}-level`}>Niveau</label>
                  <div className="relative">
                    <select
                      id={`${uid}-level`}
                      value={form.level}
                      onChange={e => updateForm('level', e.target.value as CompLevel)}
                      className={selectCls}
                    >
                      {LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
                    </select>
                    <Globe className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
                  </div>
                </div>
                <div>
                  <label className={labelCls} htmlFor={`${uid}-rules`}>
                    <span className="flex items-center gap-1"><BookOpen className="w-3 h-3" /> Version des Règles *</span>
                  </label>
                  <div className="relative">
                    <select
                      id={`${uid}-rules`}
                      value={form.rulesVersion}
                      onChange={e => updateForm('rulesVersion', e.target.value)}
                      className={selectCls}
                    >
                      {RULES_VERSIONS.map(r => <option key={r} value={r}>{r}</option>)}
                    </select>
                    <Shield className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
                  </div>
                </div>
              </div>

              {/* Organizer */}
              <div>
                <label className={labelCls} htmlFor={`${uid}-organizer`}>Organisateur</label>
                <input
                  id={`${uid}-organizer`}
                  type="text"
                  value={form.organizer}
                  onChange={e => updateForm('organizer', e.target.value)}
                  placeholder="Fédération Nationale de Taekwondo"
                  className={inputCls}
                />
              </div>

              {/* Description */}
              <div>
                <label className={labelCls} htmlFor={`${uid}-desc`}>Description</label>
                <textarea
                  id={`${uid}-desc`}
                  value={form.description}
                  onChange={e => updateForm('description', e.target.value)}
                  rows={3}
                  placeholder="Informations complémentaires sur la compétition…"
                  className={`${inputCls} resize-none`}
                />
              </div>
            </div>
          </div>

          {/* ── Section 3: Dates ──────────────────────────────────────────────── */}
          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6">
            <h2 className="text-sm font-bold text-gray-900 mb-5 flex items-center gap-2 uppercase tracking-wide">
              <Calendar className="w-4 h-4 text-orange-500" /> Dates
            </h2>
            <div className="grid grid-cols-3 gap-4">
              <div>
                <label className={labelCls} htmlFor={`${uid}-dateStart`}>Date de début *</label>
                <input
                  id={`${uid}-dateStart`}
                  type="date"
                  value={form.dateStart}
                  onChange={e => updateForm('dateStart', e.target.value)}
                  className={`${inputCls} ${errors.dateStart ? 'border-red-400' : ''}`}
                />
                {errors.dateStart && (
                  <p className="text-xs text-red-500 mt-1 flex items-center gap-1">
                    <AlertCircle className="w-3 h-3" /> {errors.dateStart}
                  </p>
                )}
              </div>
              <div>
                <label className={labelCls} htmlFor={`${uid}-dateEnd`}>Date de fin</label>
                <input
                  id={`${uid}-dateEnd`}
                  type="date"
                  value={form.dateEnd}
                  onChange={e => updateForm('dateEnd', e.target.value)}
                  min={form.dateStart}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls} htmlFor={`${uid}-regDeadline`}>Clôture inscriptions</label>
                <input
                  id={`${uid}-regDeadline`}
                  type="date"
                  value={form.registrationDeadline}
                  onChange={e => updateForm('registrationDeadline', e.target.value)}
                  max={form.dateStart}
                  className={inputCls}
                />
              </div>
            </div>
          </div>

          {/* ── Section 4: Lieu ───────────────────────────────────────────────── */}
          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6">
            <h2 className="text-sm font-bold text-gray-900 mb-5 flex items-center gap-2 uppercase tracking-wide">
              <MapPin className="w-4 h-4 text-orange-500" /> Lieu
            </h2>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className={labelCls} htmlFor={`${uid}-venue`}>Salle / Complexe sportif</label>
                <input
                  id={`${uid}-venue`}
                  type="text"
                  value={form.venue}
                  onChange={e => updateForm('venue', e.target.value)}
                  placeholder="Palais des Sports"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls} htmlFor={`${uid}-city`}>Ville *</label>
                <input
                  id={`${uid}-city`}
                  type="text"
                  value={form.city}
                  onChange={e => updateForm('city', e.target.value)}
                  placeholder="Paris"
                  className={`${inputCls} ${errors.city ? 'border-red-400' : ''}`}
                />
                {errors.city && (
                  <p className="text-xs text-red-500 mt-1 flex items-center gap-1">
                    <AlertCircle className="w-3 h-3" /> {errors.city}
                  </p>
                )}
              </div>
              <div className="col-span-2">
                <label className={labelCls} htmlFor={`${uid}-address`}>Adresse complète</label>
                <input
                  id={`${uid}-address`}
                  type="text"
                  value={form.address}
                  onChange={e => updateForm('address', e.target.value)}
                  placeholder="12 rue des Champions, 75001 Paris"
                  className={inputCls}
                />
              </div>
            </div>
          </div>

          {/* ── Section 5: Catégories ─────────────────────────────────────────── */}
          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-sm font-bold text-gray-900 flex items-center gap-2 uppercase tracking-wide">
                <Tag className="w-4 h-4 text-orange-500" /> Catégories
                {form.categories.length > 0 && (
                  <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${discBadge(form.discipline)}`}>
                    {form.categories.length}
                  </span>
                )}
              </h2>
              <button
                type="button"
                onClick={addCategory}
                className="flex items-center gap-1.5 text-sm font-medium text-orange-600 hover:text-orange-700 bg-orange-50 hover:bg-orange-100 px-3 py-1.5 rounded-lg transition-colors"
              >
                <Plus className="w-4 h-4" /> Ajouter
              </button>
            </div>

            {errors.categories && form.categories.length === 0 && (
              <div className="flex items-center gap-2 text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 mb-4">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                {errors.categories}
              </div>
            )}

            {form.categories.length === 0 ? (
              <button
                type="button"
                onClick={addCategory}
                className="w-full border-2 border-dashed border-gray-200 rounded-xl py-8 text-gray-400 hover:border-orange-300 hover:text-orange-500 transition-colors flex flex-col items-center gap-2"
              >
                <Users className="w-8 h-8" />
                <span className="text-sm font-medium">Cliquez pour ajouter une catégorie</span>
              </button>
            ) : (
              <div className="space-y-3">
                {form.categories.map((cat, idx) => (
                  <div key={cat.id} className="border border-gray-200 rounded-xl overflow-hidden">
                    {/* Category header */}
                    <div className="flex items-center gap-3 px-4 py-3 bg-gray-50">
                      <span className="w-6 h-6 rounded-full bg-gray-200 text-gray-600 text-xs font-bold flex items-center justify-center flex-shrink-0">
                        {idx + 1}
                      </span>
                      <span className="flex-1 text-sm font-medium text-gray-800 truncate">
                        {cat.name || <span className="text-gray-400 italic">Catégorie sans nom</span>}
                      </span>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${discBadge(form.discipline)}`}>
                        {cat.gender} · {cat.ageGroup}
                      </span>
                      <button
                        type="button"
                        onClick={() => setExpandedCat(expandedCat === cat.id ? null : cat.id)}
                        className="p-1 rounded-lg hover:bg-gray-200 text-gray-500 transition-colors"
                      >
                        {expandedCat === cat.id ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => removeCat(cat.id)}
                        className="p-1 rounded-lg hover:bg-red-100 text-gray-400 hover:text-red-500 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Category body */}
                    {expandedCat === cat.id && (
                      <div className="p-4 grid grid-cols-2 gap-3 border-t border-gray-100">
                        {/* Name with suggestions */}
                        <div className="col-span-2 relative">
                          <label className={labelCls}>Nom de la catégorie</label>
                          <input
                            type="text"
                            value={cat.name}
                            onChange={e => updateCat(cat.id, 'name', e.target.value)}
                            onFocus={() => setShowCatSuggestions(cat.id)}
                            onBlur={() => setTimeout(() => setShowCatSuggestions(null), 150)}
                            placeholder="ex. Senior -68kg"
                            className={inputCls}
                          />
                          {showCatSuggestions === cat.id && (
                            <div className="absolute z-10 top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-xl shadow-lg max-h-48 overflow-y-auto">
                              {getCatSuggestions(form.discipline)
                                .filter(s => s.toLowerCase().includes(cat.name.toLowerCase()))
                                .slice(0, 10)
                                .map(s => (
                                  <button
                                    key={s}
                                    type="button"
                                    onMouseDown={() => updateCat(cat.id, 'name', s)}
                                    className="w-full text-left px-3 py-2 text-sm hover:bg-orange-50 hover:text-orange-700 transition-colors"
                                  >
                                    {s}
                                  </button>
                                ))}
                            </div>
                          )}
                        </div>

                        {/* Gender */}
                        <div>
                          <label className={labelCls}>Genre</label>
                          <div className="relative">
                            <select
                              value={cat.gender}
                              onChange={e => updateCat(cat.id, 'gender', e.target.value)}
                              className={selectCls}
                            >
                              <option value="H">Hommes</option>
                              <option value="F">Femmes</option>
                              <option value="Mixte">Mixte</option>
                            </select>
                          </div>
                        </div>

                        {/* Age Group */}
                        <div>
                          <label className={labelCls}>Groupe d'âge</label>
                          <div className="relative">
                            <select
                              value={cat.ageGroup}
                              onChange={e => updateCat(cat.id, 'ageGroup', e.target.value)}
                              className={selectCls}
                            >
                              {AGE_GROUPS.map(a => <option key={a} value={a}>{a}</option>)}
                            </select>
                          </div>
                        </div>

                        {/* Max Participants */}
                        <div>
                          <label className={labelCls}>
                            <span className="flex items-center gap-1"><Hash className="w-3 h-3" /> Max participants</span>
                          </label>
                          <input
                            type="number"
                            min={2}
                            max={256}
                            value={cat.maxParticipants}
                            onChange={e => updateCat(cat.id, 'maxParticipants', parseInt(e.target.value) || 32)}
                            className={inputCls}
                          />
                        </div>

                        {/* Entry Fee */}
                        <div>
                          <label className={labelCls}>Frais d'inscription</label>
                          <input
                            type="text"
                            value={cat.entryFee}
                            onChange={e => updateCat(cat.id, 'entryFee', e.target.value)}
                            placeholder="ex. 2500 FCFA"
                            className={inputCls}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* ── Section 6: Règles & Conditions ────────────────────────────────── */}
          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6">
            <h2 className="text-sm font-bold text-gray-900 mb-5 flex items-center gap-2 uppercase tracking-wide">
              <Shield className="w-4 h-4 text-orange-500" /> Conditions de Participation
            </h2>
            <div className="grid grid-cols-2 gap-4 mb-4">
              <label className="flex items-center gap-3 p-3 rounded-xl border border-gray-200 cursor-pointer hover:bg-gray-50 transition-colors">
                <input
                  type="checkbox"
                  checked={form.requireMedicalCert}
                  onChange={e => updateForm('requireMedicalCert', e.target.checked)}
                  className="w-4 h-4 rounded accent-orange-500"
                />
                <div>
                  <p className="text-sm font-medium text-gray-800">Certificat médical</p>
                  <p className="text-xs text-gray-500">Obligatoire pour s'inscrire</p>
                </div>
              </label>
              <label className="flex items-center gap-3 p-3 rounded-xl border border-gray-200 cursor-pointer hover:bg-gray-50 transition-colors">
                <input
                  type="checkbox"
                  checked={form.requireLicence}
                  onChange={e => updateForm('requireLicence', e.target.checked)}
                  className="w-4 h-4 rounded accent-orange-500"
                />
                <div>
                  <p className="text-sm font-medium text-gray-800">Licence fédérale</p>
                  <p className="text-xs text-gray-500">Licence valide requise</p>
                </div>
              </label>
            </div>

            {/* Contact */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className={labelCls} htmlFor={`${uid}-email`}>Email de contact</label>
                <input
                  id={`${uid}-email`}
                  type="email"
                  value={form.contactEmail}
                  onChange={e => updateForm('contactEmail', e.target.value)}
                  placeholder="competition@federation.fr"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls} htmlFor={`${uid}-phone`}>Téléphone</label>
                <input
                  id={`${uid}-phone`}
                  type="tel"
                  value={form.contactPhone}
                  onChange={e => updateForm('contactPhone', e.target.value)}
                  placeholder="+33 1 23 45 67 89"
                  className={inputCls}
                />
              </div>
            </div>

            {/* Visibility */}
            <div className="mt-4">
              <label className="flex items-center gap-3 p-3 rounded-xl border border-gray-200 cursor-pointer hover:bg-gray-50 transition-colors w-fit">
                <input
                  type="checkbox"
                  checked={form.isPublic}
                  onChange={e => updateForm('isPublic', e.target.checked)}
                  className="w-4 h-4 rounded accent-orange-500"
                />
                <div>
                  <p className="text-sm font-medium text-gray-800 flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5 text-gray-500" /> Compétition publique
                  </p>
                  <p className="text-xs text-gray-500">Visible sur le portail public</p>
                </div>
              </label>
            </div>
          </div>

          {/* ── Realtime Info Banner ──────────────────────────────────────────── */}
          <div className="bg-gradient-to-r from-orange-50 to-amber-50 border border-orange-200 rounded-2xl p-4 flex items-start gap-3">
            <Zap className="w-5 h-5 text-orange-500 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-orange-800">Canaux temps réel automatiques</p>
              <p className="text-xs text-orange-700 mt-0.5">
                À la création, 6 canaux Supabase Realtime sont ouverts automatiquement pour diffuser
                les résultats en direct : podiums Kyorugi, Poomsae, Cassé, palmarès clubs, scores arbitres
                et état du workflow — vers tous les tableaux de bord connectés.
              </p>
            </div>
          </div>

          {/* ── Action Buttons ────────────────────────────────────────────────── */}
          <div className="flex items-center gap-3 justify-end pb-8">
            <Link
              href="/federation-competitions"
              className="px-5 py-2.5 rounded-xl border border-gray-200 text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors"
            >
              Annuler
            </Link>
            <button
              type="button"
              onClick={() => handleSave(false)}
              disabled={saving}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Sauvegarder brouillon
            </button>
            <button
              type="button"
              onClick={() => handleSave(true)}
              disabled={saving || !isValid}
              className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold transition-colors disabled:opacity-50 shadow-sm"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Send className="w-4 h-4" /><Radio className="w-3.5 h-3.5" /></>}
              Publier & Activer RT
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
