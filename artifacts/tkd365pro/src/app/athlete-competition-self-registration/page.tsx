'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Trophy, Calendar, MapPin, Clock, ChevronRight, ChevronLeft, CheckCircle2, Upload, FileText, Scale, User, Loader2, X, Search, Star, Swords, Layers, Info, Shield, LayoutGrid, Check, AlertTriangle, Eye, RefreshCw, ClipboardList, Zap, Medal, Hash } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface StagedCompetition {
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
  tatami_count: number;
  require_medical_cert: boolean;
  require_licence: boolean;
  organizer: string;
  description: string;
  contact_email: string;
  is_public: boolean;
}

interface CompetitionCategory {
  id: string;
  competition_id: string;
  name: string;
  comp_type: string;
  gender: string;
  age_group: string;
  weight_min: number;
  weight_max: number;
  weight_label: string;
  max_participants: number;
  bracket_type: string;
  is_active: boolean;
}

interface RegistrationEntry {
  id: string;
  competition_id: string;
  competition_name: string;
  competition_type: string;
  competition_date: string;
  location: string;
  category_id: string | null;
  category_name: string | null;
  weight_category: string | null;
  entry_status: string;
  medical_cert_url: string | null;
  medical_cert_status: string | null;
  payment_status: string;
  entry_fee: number;
  notes: string | null;
  created_at: string;
}

interface BracketAssignment {
  seedId: string;
  competitionId: string;
  competitionName: string;
  competitionDate: string | null;
  categoryName: string;
  weightCategory: string;
  seedNumber: number;
  matchupSlot: number;
  isBye: boolean;
  totalAthletes: number;
  sessionStatus: string;
  discipline: string;
  opponentName: string | null;
  matchDate: string | null;
  matchTime: string | null;
  ringNumber: number | null;
}

type Step = 'browse' | 'category' | 'medical' | 'confirm' | 'confirmation';

// ─── Constants ────────────────────────────────────────────────────────────────

const DISCIPLINE_META: Record<string, { icon: React.ReactNode; color: string; bg: string; border: string; label: string }> = {
  Kyorugi: {
    icon: <Swords className="w-4 h-4" />,
    color: 'text-orange-700',
    bg: 'bg-orange-50',
    border: 'border-orange-200',
    label: 'Kyorugi — Combat',
  },
  Poomsae: {
    icon: <Star className="w-4 h-4" />,
    color: 'text-blue-700',
    bg: 'bg-blue-50',
    border: 'border-blue-200',
    label: 'Poomsae — Formes',
  },
  Casse: {
    icon: <Layers className="w-4 h-4" />,
    color: 'text-purple-700',
    bg: 'bg-purple-50',
    border: 'border-purple-200',
    label: 'Cassage',
  },
};

const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  pending: { label: 'En attente', color: 'text-amber-700', bg: 'bg-amber-50', icon: <Clock className="w-3.5 h-3.5" /> },
  confirmed: { label: 'Confirmée', color: 'text-green-700', bg: 'bg-green-50', icon: <CheckCircle2 className="w-3.5 h-3.5" /> },
  approved: { label: 'Approuvée', color: 'text-emerald-700', bg: 'bg-emerald-50', icon: <Check className="w-3.5 h-3.5" /> },
  rejected: { label: 'Rejetée', color: 'text-red-700', bg: 'bg-red-50', icon: <X className="w-3.5 h-3.5" /> },
  cancelled: { label: 'Annulée', color: 'text-gray-600', bg: 'bg-gray-100', icon: <X className="w-3.5 h-3.5" /> },
};

const WIZARD_STEPS = [
  { key: 'browse', label: 'Compétition', icon: <Trophy className="w-4 h-4" /> },
  { key: 'category', label: 'Catégorie', icon: <Scale className="w-4 h-4" /> },
  { key: 'medical', label: 'Certificat', icon: <FileText className="w-4 h-4" /> },
  { key: 'confirm', label: 'Confirmation', icon: <Check className="w-4 h-4" /> },
];

// ─── Bracket helpers ───────────────────────────────────────────────────────────

