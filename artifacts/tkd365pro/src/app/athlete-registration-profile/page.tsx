'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { uppercasePersonName } from '@/lib/normalizePersonName';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { User, Building2, Shield, Tag, Trophy, Calendar, MapPin, ChevronRight, ChevronLeft, CheckCircle2, AlertCircle, Loader2, Search, Star, Swords, Layers, Check, ClipboardList, Medal, Info, RefreshCw, Clock } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Club {
  id: string;
  name: string;
  city?: string;
}

interface BeltConfig {
  id: string;
  belt_name: string;
  belt_color: string;
  rank_order: number;
}

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  staging_status: string;
  date_start: string;
  date_end: string;
  registration_deadline: string;
  venue: string;
  city: string;
  level: string;
  is_public: boolean;
  organizer: string;
}

interface CompetitionCategory {
  id: string;
  competition_id: string;
  name: string;
  comp_type: string;
  gender: string;
  age_group: string;
  weight_label: string;
  is_active: boolean;
}

interface ProfileForm {
  full_name: string;
  club_id: string;
  belt_id: string;
  gender: string;
  birth_date: string;
  weight_kg: string;
  phone: string;
  emergency_contact: string;
}

interface SelectedEntry {
  competition: Competition;
  category: CompetitionCategory | null;
}

type Step = 'profile' | 'competitions' | 'review' | 'done';

// ─── Constants ────────────────────────────────────────────────────────────────

const DISCIPLINE_META: Record<string, { icon: React.ReactNode; color: string; bg: string; border: string }> = {
  Kyorugi: { icon: <Swords className="w-4 h-4" />, color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-200' },
  Poomsae: { icon: <Star className="w-4 h-4" />, color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-200' },
  Casse: { icon: <Layers className="w-4 h-4" />, color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200' },
  Mixte: { icon: <Medal className="w-4 h-4" />, color: 'text-teal-700', bg: 'bg-teal-50', border: 'border-teal-200' },
};

const WIZARD_STEPS: { key: Step; label: string; icon: React.ReactNode }[] = [
  { key: 'profile', label: 'Profil', icon: <User className="w-4 h-4" /> },
  { key: 'competitions', label: 'Compétitions', icon: <Trophy className="w-4 h-4" /> },
  { key: 'review', label: 'Récapitulatif', icon: <ClipboardList className="w-4 h-4" /> },
  { key: 'done', label: 'Confirmé', icon: <CheckCircle2 className="w-4 h-4" /> },
];

const GENDER_OPTIONS = [
  { value: 'M', label: 'Masculin' },
  { value: 'F', label: 'Féminin' },
];

// ─── Main Component ───────────────────────────────────────────────────────────

export default function AthleteRegistrationProfile() {
  const { user } = useAuth();
  const { showToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [step, setStep] = useState<Step>('profile');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Reference data
  const [clubs, setClubs] = useState<Club[]>([]);
  const [belts, setBelts] = useState<BeltConfig[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [categoriesByComp, setCategoriesByComp] = useState<Record<string, CompetitionCategory[]>>({});

  // Form state
  const [profile, setProfile] = useState<ProfileForm>({
    full_name: '',
    club_id: '',
    belt_id: '',
    gender: '',
    birth_date: '',
    weight_kg: '',
    phone: '',
    emergency_contact: '',
  });
  const [profileErrors, setProfileErrors] = useState<Partial<ProfileForm>>({});

  // Competition selection
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [selectedEntries, setSelectedEntries] = useState<SelectedEntry[]>([]);
  const [expandedComp, setExpandedComp] = useState<string | null>(null);
  const [loadingCategories, setLoadingCategories] = useState<string | null>(null);

  // Existing athlete check
  const [existingAthlete, setExistingAthlete] = useState<{ id: string; full_name: string; license_no: string } | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);

  // ─── Load reference data ──────────────────────────────────────────────────

  const loadClubs = useCallback(async () => {
    const { data } = await supabase.from('clubs').select('id, name, city').order('name');
    if (data) setClubs(data);
  }, [supabase]);

  const loadBelts = useCallback(async () => {
    const { data } = await supabase.from('belt_config').select('id, belt_name:label, belt_color:hex_color, rank_order:display_order').order('display_order');
    if (data) setBelts(data);
  }, [supabase]);

  const loadCompetitions = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('competitions')
      .select('id, name, comp_type, staging_status, date_start, date_end, registration_deadline, venue, city, level, is_public, organizer')
      .in('staging_status', ['open', 'staged'])
      .eq('is_public', true)
      .order('date_start', { ascending: true });
    if (error) showToast('Erreur lors du chargement des compétitions', 'error');
    else setCompetitions(data || []);
    setLoading(false);
  }, [supabase, showToast]);

  const loadCategories = useCallback(async (competitionId: string) => {
    if (categoriesByComp[competitionId]) return;
    setLoadingCategories(competitionId);
    const { data } = await supabase
      .from('competition_categories')
      .select('id, competition_id, name, comp_type, gender, age_group, weight_label, is_active')
      .eq('competition_id', competitionId)
      .eq('is_active', true)
      .order('name');
    if (data) setCategoriesByComp(prev => ({ ...prev, [competitionId]: data }));
    setLoadingCategories(null);
  }, [supabase, categoriesByComp]);

  const loadExistingAthlete = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase
      .from('athletes')
      .select('id, full_name:name, license_no, club_id, belt_id, gender, birth_date:date_of_birth, weight_kg:weight, phone, emergency_contact')
      .eq('user_id', user.id)
      .maybeSingle();
    if (data) {
      setExistingAthlete({ id: data.id, full_name: data.full_name, license_no: data.license_no });
      setProfile({
        full_name: data.full_name || '',
        club_id: data.club_id || '',
        belt_id: data.belt_id || '',
        gender: data.gender || '',
        birth_date: data.birth_date || '',
        weight_kg: data.weight_kg?.toString() || '',
        phone: data.phone || '',
        emergency_contact: data.emergency_contact || '',
      });
    }
    setProfileLoaded(true);
  }, [user, supabase]);

  useEffect(() => {
    loadClubs();
    loadBelts();
    loadCompetitions();
    loadExistingAthlete();
  }, [loadClubs, loadBelts, loadCompetitions, loadExistingAthlete]);

  // ─── Profile validation ───────────────────────────────────────────────────

  const validateProfile = (): boolean => {
    const errors: Partial<ProfileForm> = {};
    if (!profile.full_name.trim()) errors.full_name = 'Nom requis';
    if (!profile.club_id) errors.club_id = 'Club requis';
    if (!profile.belt_id) errors.belt_id = 'Ceinture requise';
    if (!profile.gender) errors.gender = 'Genre requis';
    if (!profile.birth_date) errors.birth_date = 'Date de naissance requise';
    setProfileErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // ─── Competition selection helpers ────────────────────────────────────────

  const isCompSelected = (compId: string) => selectedEntries.some(e => e.competition.id === compId);

  const toggleCompetition = async (comp: Competition) => {
    if (isCompSelected(comp.id)) {
      setSelectedEntries(prev => prev.filter(e => e.competition.id !== comp.id));
    } else {
      setSelectedEntries(prev => [...prev, { competition: comp, category: null }]);
      setExpandedComp(comp.id);
      await loadCategories(comp.id);
    }
  };

  const setEntryCategory = (compId: string, cat: CompetitionCategory | null) => {
    setSelectedEntries(prev =>
      prev.map(e => e.competition.id === compId ? { ...e, category: cat } : e)
    );
  };

  const toggleExpand = async (compId: string) => {
    if (expandedComp === compId) {
      setExpandedComp(null);
    } else {
      setExpandedComp(compId);
      await loadCategories(compId);
    }
  };

  // ─── Filtered competitions ────────────────────────────────────────────────

  const filteredCompetitions = competitions.filter(c => {
    const matchSearch = !searchQuery || c.name.toLowerCase().includes(searchQuery.toLowerCase()) || c.city?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchType = filterType === 'all' || c.comp_type === filterType;
    return matchSearch && matchType;
  });

  // ─── Submit ───────────────────────────────────────────────────────────────

  const handleSubmit = async () => {
    if (!user) { showToast('Vous devez être connecté', 'error'); return; }
    if (!existingAthlete) {
      showToast('Votre profil doit d’abord être créé par la Fédération après validation.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      let athleteId = existingAthlete?.id;

      // Upsert athlete profile
      const athletePayload = {
        user_id: user.id,
        name: uppercasePersonName(profile.full_name.trim()),
        club_id: profile.club_id || null,
        belt_id: profile.belt_id || null,
        gender: profile.gender || null,
        date_of_birth: profile.birth_date || null,
        weight: profile.weight_kg ? parseFloat(profile.weight_kg) : null,
        phone: profile.phone || null,
        emergency_contact: profile.emergency_contact || null,
      };

      if (athleteId) {
        const { error } = await supabase.from('athletes').update(athletePayload).eq('id', athleteId);
        if (error) throw error;
      } else {
        const { data, error } = await supabase.from('athletes').insert(athletePayload).select('id').single();
        if (error) throw error;
        athleteId = data.id;
      }

      // Insert competition entries
      if (selectedEntries.length > 0 && athleteId) {
        const entries = selectedEntries.map(e => ({
          athlete_id: athleteId,
          competition_id: e.competition.id,
          competition_name: e.competition.name,
          competition_type: e.competition.comp_type,
          competition_date: e.competition.date_start,
          location: `${e.competition.venue || ''} ${e.competition.city || ''}`.trim(),
          category_id: e.category?.id || null,
          category_name: e.category?.name || null,
          weight_category: e.category?.weight_label || null,
          entry_status: 'pending',
          payment_status: 'unpaid',
          entry_fee: 0,
        }));

        const { error } = await supabase.from('athlete_competition_entries').insert(entries);
        if (error) throw error;
      }

      showToast('Inscription enregistrée avec succès !', 'success');
      setStep('done');
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de l\'inscription', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // ─── Step navigation ──────────────────────────────────────────────────────

  const goNext = () => {
    if (!existingAthlete) {
      showToast('Soumettez d’abord votre demande à la Fédération pour obtenir un profil officiel.', 'error');
      return;
    }
    if (step === 'profile') {
      if (!validateProfile()) return;
      setStep('competitions');
    } else if (step === 'competitions') {
      setStep('review');
    } else if (step === 'review') {
      handleSubmit();
    }
  };

  const goBack = () => {
    if (step === 'competitions') setStep('profile');
    else if (step === 'review') setStep('competitions');
  };

  const stepIndex = WIZARD_STEPS.findIndex(s => s.key === step);

  // ─── Helpers ──────────────────────────────────────────────────────────────

  const getClubName = (id: string) => clubs.find(c => c.id === id)?.name || '—';
  const getBeltName = (id: string) => belts.find(b => b.id === id)?.belt_name || '—';
  const getDisciplineMeta = (type: string) => DISCIPLINE_META[type] || DISCIPLINE_META['Kyorugi'];

  const formatDate = (d: string) => {
    if (!d) return '—';
    const dt = new Date(d);
    return dt.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-3xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-gray-900 tracking-tight">Inscription Athlète</h1>
          <p className="text-sm text-gray-500 mt-1">Complétez votre profil et sélectionnez vos compétitions</p>
        </div>

        {!existingAthlete && (
          <div className="mb-6 rounded-2xl border border-blue-200 bg-blue-50 p-5">
            <h2 className="font-semibold text-blue-900">Profil officiel requis</h2>
            <p className="mt-1 text-sm text-blue-800">
              La Fédération crée les profils et attribue automatiquement les numéros après validation. Soumettez d’abord votre demande d’inscription.
            </p>
            <button
              type="button"
              onClick={() => window.location.assign('/public-registration')}
              className="mt-3 inline-flex items-center rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
            >
              Envoyer une demande à la Fédération
            </button>
          </div>
        )}

        {/* Wizard steps */}
        <div className="flex items-center gap-0 mb-8">
          {WIZARD_STEPS.map((s, i) => {
            const isActive = s.key === step;
            const isDone = i < stepIndex;
            return (
              <React.Fragment key={s.key}>
                <div className="flex flex-col items-center gap-1 flex-1">
                  <div className={`w-9 h-9 rounded-full flex items-center justify-center border-2 transition-all ${
                    isDone ? 'bg-green-500 border-green-500 text-white' : isActive ?'bg-gray-900 border-gray-900 text-white': 'bg-white border-gray-200 text-gray-400'
                  }`}>
                    {isDone ? <Check className="w-4 h-4" /> : s.icon}
                  </div>
                  <span className={`text-xs font-medium ${isActive ? 'text-gray-900' : isDone ? 'text-green-600' : 'text-gray-400'}`}>
                    {s.label}
                  </span>
                </div>
                {i < WIZARD_STEPS.length - 1 && (
                  <div className={`h-0.5 flex-1 mb-5 transition-all ${i < stepIndex ? 'bg-green-400' : 'bg-gray-200'}`} />
                )}
              </React.Fragment>
            );
          })}
        </div>

        {/* ── STEP 1: Profile ── */}
        {step === 'profile' && (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-6">
            <div className="flex items-center gap-3 pb-4 border-b border-gray-100">
              <div className="w-10 h-10 rounded-xl bg-gray-900 flex items-center justify-center">
                <User className="w-5 h-5 text-white" />
              </div>
              <div>
                <h2 className="font-semibold text-gray-900">Profil d'inscription</h2>
                <p className="text-xs text-gray-500">Informations personnelles et sportives</p>
              </div>
              {existingAthlete && (
                <span className="ml-auto flex items-center gap-1.5 text-xs text-green-700 bg-green-50 border border-green-200 rounded-full px-3 py-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Profil existant
                </span>
              )}
            </div>

            {!profileLoaded ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                {/* Full name */}
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">
                    Nom complet <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                      type="text"
                      value={profile.full_name}
                      onChange={e => setProfile(p => ({ ...p, full_name: uppercasePersonName(e.target.value) }))}
                      placeholder="Prénom Nom"
                      className={`w-full pl-10 pr-4 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-gray-900/20 ${profileErrors.full_name ? 'border-red-300 bg-red-50' : 'border-gray-200 bg-gray-50'}`}
                    />
                  </div>
                  {profileErrors.full_name && <p className="text-xs text-red-500 mt-1">{profileErrors.full_name}</p>}
                </div>

                {/* Club */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">
                    Club <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <select
                      value={profile.club_id}
                      onChange={e => setProfile(p => ({ ...p, club_id: e.target.value }))}
                      className={`w-full pl-10 pr-4 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-gray-900/20 appearance-none ${profileErrors.club_id ? 'border-red-300 bg-red-50' : 'border-gray-200 bg-gray-50'}`}
                    >
                      <option value="">Sélectionner un club</option>
                      {clubs.map(c => (
                        <option key={c.id} value={c.id}>{c.name}{c.city ? ` — ${c.city}` : ''}</option>
                      ))}
                    </select>
                  </div>
                  {profileErrors.club_id && <p className="text-xs text-red-500 mt-1">{profileErrors.club_id}</p>}
                </div>

                {/* Belt */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">
                    Ceinture <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <Shield className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <select
                      value={profile.belt_id}
                      onChange={e => setProfile(p => ({ ...p, belt_id: e.target.value }))}
                      className={`w-full pl-10 pr-4 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-gray-900/20 appearance-none ${profileErrors.belt_id ? 'border-red-300 bg-red-50' : 'border-gray-200 bg-gray-50'}`}
                    >
                      <option value="">Sélectionner une ceinture</option>
                      {belts.map(b => (
                        <option key={b.id} value={b.id}>{b.belt_name}</option>
                      ))}
                    </select>
                  </div>
                  {profileErrors.belt_id && <p className="text-xs text-red-500 mt-1">{profileErrors.belt_id}</p>}
                </div>

                {/* Gender */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">
                    Genre <span className="text-red-500">*</span>
                  </label>
                  <div className="flex gap-3">
                    {GENDER_OPTIONS.map(g => (
                      <button
                        key={g.value}
                        type="button"
                        onClick={() => setProfile(p => ({ ...p, gender: g.value }))}
                        className={`flex-1 py-2.5 rounded-xl border text-sm font-medium transition-all ${
                          profile.gender === g.value
                            ? 'bg-gray-900 border-gray-900 text-white' :'bg-gray-50 border-gray-200 text-gray-600 hover:border-gray-400'
                        }`}
                      >
                        {g.label}
                      </button>
                    ))}
                  </div>
                  {profileErrors.gender && <p className="text-xs text-red-500 mt-1">{profileErrors.gender}</p>}
                </div>

                {/* Birth date */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">
                    Date de naissance <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="date"
                    value={profile.birth_date}
                    onChange={e => setProfile(p => ({ ...p, birth_date: e.target.value }))}
                    className={`w-full px-4 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-gray-900/20 ${profileErrors.birth_date ? 'border-red-300 bg-red-50' : 'border-gray-200 bg-gray-50'}`}
                  />
                  {profileErrors.birth_date && <p className="text-xs text-red-500 mt-1">{profileErrors.birth_date}</p>}
                </div>

                {/* Weight */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Poids (kg)</label>
                  <input
                    type="number"
                    value={profile.weight_kg}
                    onChange={e => setProfile(p => ({ ...p, weight_kg: e.target.value }))}
                    placeholder="Ex: 68"
                    min="20"
                    max="200"
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900/20"
                  />
                </div>

                {/* Phone */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Téléphone</label>
                  <input
                    type="tel"
                    value={profile.phone}
                    onChange={e => setProfile(p => ({ ...p, phone: e.target.value }))}
                    placeholder="+225 XX XX XX XX XX"
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900/20"
                  />
                </div>

                {/* Emergency contact */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Contact d'urgence</label>
                  <input
                    type="text"
                    value={profile.emergency_contact}
                    onChange={e => setProfile(p => ({ ...p, emergency_contact: e.target.value }))}
                    placeholder="Nom — Téléphone"
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900/20"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── STEP 2: Competitions ── */}
        {step === 'competitions' && (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 rounded-xl bg-gray-900 flex items-center justify-center">
                  <Trophy className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h2 className="font-semibold text-gray-900">Sélection des compétitions</h2>
                  <p className="text-xs text-gray-500">Choisissez les compétitions auxquelles vous souhaitez participer</p>
                </div>
                {selectedEntries.length > 0 && (
                  <span className="ml-auto flex items-center gap-1.5 text-xs font-semibold text-gray-900 bg-gray-100 rounded-full px-3 py-1">
                    {selectedEntries.length} sélectionnée{selectedEntries.length > 1 ? 's' : ''}
                  </span>
                )}
              </div>

              {/* Filters */}
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="Rechercher une compétition..."
                    className="w-full pl-9 pr-4 py-2 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900/20"
                  />
                </div>
                <select
                  value={filterType}
                  onChange={e => setFilterType(e.target.value)}
                  className="px-4 py-2 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900/20"
                >
                  <option value="all">Toutes disciplines</option>
                  <option value="Kyorugi">Kyorugi</option>
                  <option value="Poomsae">Poomsae</option>
                  <option value="Casse">Cassage</option>
                  <option value="Mixte">Mixte</option>
                </select>
              </div>
            </div>

            {/* Competition list */}
            {loading ? (
              <div className="bg-white rounded-2xl border border-gray-100 p-10 flex items-center justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
              </div>
            ) : filteredCompetitions.length === 0 ? (
              <div className="bg-white rounded-2xl border border-gray-100 p-10 text-center">
                <Trophy className="w-10 h-10 text-gray-300 mx-auto mb-3" />
                <p className="text-sm text-gray-500">Aucune compétition disponible</p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredCompetitions.map(comp => {
                  const meta = getDisciplineMeta(comp.comp_type);
                  const isSelected = isCompSelected(comp.id);
                  const isExpanded = expandedComp === comp.id;
                  const cats = categoriesByComp[comp.id] || [];
                  const entry = selectedEntries.find(e => e.competition.id === comp.id);
                  const deadline = comp.registration_deadline ? new Date(comp.registration_deadline) : null;
                  const isDeadlineSoon = deadline && (deadline.getTime() - Date.now()) < 7 * 24 * 60 * 60 * 1000;

                  return (
                    <div
                      key={comp.id}
                      className={`bg-white rounded-2xl border transition-all shadow-sm ${
                        isSelected ? 'border-gray-900 ring-1 ring-gray-900/10' : 'border-gray-100 hover:border-gray-200'
                      }`}
                    >
                      <div className="p-4">
                        <div className="flex items-start gap-3">
                          {/* Select toggle */}
                          <button
                            onClick={() => toggleCompetition(comp)}
                            className={`mt-0.5 w-6 h-6 rounded-full border-2 flex items-center justify-center flex-shrink-0 transition-all ${
                              isSelected ? 'bg-gray-900 border-gray-900' : 'border-gray-300 hover:border-gray-500'
                            }`}
                          >
                            {isSelected && <Check className="w-3.5 h-3.5 text-white" />}
                          </button>

                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-2 flex-wrap">
                              <div>
                                <h3 className="font-semibold text-gray-900 text-sm leading-tight">{comp.name}</h3>
                                <div className="flex items-center gap-2 mt-1 flex-wrap">
                                  <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border ${meta.bg} ${meta.color} ${meta.border}`}>
                                    {meta.icon} {comp.comp_type}
                                  </span>
                                  {comp.level && (
                                    <span className="text-xs text-gray-500 bg-gray-100 rounded-full px-2 py-0.5">{comp.level}</span>
                                  )}
                                  {isDeadlineSoon && (
                                    <span className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-2 py-0.5 flex items-center gap-1">
                                      <Clock className="w-3 h-3" /> Clôture proche
                                    </span>
                                  )}
                                </div>
                              </div>
                              <button
                                onClick={() => toggleExpand(comp.id)}
                                className="text-gray-400 hover:text-gray-700 transition-colors p-1"
                              >
                                <ChevronRight className={`w-4 h-4 transition-transform ${isExpanded ? 'rotate-90' : ''}`} />
                              </button>
                            </div>

                            <div className="flex items-center gap-4 mt-2 text-xs text-gray-500 flex-wrap">
                              <span className="flex items-center gap-1"><Calendar className="w-3.5 h-3.5" />{formatDate(comp.date_start)}</span>
                              {comp.city && <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />{comp.city}</span>}
                              {comp.registration_deadline && (
                                <span className="flex items-center gap-1"><Clock className="w-3.5 h-3.5" />Clôture: {formatDate(comp.registration_deadline)}</span>
                              )}
                            </div>

                            {/* Selected category badge */}
                            {isSelected && entry?.category && (
                              <div className="mt-2 flex items-center gap-1.5 text-xs text-green-700 bg-green-50 border border-green-200 rounded-lg px-2.5 py-1.5">
                                <Tag className="w-3.5 h-3.5" />
                                <span className="font-medium">{entry.category.name}</span>
                                {entry.category.weight_label && <span className="text-green-600">— {entry.category.weight_label}</span>}
                              </div>
                            )}
                            {isSelected && !entry?.category && (
                              <div className="mt-2 flex items-center gap-1.5 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                                <AlertCircle className="w-3.5 h-3.5" />
                                <span>Sélectionnez une catégorie ci-dessous</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Expanded categories */}
                      {isExpanded && (
                        <div className="border-t border-gray-100 px-4 pb-4 pt-3">
                          <p className="text-xs font-medium text-gray-500 mb-2 uppercase tracking-wide">Catégories disponibles</p>
                          {loadingCategories === comp.id ? (
                            <div className="flex items-center gap-2 py-3 text-sm text-gray-400">
                              <Loader2 className="w-4 h-4 animate-spin" /> Chargement...
                            </div>
                          ) : cats.length === 0 ? (
                            <p className="text-xs text-gray-400 py-2">Aucune catégorie disponible</p>
                          ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {cats.map(cat => {
                                const isCatSelected = entry?.category?.id === cat.id;
                                return (
                                  <button
                                    key={cat.id}
                                    onClick={() => {
                                      if (!isSelected) toggleCompetition(comp);
                                      setEntryCategory(comp.id, isCatSelected ? null : cat);
                                    }}
                                    className={`text-left p-3 rounded-xl border text-xs transition-all ${
                                      isCatSelected
                                        ? 'bg-gray-900 border-gray-900 text-white' :'bg-gray-50 border-gray-200 text-gray-700 hover:border-gray-400'
                                    }`}
                                  >
                                    <div className="font-medium">{cat.name}</div>
                                    <div className={`mt-0.5 ${isCatSelected ? 'text-gray-300' : 'text-gray-500'}`}>
                                      {cat.gender === 'M' ? 'Masculin' : cat.gender === 'F' ? 'Féminin' : cat.gender}
                                      {cat.age_group ? ` · ${cat.age_group}` : ''}
                                      {cat.weight_label ? ` · ${cat.weight_label}` : ''}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── STEP 3: Review ── */}
        {step === 'review' && (
          <div className="space-y-4">
            {/* Profile summary */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-semibold text-gray-900 flex items-center gap-2">
                  <User className="w-4 h-4" /> Profil
                </h2>
                <button onClick={() => setStep('profile')} className="text-xs text-gray-500 hover:text-gray-900 flex items-center gap-1">
                  <RefreshCw className="w-3.5 h-3.5" /> Modifier
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-xs text-gray-400 mb-0.5">Nom</p>
                  <p className="font-medium text-gray-900">{profile.full_name}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-400 mb-0.5">Club</p>
                  <p className="font-medium text-gray-900">{getClubName(profile.club_id)}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-400 mb-0.5">Ceinture</p>
                  <p className="font-medium text-gray-900">{getBeltName(profile.belt_id)}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-400 mb-0.5">Genre</p>
                  <p className="font-medium text-gray-900">{profile.gender === 'M' ? 'Masculin' : profile.gender === 'F' ? 'Féminin' : '—'}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-400 mb-0.5">Date de naissance</p>
                  <p className="font-medium text-gray-900">{formatDate(profile.birth_date)}</p>
                </div>
                {profile.weight_kg && (
                  <div>
                    <p className="text-xs text-gray-400 mb-0.5">Poids</p>
                    <p className="font-medium text-gray-900">{profile.weight_kg} kg</p>
                  </div>
                )}
              </div>
            </div>

            {/* Competitions summary */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-semibold text-gray-900 flex items-center gap-2">
                  <Trophy className="w-4 h-4" /> Compétitions sélectionnées
                </h2>
                <button onClick={() => setStep('competitions')} className="text-xs text-gray-500 hover:text-gray-900 flex items-center gap-1">
                  <RefreshCw className="w-3.5 h-3.5" /> Modifier
                </button>
              </div>

              {selectedEntries.length === 0 ? (
                <div className="text-center py-6">
                  <Trophy className="w-8 h-8 text-gray-200 mx-auto mb-2" />
                  <p className="text-sm text-gray-400">Aucune compétition sélectionnée</p>
                  <p className="text-xs text-gray-400 mt-1">Vous pouvez vous inscrire sans sélectionner de compétition</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {selectedEntries.map(entry => {
                    const meta = getDisciplineMeta(entry.competition.comp_type);
                    return (
                      <div key={entry.competition.id} className="flex items-start gap-3 p-3 rounded-xl bg-gray-50 border border-gray-100">
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${meta.bg} ${meta.color}`}>
                          {meta.icon}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-gray-900 text-sm">{entry.competition.name}</p>
                          <p className="text-xs text-gray-500 mt-0.5">{formatDate(entry.competition.date_start)} · {entry.competition.city}</p>
                          {entry.category ? (
                            <span className="inline-flex items-center gap-1 mt-1.5 text-xs text-green-700 bg-green-50 border border-green-200 rounded-full px-2 py-0.5">
                              <Tag className="w-3 h-3" /> {entry.category.name}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 mt-1.5 text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded-full px-2 py-0.5">
                              <Info className="w-3 h-3" /> Sans catégorie
                            </span>
                          )}
                        </div>
                        <CheckCircle2 className="w-4 h-4 text-green-500 flex-shrink-0 mt-1" />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Info note */}
            <div className="flex items-start gap-3 p-4 rounded-xl bg-blue-50 border border-blue-100 text-sm text-blue-800">
              <Info className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <p>Votre inscription sera soumise en statut <strong>En attente</strong>. Le paiement et la validation seront traités séparément par le staff fédéral.</p>
            </div>
          </div>
        )}

        {/* ── STEP 4: Done ── */}
        {step === 'done' && (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-10 text-center">
            <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-4">
              <CheckCircle2 className="w-8 h-8 text-green-600" />
            </div>
            <h2 className="text-xl font-bold text-gray-900 mb-2">Inscription enregistrée !</h2>
            <p className="text-sm text-gray-500 mb-6">
              Votre profil a été mis à jour et vos inscriptions aux compétitions ont été soumises.
              Le staff fédéral examinera votre dossier et vous contactera pour la suite.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <a
                href="/athlete-competition-self-registration"
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gray-900 text-white text-sm font-medium hover:bg-gray-800 transition-colors"
              >
                <Trophy className="w-4 h-4" /> Voir mes inscriptions
              </a>
              <a
                href="/athlete-dashboard"
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-gray-200 text-gray-700 text-sm font-medium hover:bg-gray-50 transition-colors"
              >
                Mon tableau de bord
              </a>
            </div>
          </div>
        )}

        {/* ── Navigation buttons ── */}
        {step !== 'done' && (
          <div className="flex items-center justify-between mt-6">
            <button
              onClick={goBack}
              disabled={step === 'profile'}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl border border-gray-200 text-gray-700 text-sm font-medium hover:bg-gray-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-4 h-4" /> Retour
            </button>

            <button
              onClick={goNext}
              disabled={submitting}
              className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gray-900 text-white text-sm font-semibold hover:bg-gray-800 transition-colors disabled:opacity-60"
            >
              {submitting ? (
                <><Loader2 className="w-4 h-4 animate-spin" /> Enregistrement...</>
              ) : step === 'review' ? (
                <><Check className="w-4 h-4" /> Confirmer l'inscription</>
              ) : (
                <>Suivant <ChevronRight className="w-4 h-4" /></>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