const normalizeName = (s: string | null | undefined): string =>
  (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();

const CONFIRMED_ENTRY_STATUSES = ['confirmed', 'approved'];
const CONFIRMED_SESSION_STATUSES = ['active', 'approved', 'published', 'confirmed', 'seeding', 'generated', 'locked'];

// ─── Component ────────────────────────────────────────────────────────────────

export default function AthleteCompetitionSelfRegistration() {
  const { user } = useAuth();
  const { showToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  // State
  const [step, setStep] = useState<Step>('browse');
  const [loading, setLoading] = useState(false);
  const [competitions, setCompetitions] = useState<StagedCompetition[]>([]);
  const [categories, setCategories] = useState<CompetitionCategory[]>([]);
  const [myRegistrations, setMyRegistrations] = useState<RegistrationEntry[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterDiscipline, setFilterDiscipline] = useState<string>('all');
  const [selectedComp, setSelectedComp] = useState<StagedCompetition | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<CompetitionCategory | null>(null);
  const [medicalFile, setMedicalFile] = useState<File | null>(null);
  const [medicalPreview, setMedicalPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmedEntry, setConfirmedEntry] = useState<RegistrationEntry | null>(null);
  const [bracketAssignments, setBracketAssignments] = useState<BracketAssignment[]>([]);
  const [bracketsLoading, setBracketsLoading] = useState(false);
  const [athleteProfile, setAthleteProfile] = useState<{ id: string; full_name: string; license_no: string } | null>(null);
  const [activeTab, setActiveTab] = useState<'register' | 'my-registrations' | 'my-brackets'>('register');

  // ─── Load data ──────────────────────────────────────────────────────────────

  const loadAthleteProfile = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase
      .from('athletes')
      .select('id, full_name:name, license_no')
      .eq('user_id', user.id)
      .maybeSingle();
    if (data) setAthleteProfile(data);
  }, [user, supabase]);

  const loadStagedCompetitions = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('competitions')
      .select('id, name, comp_type, staging_status, date_start, date_end, registration_deadline, venue, city, level, tatami_count, require_medical_cert, require_licence, organizer, description:instance_notes, contact_email, is_public')
      .in('staging_status', ['open', 'staged'])
      .eq('is_public', true)
      .order('date_start', { ascending: true });
    if (error) {
      showToast('Erreur lors du chargement des compétitions', 'error');
    } else {
      setCompetitions(data || []);
    }
    setLoading(false);
  }, [supabase, showToast]);

  const loadMyRegistrations = useCallback(async () => {
    if (!athleteProfile) return;
    const { data, error } = await supabase
      .from('athlete_competition_entries')
      .select('id, competition_id, competition_name, competition_type, competition_date, location, category_id, category_name, weight_category, entry_status, medical_cert_url, medical_cert_status, payment_status, entry_fee, notes, created_at')
      .eq('athlete_id', athleteProfile.id)
      .order('created_at', { ascending: false });
    if (!error && data) setMyRegistrations(data);
  }, [athleteProfile, supabase]);

  const loadCategories = useCallback(async (competitionId: string) => {
    const { data, error } = await supabase
      .from('competition_categories')
      .select('id, competition_id, name, comp_type, gender, age_group, weight_min, weight_max, weight_label, max_participants, bracket_type, is_active')
      .eq('competition_id', competitionId)
      .eq('is_active', true)
      .order('sort_order', { ascending: true });
    if (!error && data) setCategories(data);
  }, [supabase]);

  const loadBracketAssignments = useCallback(async () => {
    if (!athleteProfile) return;
    setBracketsLoading(true);
    try {
      const { data: entries } = await supabase
        .from('athlete_competition_entries')
        .select('competition_id, competition_name, competition_date, category_name, weight_category, entry_status')
        .eq('athlete_id', athleteProfile.id)
        .in('entry_status', CONFIRMED_ENTRY_STATUSES);

      const confirmed = entries || [];
      if (confirmed.length === 0) {
        setBracketAssignments([]);
        return;
      }
      const compIds = Array.from(new Set(confirmed.map((e) => e.competition_id as string)));
      const myName = normalizeName(athleteProfile.full_name);

      const [seedsRes, sessionsRes, matchesRes] = await Promise.all([
        supabase.from('bracket_athlete_seeds').select('*').in('competition_id', compIds),
        supabase.from('bracket_generation_sessions').select('*').in('competition_id', compIds),
        supabase.from('tournament_match_calendar').select('*').in('competition_id', compIds),
      ]);

      const seeds = (seedsRes.data || []) as Record<string, any>[];
      const sessions = (sessionsRes.data || []) as Record<string, any>[];
      const matches = (matchesRes.data || []) as Record<string, any>[];

      const result: BracketAssignment[] = [];
      for (const seed of seeds) {
        if (normalizeName(seed.athlete_name) !== myName) continue;
        const session = sessions.find((s) => s.id === seed.session_id);
        if (!session || !CONFIRMED_SESSION_STATUSES.includes(String(session.status || '').toLowerCase())) continue;
        const entry = confirmed.find((e) => e.competition_id === seed.competition_id);
        const myMatch = matches
          .filter(
            (m) =>
              m.competition_id === seed.competition_id &&
              (normalizeName(m.athlete_a_name) === myName || normalizeName(m.athlete_b_name) === myName) &&
              m.status !== 'completed'
          )
          .sort((a, b) => `${a.match_date || ''}${a.match_time || ''}`.localeCompare(`${b.match_date || ''}${b.match_time || ''}`))[0];
        const opponent = myMatch
          ? normalizeName(myMatch.athlete_a_name) === myName
            ? myMatch.athlete_b_name
            : myMatch.athlete_a_name
          : null;
        result.push({
          seedId: String(seed.id),
          competitionId: String(seed.competition_id),
          competitionName: entry?.competition_name || '—',
          competitionDate: entry?.competition_date || null,
          categoryName: session.category_name || entry?.category_name || '—',
          weightCategory: seed.weight_category || entry?.weight_category || '—',
          seedNumber: Number(seed.seed_number) || 0,
          matchupSlot: Number(seed.matchup_slot) || 0,
          isBye: !!seed.is_bye,
          totalAthletes: Number(session.total_athletes) || 0,
          sessionStatus: String(session.status || ''),
          discipline: session.discipline || '',
          opponentName: opponent || null,
          matchDate: myMatch?.match_date || null,
          matchTime: myMatch?.match_time || null,
          ringNumber: myMatch?.ring_number ?? null,
        });
      }
      setBracketAssignments(result);
    } catch {
      showToast('Erreur lors du chargement des brackets', 'error');
    } finally {
      setBracketsLoading(false);
    }
  }, [athleteProfile, supabase, showToast]);

  useEffect(() => {
    if (athleteProfile) loadBracketAssignments();
  }, [athleteProfile, loadBracketAssignments]);

  useEffect(() => {
    loadAthleteProfile();
    loadStagedCompetitions();
  }, [loadAthleteProfile, loadStagedCompetitions]);

  useEffect(() => {
    if (athleteProfile) loadMyRegistrations();
  }, [athleteProfile, loadMyRegistrations]);

  // ─── Handlers ───────────────────────────────────────────────────────────────

  const handleSelectCompetition = async (comp: StagedCompetition) => {
    setSelectedComp(comp);
    await loadCategories(comp.id);
    setStep('category');
  };

  const handleSelectCategory = (cat: CompetitionCategory) => {
    setSelectedCategory(cat);
    if (selectedComp?.require_medical_cert) {
      setStep('medical');
    } else {
      setStep('confirm');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      showToast('Fichier trop volumineux (max 10 Mo)', 'error');
      return;
    }
    setMedicalFile(file);
    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = (ev) => setMedicalPreview(ev.target?.result as string);
      reader.readAsDataURL(file);
    } else {
      setMedicalPreview(null);
    }
  };

  const handleUploadAndContinue = async () => {
    if (!medicalFile) {
      showToast('Veuillez sélectionner un certificat médical', 'error');
      return;
    }
    setUploading(true);
    try {
      const ext = medicalFile.name.split('.').pop();
      const path = `medical-certs/${user?.id}/${Date.now()}.${ext}`;
      const { error: uploadError } = await supabase.storage
        .from('athlete-certificates')
        .upload(path, medicalFile, { upsert: true });
      if (uploadError) throw uploadError;
      const { data: urlData } = supabase.storage.from('athlete-certificates').getPublicUrl(path);
      setMedicalPreview(urlData?.publicUrl || null);
      setStep('confirm');
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Erreur lors du téléversement';
      showToast(message, 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmitRegistration = async () => {
    if (!selectedComp || !selectedCategory || !athleteProfile) {
      showToast('Données manquantes pour l\'inscription', 'error');
      return;
    }
    setSubmitting(true);
    try {
      let medicalCertUrl: string | null = null;
      if (medicalFile) {
        const ext = medicalFile.name.split('.').pop();
        const path = `medical-certs/${user?.id}/${Date.now()}.${ext}`;
        const { error: uploadError } = await supabase.storage
          .from('athlete-certificates')
          .upload(path, medicalFile, { upsert: true });
        if (uploadError) throw uploadError;
        const { data: urlData } = supabase.storage.from('athlete-certificates').getPublicUrl(path);
        medicalCertUrl = urlData?.publicUrl || null;
      }

      const entryData = {
        athlete_id: athleteProfile.id,
        competition_id: selectedComp.id,
        competition_name: selectedComp.name,
        competition_type: selectedComp.comp_type,
        competition_date: selectedComp.date_start,
        location: `${selectedComp.venue}, ${selectedComp.city}`,
        category_id: selectedCategory.id,
        category_name: selectedCategory.name,
        weight_category: selectedCategory.weight_label || `${selectedCategory.weight_min}–${selectedCategory.weight_max} kg`,
        entry_status: 'pending',
        medical_cert_url: medicalCertUrl,
        medical_cert_status: medicalCertUrl ? 'submitted' : 'not_required',
        payment_status: 'unpaid',
        entry_fee: 0,
        notes: null,
      };

      const { data, error } = await supabase
        .from('athlete_competition_entries')
        .insert(entryData)
        .select()
        .single();

      if (error) throw error;

      setConfirmedEntry(data);
      setStep('confirmation');
      await loadMyRegistrations();
      showToast('Inscription soumise avec succès !', 'success');
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Erreur lors de l\'inscription';
      showToast(message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setStep('browse');
    setSelectedComp(null);
    setSelectedCategory(null);
    setMedicalFile(null);
    setMedicalPreview(null);
    setConfirmedEntry(null);
  };

  // ─── Filtered competitions ───────────────────────────────────────────────────

  const filteredComps = competitions.filter((c) => {
    const matchSearch = c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.city.toLowerCase().includes(searchQuery.toLowerCase());
    const matchDiscipline = filterDiscipline === 'all' || c.comp_type === filterDiscipline;
    return matchSearch && matchDiscipline;
  });

  // ─── Step index for progress bar ────────────────────────────────────────────

  const stepIndex = WIZARD_STEPS.findIndex((s) => s.key === step);

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-5xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-700 flex items-center justify-center shadow-md">
              <Trophy className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900" style={{ fontFamily: 'DM Sans, sans-serif' }}>
                Inscription Compétition
              </h1>
              <p className="text-sm text-slate-500">Inscrivez-vous aux compétitions en staging ouvertes</p>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex gap-1 mt-5 bg-white border border-slate-200 rounded-xl p-1 w-fit shadow-sm">
            <button
              onClick={() => { setActiveTab('register'); handleReset(); }}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${activeTab === 'register' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'}`}
            >
              <span className="flex items-center gap-2"><Zap className="w-4 h-4" />Nouvelle inscription</span>
            </button>
            <button
              onClick={() => setActiveTab('my-registrations')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${activeTab === 'my-registrations' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'}`}
            >
              <span className="flex items-center gap-2"><ClipboardList className="w-4 h-4" />Mes inscriptions {myRegistrations.length > 0 && <span className="bg-blue-100 text-blue-700 text-xs px-1.5 py-0.5 rounded-full">{myRegistrations.length}</span>}</span>
            </button>
            <button
              onClick={() => { setActiveTab('my-brackets'); loadBracketAssignments(); }}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${activeTab === 'my-brackets' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'}`}
            >
              <span className="flex items-center gap-2"><Hash className="w-4 h-4" />Mes brackets {bracketAssignments.length > 0 && <span className="bg-blue-100 text-blue-700 text-xs px-1.5 py-0.5 rounded-full">{bracketAssignments.length}</span>}</span>
            </button>
          </div>
        </div>

        {/* ── MY BRACKETS TAB ── */}
        {activeTab === 'my-brackets' && (
          <div className="space-y-4">
            {bracketsLoading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="w-8 h-8 text-blue-500 animate-spin" />
              </div>
            ) : bracketAssignments.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-sm">
                <Hash className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                <p className="text-slate-500 font-medium">Aucune affectation de bracket confirmée</p>
                <p className="text-slate-400 text-sm mt-1">Votre position apparaîtra ici une fois votre inscription validée et le tirage au sort publié</p>
                <button onClick={loadBracketAssignments} className="mt-4 flex items-center gap-2 mx-auto px-4 py-2 bg-slate-100 text-slate-600 rounded-lg text-sm hover:bg-slate-200 transition-colors">
                  <RefreshCw className="w-4 h-4" />Actualiser
                </button>
              </div>
            ) : (
              bracketAssignments.map((b) => (
                <div key={b.seedId} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                  <div className="flex items-start justify-between gap-4 flex-wrap">
                    <div>
                      <h3 className="font-semibold text-slate-900">{b.competitionName}</h3>
                      <p className="text-sm text-slate-500 mt-0.5">{b.categoryName} — {b.weightCategory}</p>
                      <p className="text-xs text-slate-400 mt-1 flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" />{b.competitionDate ? new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(b.competitionDate)) : '—'}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-green-50 text-green-700">
                      <CheckCircle2 className="w-3.5 h-3.5" />Bracket confirmé
                    </span>
                  </div>
                  <div className="grid sm:grid-cols-4 gap-3 mt-4 text-sm">
                    <div className="bg-slate-50 rounded-xl p-3">
                      <p className="text-xs text-slate-500">Tête de série</p>
                      <p className="font-semibold text-slate-900">#{b.seedNumber || '—'}</p>
                    </div>
                    <div className="bg-slate-50 rounded-xl p-3">
                      <p className="text-xs text-slate-500">Position (slot)</p>
                      <p className="font-semibold text-slate-900">{b.matchupSlot || '—'}{b.isBye ? ' · Bye' : ''}</p>
                    </div>
                    <div className="bg-slate-50 rounded-xl p-3">
                      <p className="text-xs text-slate-500">Athlètes dans le bracket</p>
                      <p className="font-semibold text-slate-900">{b.totalAthletes || '—'}</p>
                    </div>
                    <div className="bg-slate-50 rounded-xl p-3">
                      <p className="text-xs text-slate-500">Prochain adversaire</p>
                      <p className="font-semibold text-slate-900 truncate">{b.opponentName || 'À déterminer'}</p>
                    </div>
                  </div>
                  {(b.matchDate || b.matchTime || b.ringNumber !== null) && (
                    <div className="flex items-center gap-4 mt-3 text-xs text-slate-500 flex-wrap">
                      {b.matchDate && <span className="flex items-center gap-1"><Calendar className="w-3.5 h-3.5" />{new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(b.matchDate))}</span>}
                      {b.matchTime && <span className="flex items-center gap-1"><Clock className="w-3.5 h-3.5" />{b.matchTime}</span>}
                      {b.ringNumber !== null && <span className="flex items-center gap-1"><LayoutGrid className="w-3.5 h-3.5" />Tatami {b.ringNumber}</span>}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}
        {activeTab === 'my-registrations' && (
          <div className="space-y-4">
            {myRegistrations.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-sm">
                <ClipboardList className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                <p className="text-slate-500 font-medium">Aucune inscription trouvée</p>
                <p className="text-slate-400 text-sm mt-1">Vos inscriptions aux compétitions apparaîtront ici</p>
                <button onClick={() => setActiveTab('register')} className="mt-4 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors">
                  S'inscrire à une compétition
                </button>
              </div>
            ) : (
              myRegistrations.map((reg) => {
                const statusCfg = STATUS_CONFIG[reg.entry_status] || STATUS_CONFIG.pending;
                const discMeta = DISCIPLINE_META[reg.competition_type] || DISCIPLINE_META.Kyorugi;
                return (
                  <div key={reg.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:shadow-md transition-shadow">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-start gap-4">
                        <div className={`w-10 h-10 rounded-xl ${discMeta.bg} ${discMeta.border} border flex items-center justify-center flex-shrink-0`}>
                          <span className={discMeta.color}>{discMeta.icon}</span>
                        </div>
                        <div>
                          <h3 className="font-semibold text-slate-900">{reg.competition_name}</h3>
                          <p className="text-sm text-slate-500 mt-0.5">{reg.category_name || reg.weight_category || 'Catégorie non définie'}</p>
                          <div className="flex items-center gap-3 mt-2 flex-wrap">
                            <span className="flex items-center gap-1 text-xs text-slate-500">
                              <Calendar className="w-3.5 h-3.5" />{reg.competition_date ? new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(reg.competition_date)) : '—'}
                            </span>
                            <span className="flex items-center gap-1 text-xs text-slate-500">
                              <MapPin className="w-3.5 h-3.5" />{reg.location || '—'}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-2">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${statusCfg.bg} ${statusCfg.color}`}>
                          {statusCfg.icon}{statusCfg.label}
                        </span>
                        {reg.medical_cert_url && (
                          <a href={reg.medical_cert_url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-xs text-blue-600 hover:underline">
                            <Eye className="w-3 h-3" />Certificat médical
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* ── REGISTRATION WIZARD ── */}
        {activeTab === 'register' && step !== 'confirmation' && (
          <>
            {/* Progress bar */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 mb-6 shadow-sm">
              <div className="flex items-center gap-2">
                {WIZARD_STEPS.map((s, i) => {
                  const isActive = s.key === step;
                  const isDone = i < stepIndex;
                  return (
                    <React.Fragment key={s.key}>
                      <div className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${isActive ? 'bg-blue-600 text-white' : isDone ? 'bg-emerald-50 text-emerald-700' : 'text-slate-400'}`}>
                        {isDone ? <Check className="w-4 h-4" /> : s.icon}
                        <span className="hidden sm:inline">{s.label}</span>
                      </div>
                      {i < WIZARD_STEPS.length - 1 && (
                        <ChevronRight className={`w-4 h-4 flex-shrink-0 ${i < stepIndex ? 'text-emerald-400' : 'text-slate-300'}`} />
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            </div>

            {/* ── STEP 1: Browse competitions ── */}
            {step === 'browse' && (
              <div>
                {/* Filters */}
                <div className="flex flex-col sm:flex-row gap-3 mb-5">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Rechercher une compétition..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full pl-9 pr-4 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                    />
                  </div>
                  <div className="flex gap-2">
                    {['all', 'Kyorugi', 'Poomsae', 'Casse'].map((d) => (
                      <button
                        key={d}
                        onClick={() => setFilterDiscipline(d)}
                        className={`px-3 py-2 rounded-xl text-sm font-medium border transition-all ${filterDiscipline === d ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-600 border-slate-200 hover:border-blue-300'}`}
                      >
                        {d === 'all' ? 'Toutes' : d}
                      </button>
                    ))}
                  </div>
                </div>

                {loading ? (
                  <div className="flex items-center justify-center py-16">
                    <Loader2 className="w-8 h-8 text-blue-500 animate-spin" />
                  </div>
                ) : filteredComps.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-sm">
                    <Trophy className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                    <p className="text-slate-500 font-medium">Aucune compétition disponible</p>
                    <p className="text-slate-400 text-sm mt-1">Les compétitions ouvertes aux inscriptions apparaîtront ici</p>
                    <button onClick={loadStagedCompetitions} className="mt-4 flex items-center gap-2 mx-auto px-4 py-2 bg-slate-100 text-slate-600 rounded-lg text-sm hover:bg-slate-200 transition-colors">
                      <RefreshCw className="w-4 h-4" />Actualiser
                    </button>
                  </div>
                ) : (
                  <div className="grid gap-4">
                    {filteredComps.map((comp) => {
                      const discMeta = DISCIPLINE_META[comp.comp_type] || DISCIPLINE_META.Kyorugi;
                      const deadline = comp.registration_deadline ? new Date(comp.registration_deadline) : null;
                      const daysLeft = deadline ? Math.ceil((deadline.getTime() - Date.now()) / 86400000) : null;
                      const isUrgent = daysLeft !== null && daysLeft <= 3;
                      return (
                        <div key={comp.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm hover:shadow-md hover:border-blue-200 transition-all cursor-pointer group" onClick={() => handleSelectCompetition(comp)}>
                          <div className="p-5">
                            <div className="flex items-start justify-between gap-4">
                              <div className="flex items-start gap-4">
                                <div className={`w-12 h-12 rounded-xl ${discMeta.bg} ${discMeta.border} border flex items-center justify-center flex-shrink-0`}>
                                  <span className={`${discMeta.color} scale-125`}>{discMeta.icon}</span>
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <h3 className="font-semibold text-slate-900 group-hover:text-blue-700 transition-colors">{comp.name}</h3>
                                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${discMeta.bg} ${discMeta.color}`}>{comp.comp_type}</span>
                                    <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{comp.level}</span>
                                  </div>
                                  <div className="flex items-center gap-4 mt-2 flex-wrap">
                                    <span className="flex items-center gap-1.5 text-sm text-slate-500">
                                      <Calendar className="w-4 h-4 text-slate-400" />
                                      {new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(comp.date_start))}
                                    </span>
                                    <span className="flex items-center gap-1.5 text-sm text-slate-500">
                                      <MapPin className="w-4 h-4 text-slate-400" />{comp.venue}, {comp.city}
                                    </span>
                                    <span className="flex items-center gap-1.5 text-sm text-slate-500">
                                      <LayoutGrid className="w-4 h-4 text-slate-400" />{comp.tatami_count} tatami{comp.tatami_count > 1 ? 's' : ''}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-2 mt-2 flex-wrap">
                                    {comp.require_medical_cert && (
                                      <span className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                                        <FileText className="w-3 h-3" />Certificat médical requis
                                      </span>
                                    )}
                                    {comp.require_licence && (
                                      <span className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                                        <Shield className="w-3 h-3" />Licence requise
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                              <div className="flex flex-col items-end gap-2 flex-shrink-0">
                                {daysLeft !== null && (
                                  <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${isUrgent ? 'bg-red-50 text-red-700 border border-red-200' : 'bg-green-50 text-green-700 border border-green-200'}`}>
                                    {daysLeft <= 0 ? 'Clôturé' : `${daysLeft}j restants`}
                                  </span>
                                )}
                                <span className="flex items-center gap-1 text-sm text-blue-600 font-medium group-hover:gap-2 transition-all">
                                  S'inscrire <ChevronRight className="w-4 h-4" />
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ── STEP 2: Select category ── */}
            {step === 'category' && selectedComp && (
              <div>
                <button onClick={() => setStep('browse')} className="flex items-center gap-2 text-sm text-slate-500 hover:text-slate-700 mb-5 transition-colors">
                  <ChevronLeft className="w-4 h-4" />Retour aux compétitions
                </button>

                {/* Competition summary */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 mb-5 shadow-sm">
                  <div className="flex items-center gap-3">
                    <div className={`w-10 h-10 rounded-xl ${(DISCIPLINE_META[selectedComp.comp_type] || DISCIPLINE_META.Kyorugi).bg} flex items-center justify-center`}>
                      <span className={(DISCIPLINE_META[selectedComp.comp_type] || DISCIPLINE_META.Kyorugi).color}>
                        {(DISCIPLINE_META[selectedComp.comp_type] || DISCIPLINE_META.Kyorugi).icon}
                      </span>
                    </div>
                    <div>
                      <h2 className="font-semibold text-slate-900">{selectedComp.name}</h2>
                      <p className="text-sm text-slate-500">{new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(selectedComp.date_start))} — {selectedComp.venue}, {selectedComp.city}</p>
                    </div>
                  </div>
                </div>

                <h2 className="text-lg font-semibold text-slate-900 mb-4">Choisissez votre catégorie de poids</h2>

                {categories.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center shadow-sm">
                    <Scale className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                    <p className="text-slate-500">Aucune catégorie configurée pour cette compétition</p>
                  </div>
                ) : (
                  <div className="grid sm:grid-cols-2 gap-3">
                    {categories.map((cat) => (
                      <button
                        key={cat.id}
                        onClick={() => handleSelectCategory(cat)}
                        className="bg-white rounded-2xl border border-slate-200 p-4 text-left hover:border-blue-400 hover:shadow-md transition-all group"
                      >
                        <div className="flex items-start justify-between">
                          <div>
                            <h3 className="font-semibold text-slate-900 group-hover:text-blue-700 transition-colors">{cat.name}</h3>
                            <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                              <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{cat.age_group}</span>
                              <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                                {cat.gender === 'H' ? '♂ Hommes' : cat.gender === 'F' ? '♀ Femmes' : '⚥ Mixte'}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 mt-2 text-sm text-slate-500">
                              <Scale className="w-4 h-4 text-slate-400" />
                              {cat.weight_label || `${cat.weight_min} – ${cat.weight_max} kg`}
                            </div>
                          </div>
                          <div className="flex flex-col items-end gap-1">
                            <span className="text-xs text-slate-400 flex items-center gap-1">
                              <User className="w-3.5 h-3.5" />max {cat.max_participants}
                            </span>
                            <ChevronRight className="w-4 h-4 text-blue-400 group-hover:translate-x-1 transition-transform" />
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ── STEP 3: Medical certificate ── */}
            {step === 'medical' && selectedComp && selectedCategory && (
              <div>
                <button onClick={() => setStep('category')} className="flex items-center gap-2 text-sm text-slate-500 hover:text-slate-700 mb-5 transition-colors">
                  <ChevronLeft className="w-4 h-4" />Retour aux catégories
                </button>

                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="p-6 border-b border-slate-100">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center">
                        <FileText className="w-5 h-5 text-amber-600" />
                      </div>
                      <div>
                        <h2 className="font-semibold text-slate-900">Certificat médical de non contre-indication</h2>
                        <p className="text-sm text-slate-500">Requis pour participer à <span className="font-medium">{selectedComp.name}</span></p>
                      </div>
                    </div>
                  </div>

                  <div className="p-6">
                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-6 flex items-start gap-3">
                      <Info className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                      <div className="text-sm text-amber-800">
                        <p className="font-medium mb-1">Certificat médical obligatoire</p>
                        <p>Le certificat doit être établi par un médecin et dater de moins de 12 mois. Formats acceptés : PDF, JPG, PNG (max 10 Mo).</p>
                      </div>
                    </div>

                    {/* Upload zone */}
                    <label className={`block border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all ${medicalFile ? 'border-green-400 bg-green-50' : 'border-slate-300 hover:border-blue-400 hover:bg-blue-50'}`}>
                      <input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={handleFileChange} className="hidden" />
                      {medicalFile ? (
                        <div>
                          {medicalPreview && medicalFile.type.startsWith('image/') ? (
                            <img src={medicalPreview} alt="Aperçu certificat médical" className="max-h-40 mx-auto rounded-lg mb-3 object-contain" />
                          ) : (
                            <FileText className="w-12 h-12 text-green-500 mx-auto mb-3" />
                          )}
                          <p className="font-medium text-green-700">{medicalFile.name}</p>
                          <p className="text-sm text-green-600 mt-1">{(medicalFile.size / 1024 / 1024).toFixed(2)} Mo — Cliquez pour changer</p>
                        </div>
                      ) : (
                        <div>
                          <Upload className="w-12 h-12 text-slate-400 mx-auto mb-3" />
                          <p className="font-medium text-slate-700">Glissez votre certificat ici</p>
                          <p className="text-sm text-slate-500 mt-1">ou cliquez pour sélectionner un fichier</p>
                          <p className="text-xs text-slate-400 mt-2">PDF, JPG, PNG — max 10 Mo</p>
                        </div>
                      )}
                    </label>

                    <div className="flex gap-3 mt-6">
                      <button
                        onClick={() => setStep('confirm')}
                        className="flex-1 py-2.5 border border-slate-200 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors"
                      >
                        Passer cette étape
                      </button>
                      <button
                        onClick={handleUploadAndContinue}
                        disabled={!medicalFile || uploading}
                        className="flex-1 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
                      >
                        {uploading ? <><Loader2 className="w-4 h-4 animate-spin" />Téléversement...</> : <><Upload className="w-4 h-4" />Continuer</>}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ── STEP 4: Confirm ── */}
            {step === 'confirm' && selectedComp && selectedCategory && (
              <div>
                <button onClick={() => setStep(selectedComp.require_medical_cert ? 'medical' : 'category')} className="flex items-center gap-2 text-sm text-slate-500 hover:text-slate-700 mb-5 transition-colors">
                  <ChevronLeft className="w-4 h-4" />Retour
                </button>

                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="p-6 border-b border-slate-100">
                    <h2 className="font-semibold text-slate-900 text-lg">Récapitulatif de votre inscription</h2>
                    <p className="text-sm text-slate-500 mt-1">Vérifiez les informations avant de soumettre</p>
                  </div>

                  <div className="p-6 space-y-5">
                    {/* Competition info */}
                    <div className="bg-slate-50 rounded-xl p-4 space-y-3">
                      <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wide">Compétition</h3>
                      <div className="grid sm:grid-cols-2 gap-3 text-sm">
                        <div>
                          <p className="text-slate-500">Nom</p>
                          <p className="font-medium text-slate-900">{selectedComp.name}</p>
                        </div>
                        <div>
                          <p className="text-slate-500">Discipline</p>
                          <p className="font-medium text-slate-900">{selectedComp.comp_type}</p>
                        </div>
                        <div>
                          <p className="text-slate-500">Date</p>
                          <p className="font-medium text-slate-900">{new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(selectedComp.date_start))}</p>
                        </div>
                        <div>
                          <p className="text-slate-500">Lieu</p>
                          <p className="font-medium text-slate-900">{selectedComp.venue}, {selectedComp.city}</p>
                        </div>
                      </div>
                    </div>

                    {/* Category info */}
                    <div className="bg-slate-50 rounded-xl p-4 space-y-3">
                      <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wide">Catégorie sélectionnée</h3>
                      <div className="grid sm:grid-cols-2 gap-3 text-sm">
                        <div>
                          <p className="text-slate-500">Catégorie</p>
                          <p className="font-medium text-slate-900">{selectedCategory.name}</p>
                        </div>
                        <div>
                          <p className="text-slate-500">Poids</p>
                          <p className="font-medium text-slate-900">{selectedCategory.weight_label || `${selectedCategory.weight_min}–${selectedCategory.weight_max} kg`}</p>
                        </div>
                        <div>
                          <p className="text-slate-500">Groupe d'âge</p>
                          <p className="font-medium text-slate-900">{selectedCategory.age_group}</p>
                        </div>
                        <div>
                          <p className="text-slate-500">Genre</p>
                          <p className="font-medium text-slate-900">{selectedCategory.gender === 'H' ? 'Hommes' : selectedCategory.gender === 'F' ? 'Femmes' : 'Mixte'}</p>
                        </div>
                      </div>
                    </div>

                    {/* Medical cert status */}
                    <div className={`rounded-xl p-4 flex items-center gap-3 ${medicalFile ? 'bg-green-50 border border-green-200' : 'bg-amber-50 border border-amber-200'}`}>
                      {medicalFile ? (
                        <><CheckCircle2 className="w-5 h-5 text-green-600 flex-shrink-0" /><div><p className="text-sm font-medium text-green-800">Certificat médical joint</p><p className="text-xs text-green-600">{medicalFile.name}</p></div></>
                      ) : (
                        <><AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0" /><div><p className="text-sm font-medium text-amber-800">Certificat médical non joint</p><p className="text-xs text-amber-600">Vous pourrez le soumettre ultérieurement</p></div></>
                      )}
                    </div>

                    {/* Athlete info */}
                    {athleteProfile && (
                      <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex items-center gap-3">
                        <User className="w-5 h-5 text-blue-600 flex-shrink-0" />
                        <div>
                          <p className="text-sm font-medium text-blue-900">{athleteProfile.full_name}</p>
                          <p className="text-xs text-blue-600">Licence : {athleteProfile.license_no || 'Non renseignée'}</p>
                        </div>
                      </div>
                    )}

                    <button
                      onClick={handleSubmitRegistration}
                      disabled={submitting}
                      className="w-full py-3 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-xl font-semibold hover:from-blue-700 hover:to-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2 shadow-md"
                    >
                      {submitting ? <><Loader2 className="w-5 h-5 animate-spin" />Inscription en cours...</> : <><CheckCircle2 className="w-5 h-5" />Confirmer l'inscription</>}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {/* ── CONFIRMATION SCREEN ── */}
        {activeTab === 'register' && step === 'confirmation' && confirmedEntry && (
          <div className="space-y-6">
            {/* Success banner */}
            <div className="bg-gradient-to-br from-emerald-500 to-green-600 rounded-2xl p-6 text-white shadow-lg">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-white/20 flex items-center justify-center flex-shrink-0">
                  <CheckCircle2 className="w-8 h-8 text-white" />
                </div>
                <div>
                  <h2 className="text-xl font-bold">Inscription confirmée !</h2>
                  <p className="text-emerald-100 mt-1">Votre demande d'inscription a été soumise avec succès</p>
                </div>
              </div>
              <div className="mt-4 grid sm:grid-cols-3 gap-3">
                <div className="bg-white/15 rounded-xl p-3">
                  <p className="text-xs text-emerald-200">Compétition</p>
                  <p className="font-semibold text-sm mt-0.5">{confirmedEntry.competition_name}</p>
                </div>
                <div className="bg-white/15 rounded-xl p-3">
                  <p className="text-xs text-emerald-200">Catégorie</p>
                  <p className="font-semibold text-sm mt-0.5">{confirmedEntry.category_name || confirmedEntry.weight_category || '—'}</p>
                </div>
                <div className="bg-white/15 rounded-xl p-3">
                  <p className="text-xs text-emerald-200">Statut</p>
                  <p className="font-semibold text-sm mt-0.5">En attente de validation</p>
                </div>
              </div>
            </div>

            {/* Bracket assignment notice */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-5 flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-center flex-shrink-0">
                  <Hash className="w-4 h-4 text-indigo-600" />
                </div>
                <div className="flex-1">
                  <h3 className="font-semibold text-slate-900">Affectation de bracket</h3>
                  <p className="text-xs text-slate-500 mt-0.5">Votre position dans le bracket sera disponible après validation de votre inscription et tirage au sort officiel.</p>
                  <button
                    onClick={() => setActiveTab('my-brackets')}
                    className="mt-3 inline-flex items-center gap-2 px-3 py-1.5 bg-indigo-50 text-indigo-700 rounded-lg text-xs font-medium hover:bg-indigo-100 transition-colors"
                  >
                    <Hash className="w-3.5 h-3.5" />Voir mes brackets
                  </button>
                </div>
              </div>
            </div>

            {/* Next steps */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
              <h3 className="font-semibold text-slate-900 mb-4 flex items-center gap-2">
                <Medal className="w-5 h-5 text-amber-500" />Prochaines étapes
              </h3>
              <div className="space-y-3">
                {[
                  { icon: <Shield className="w-4 h-4 text-blue-500" />, title: 'Validation de votre dossier', desc: 'Le staff fédéral vérifiera votre licence et certificat médical' },
                  { icon: <FileText className="w-4 h-4 text-amber-500" />, title: 'Confirmation par email', desc: `Un email de confirmation sera envoyé à ${user?.email || 'votre adresse'}` },
                  { icon: <Hash className="w-4 h-4 text-indigo-500" />, title: 'Tirage au sort', desc: 'Le bracket officiel sera publié après clôture des inscriptions' },
                  { icon: <Trophy className="w-4 h-4 text-emerald-500" />, title: 'Jour J', desc: 'Présentez-vous à l\'accueil avec votre licence et certificat médical' },
                ].map((item, i) => (
                  <div key={i} className="flex items-start gap-3 p-3 rounded-xl bg-slate-50">
                    <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center flex-shrink-0 shadow-sm">
                      {item.icon}
                    </div>
                    <div>
                      <p className="text-sm font-medium text-slate-900">{item.title}</p>
                      <p className="text-xs text-slate-500 mt-0.5">{item.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Actions */}
            <div className="flex gap-3">
              <button
                onClick={handleReset}
                className="flex-1 py-3 border border-slate-200 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors flex items-center justify-center gap-2"
              >
                <Trophy className="w-4 h-4" />S'inscrire à une autre compétition
              </button>
              <button
                onClick={() => setActiveTab('my-registrations')}
                className="flex-1 py-3 bg-blue-600 text-white rounded-xl text-sm font-medium hover:bg-blue-700 transition-colors flex items-center justify-center gap-2"
              >
                <ClipboardList className="w-4 h-4" />Voir mes inscriptions
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
