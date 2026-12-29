'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Trophy, CheckCircle2, ChevronRight, ChevronLeft, AlertCircle, Loader2, Calendar, MapPin, Scale, Shield, Clock, XCircle, Search, Swords, Star, Layers } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { COUNTRY_PROFILE, formatCurrencyXOF } from '@/lib/countryProfile';

import { useStaffGuard } from '@/hooks/useStaffGuard';

// ─── Types ────────────────────────────────────────────────────────────────────

type EntryStatus = 'pending' | 'confirmed' | 'approved' | 'rejected' | 'cancelled';
type PaymentStatus = 'unpaid' | 'pending_verification' | 'paid' | 'refunded' | 'waived';
type EntryType = 'athlete' | 'club';
type Step = 0 | 1 | 2 | 3;

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  date_start: string;
  date_end: string | null;
  location: string | null;
  registration_deadline: string | null;
  max_participants: number | null;
}

interface CompetitionCategory {
  id: string;
  name: string;
  comp_type: string;
  gender: string;
  age_group: string | null;
  weight_label: string | null;
  max_participants: number;
  entry_fee?: number | null;
}

interface EntryForm {
  entry_type: EntryType;
  athlete_full_name: string;
  athlete_license_no: string;
  athlete_birth_date: string;
  athlete_gender: string;
  athlete_belt_grade: string;
  athlete_weight: string;
  athlete_nationality: string;
  club_name: string;
  club_contact_name: string;
  club_contact_email: string;
  club_contact_phone: string;
  category_id: string;
  category_name: string;
  medical_cert_valid: boolean;
  licence_valid: boolean;
  notes: string;
  submitter_email: string;
  payment_method: string;
  payment_ref: string;
}

interface ConfirmationData {
  confirmation_code: string;
  entry_status: EntryStatus;
  payment_status: PaymentStatus;
  athlete_full_name: string;
  competition_name: string;
  category_name: string;
  entry_fee: number;
  submitter_email: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const STEPS = ['Compétition', 'Informations', 'Paiement', 'Confirmation'];

const BELT_OPTIONS = ['Blanche', 'Jaune', 'Orange', 'Verte', 'Bleue', 'Rouge', '1er Dan', '2e Dan', '3e Dan', '4e Dan', '5e Dan', '6e Dan'];
const PAYMENT_METHODS = ['Virement bancaire', 'Espèces', 'Chèque', 'Carte bancaire'];
const NATIONALITIES = ['CIV', 'TUN', 'ALG', 'MAR', 'LIB', 'EGY', 'FRA', 'BEL', 'Autre'];

const DISCIPLINE_COLORS: Record<string, string> = {
  Kyorugi: 'bg-orange-50 border-orange-200 text-orange-700',
  Poomsae: 'bg-blue-50 border-blue-200 text-blue-700',
  Casse: 'bg-purple-50 border-purple-200 text-purple-700',
};

const DISCIPLINE_ICONS: Record<string, React.ReactNode> = {
  Kyorugi: <Swords className="w-4 h-4" />,
  Poomsae: <Star className="w-4 h-4" />,
  Casse: <Layers className="w-4 h-4" />,
};

const entryStatusConfig: Record<EntryStatus, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  pending:              { label: 'En attente',          color: 'text-amber-700',  bg: 'bg-amber-50',  icon: Clock },
  confirmed:            { label: 'Confirmée',           color: 'text-blue-700',   bg: 'bg-blue-50',   icon: CheckCircle2 },
  approved:             { label: 'Approuvée',           color: 'text-green-700',  bg: 'bg-green-50',  icon: CheckCircle2 },
  rejected:             { label: 'Rejetée',             color: 'text-red-700',    bg: 'bg-red-50',    icon: XCircle },
  cancelled:            { label: 'Annulée',             color: 'text-gray-600',   bg: 'bg-gray-50',   icon: XCircle },
};

const paymentStatusConfig: Record<PaymentStatus, { label: string; color: string; bg: string }> = {
  unpaid:               { label: 'Non payé',            color: 'text-red-700',    bg: 'bg-red-50' },
  pending_verification: { label: 'Vérification en cours', color: 'text-amber-700', bg: 'bg-amber-50' },
  paid:                 { label: 'Payé',                color: 'text-green-700',  bg: 'bg-green-50' },
  refunded:             { label: 'Remboursé',           color: 'text-blue-700',   bg: 'bg-blue-50' },
  waived:               { label: 'Exonéré',             color: 'text-purple-700', bg: 'bg-purple-50' },
};

const defaultForm: EntryForm = {
  entry_type: 'athlete',
  athlete_full_name: '',
  athlete_license_no: '',
  athlete_birth_date: '',
  athlete_gender: 'M',
  athlete_belt_grade: 'Blanche',
  athlete_weight: '',
  athlete_nationality: 'CIV',
  club_name: '',
  club_contact_name: '',
  club_contact_email: '',
  club_contact_phone: '',
  category_id: '',
  category_name: '',
  medical_cert_valid: false,
  licence_valid: false,
  notes: '',
  submitter_email: '',
  payment_method: 'Virement bancaire',
  payment_ref: '',
};

// ─── Step Indicator ───────────────────────────────────────────────────────────

function StepIndicator({ current }: { current: Step }) {
  return (
    <div className="flex items-center justify-between mb-8">
      {STEPS.map((label, i) => (
        <React.Fragment key={i}>
          <div className="flex flex-col items-center gap-1">
            <div className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-700 transition-all duration-300 ${
              i < current ? 'bg-orange-500 text-white' :
              i === current ? 'bg-orange-100 text-orange-600 ring-2 ring-orange-300': 'bg-slate-100 text-slate-400'
            }`}>
              {i < current ? <CheckCircle2 size={18} /> : i + 1}
            </div>
            <span className={`text-xs font-500 hidden sm:block ${i === current ? 'text-orange-600' : 'text-slate-400'}`}>{label}</span>
          </div>
          {i < STEPS.length - 1 && (
            <div className={`flex-1 h-1 mx-2 rounded-full mb-4 transition-all duration-300 ${i < current ? 'bg-orange-500' : 'bg-slate-200'}`} />
          )}
        </React.Fragment>
      ))}
    </div>
  );
}

// ─── Competition Card ─────────────────────────────────────────────────────────

function CompetitionCard({ comp, selected, onSelect }: { comp: Competition; selected: boolean; onSelect: () => void }) {
  const discipline = comp.comp_type || 'Kyorugi';
  const colorClass = DISCIPLINE_COLORS[discipline] || 'bg-slate-50 border-slate-200 text-slate-700';
  const icon = DISCIPLINE_ICONS[discipline] || <Trophy className="w-4 h-4" />;
  const isDeadlinePassed = comp.registration_deadline ? new Date(comp.registration_deadline) < new Date() : false;

  return (
    <button
      onClick={onSelect}
      disabled={isDeadlinePassed}
      className={`w-full text-left p-4 rounded-xl border-2 transition-all duration-200 ${
        selected ? 'border-orange-400 bg-orange-50 shadow-md' :
        isDeadlinePassed ? 'border-slate-200 bg-slate-50 opacity-50 cursor-not-allowed': 'border-slate-200 bg-white hover:border-orange-200 hover:shadow-sm'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-2 flex-wrap">
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 border ${colorClass}`}>
              {icon} {discipline}
            </span>
            {isDeadlinePassed && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 bg-red-50 border border-red-200 text-red-600">
                Inscriptions fermées
              </span>
            )}
          </div>
          <h3 className="font-700 text-slate-800 text-sm leading-snug mb-2">{comp.name}</h3>
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <Calendar size={12} />
              <span>{new Date(comp.date_start).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</span>
            </div>
            {comp.location && (
              <div className="flex items-center gap-1.5 text-xs text-slate-500">
                <MapPin size={12} />
                <span>{comp.location}</span>
              </div>
            )}
            {comp.registration_deadline && (
              <div className="flex items-center gap-1.5 text-xs text-slate-500">
                <Clock size={12} />
                <span>Clôture: {new Date(comp.registration_deadline).toLocaleDateString('fr-FR')}</span>
              </div>
            )}
          </div>
        </div>
        <div className={`w-5 h-5 rounded-full border-2 flex-shrink-0 mt-1 transition-all ${selected ? 'border-orange-500 bg-orange-500' : 'border-slate-300'}`}>
          {selected && <CheckCircle2 size={16} className="text-white" />}
        </div>
      </div>
    </button>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function CompetitionEntryPage() {
  const supabase = createClient();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const { toasts, removeToast, success: toastSuccess, error: toastError } = useToast();

  const [step, setStep] = useState<Step>(0);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [categories, setCategories] = useState<CompetitionCategory[]>([]);
  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);
  const [form, setForm] = useState<EntryForm>(defaultForm);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState<ConfirmationData | null>(null);

  // Lookup state
  const [lookupEmail, setLookupEmail] = useState('');
  const [lookupCode, setLookupCode] = useState('');
  const [lookupResult, setLookupResult] = useState<ConfirmationData | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [showLookup, setShowLookup] = useState(false);

  // ─── Fetch competitions ──────────────────────────────────────────────────────

  const fetchCompetitions = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('competitions')
      .select('id, name, comp_type, date_start, date_end, location, registration_deadline, max_participants:capacity')
      .order('date_start', { ascending: true });
    if (data) setCompetitions(data as Competition[]);
    setLoading(false);
  }, []);

  const fetchCategories = useCallback(async (compId: string) => {
    const { data } = await supabase
      .from('competition_categories')
      .select('id, name, comp_type, gender, age_group, weight_label, max_participants')
      .eq('competition_id', compId)
      .order('name');
    if (data) setCategories(data as CompetitionCategory[]);
  }, []);

  useEffect(() => { fetchCompetitions(); }, [fetchCompetitions]);

  useEffect(() => {
    if (selectedComp) fetchCategories(selectedComp.id);
    else setCategories([]);
  }, [selectedComp, fetchCategories]);

  // ─── Validation ──────────────────────────────────────────────────────────────

  const validateStep = (s: Step): boolean => {
    const errors: Record<string, string> = {};
    if (s === 0) {
      if (!selectedComp) errors.competition = 'Veuillez sélectionner une compétition.';
    }
    if (s === 1) {
      if (!form.athlete_full_name.trim()) errors.athlete_full_name = 'Nom complet requis.';
      if (!form.submitter_email.trim() || !/\S+@\S+\.\S+/.test(form.submitter_email)) errors.submitter_email = 'Email valide requis.';
      if (!form.category_id) errors.category_id = 'Veuillez sélectionner une catégorie.';
      if (form.entry_type === 'club' && !form.club_name.trim()) errors.club_name = 'Nom du club requis.';
    }
    if (s === 2) {
      if (!form.payment_method) errors.payment_method = 'Méthode de paiement requise.';
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleNext = () => {
    if (!validateStep(step)) return;
    setStep((prev) => (prev + 1) as Step);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBack = () => {
    setStep((prev) => (prev - 1) as Step);
    setFieldErrors({});
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // ─── Submit ───────────────────────────────────────────────────────────────────

  const handleSubmit = async () => {
    if (!validateStep(2) || !selectedComp) return;
    setSubmitting(true);

    const selectedCategory = categories.find((c) => c.id === form.category_id);
    const entryFee = selectedCategory?.entry_fee ?? 0;

    const { data: entry, error } = await supabase
      .from('competition_public_entries')
      .insert({
        competition_id: selectedComp.id,
        entry_type: form.entry_type,
        athlete_full_name: form.athlete_full_name,
        athlete_license_no: form.athlete_license_no || null,
        athlete_birth_date: form.athlete_birth_date || null,
        athlete_gender: form.athlete_gender,
        athlete_belt_grade: form.athlete_belt_grade,
        athlete_weight: form.athlete_weight ? parseFloat(form.athlete_weight) : null,
        athlete_nationality: form.athlete_nationality,
        club_name: form.club_name || null,
        club_contact_name: form.club_contact_name || null,
        club_contact_email: form.club_contact_email || null,
        club_contact_phone: form.club_contact_phone || null,
        category_id: form.category_id || null,
        category_name: form.category_name || null,
        medical_cert_valid: form.medical_cert_valid,
        licence_valid: form.licence_valid,
        // entry_status/payment_status are database-owned defaults. The anon
        // role intentionally has no INSERT privilege on these workflow fields.
        entry_fee: entryFee,
        notes: form.notes || null,
        submitter_email: form.submitter_email,
      })
      .select('id, confirmation_code, entry_status, payment_status, athlete_full_name, category_name, entry_fee, submitter_email')
      .single();

    if (error || !entry) {
      toastError('Erreur lors de la soumission. Veuillez réessayer.');
      setSubmitting(false);
      return;
    }

    // Record payment intent
    if (form.payment_ref || form.payment_method) {
      await supabase.from('competition_entry_payments').insert({
        entry_id: entry.id,
        amount: entryFee,
        payment_method: form.payment_method,
        payment_ref: form.payment_ref || null,
      });
    }

    setConfirmation({
      confirmation_code: entry.confirmation_code,
      entry_status: entry.entry_status,
      payment_status: entry.payment_status,
      athlete_full_name: entry.athlete_full_name,
      competition_name: selectedComp.name,
      category_name: entry.category_name || '',
      entry_fee: entry.entry_fee,
      submitter_email: entry.submitter_email,
    });

    setStep(3);
    setSubmitting(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // ─── Lookup ───────────────────────────────────────────────────────────────────

  const handleLookup = async () => {
    if (!lookupEmail.trim() && !lookupCode.trim()) return;
    setLookupLoading(true);
    let query = supabase
      .from('competition_public_entries')
      .select('confirmation_code, entry_status, payment_status, athlete_full_name, category_name, entry_fee, submitter_email, competition_id')
      .limit(1);
    if (lookupCode.trim()) query = query.eq('confirmation_code', lookupCode.trim().toUpperCase());
    else query = query.eq('submitter_email', lookupEmail.trim()).order('created_at', { ascending: false });

    const { data } = await query.single();
    if (data) {
      const comp = competitions.find((c) => c.id === data.competition_id);
      setLookupResult({
        confirmation_code: data.confirmation_code,
        entry_status: data.entry_status,
        payment_status: data.payment_status,
        athlete_full_name: data.athlete_full_name,
        competition_name: comp?.name || 'Compétition',
        category_name: data.category_name || '',
        entry_fee: data.entry_fee,
        submitter_email: data.submitter_email,
      });
    } else {
      toastError('Aucune inscription trouvée avec ces informations.');
      setLookupResult(null);
    }
    setLookupLoading(false);
  };

  // ─── Helpers ──────────────────────────────────────────────────────────────────

  const setField = (key: keyof EntryForm, value: string | boolean) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (fieldErrors[key]) setFieldErrors((prev) => { const e = { ...prev }; delete e[key]; return e; });
  };

  const selectedCategory = categories.find((c) => c.id === form.category_id);
  const entryFee = selectedCategory?.entry_fee ?? 0;

  // ─── Render ───────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-2xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="mb-6">
          <div className="flex items-center gap-3 mb-1">
            <div className="w-10 h-10 rounded-xl gradient-orange flex items-center justify-center shadow-sm">
              <Trophy className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-800 text-slate-800">Inscription à une Compétition</h1>
              <p className="text-xs text-slate-500">Portail public — Athlètes & Clubs</p>
            </div>
          </div>
        </div>

        {/* Lookup toggle */}
        {step !== 3 && (
          <div className="mb-5">
            <button
              onClick={() => setShowLookup((v) => !v)}
              className="flex items-center gap-2 text-sm text-orange-600 hover:text-orange-700 font-600 transition-colors"
            >
              <Search size={14} />
              {showLookup ? 'Masquer la recherche' : 'Vérifier une inscription existante'}
            </button>
            {showLookup && (
              <div className="mt-3 p-4 bg-white rounded-xl border border-slate-200 shadow-sm">
                <p className="text-xs text-slate-500 mb-3">Entrez votre code de confirmation ou votre email pour retrouver votre inscription.</p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    placeholder="Code TKD-XXXXXXXX"
                    value={lookupCode}
                    onChange={(e) => setLookupCode(e.target.value)}
                    className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-300"
                  />
                  <span className="text-xs text-slate-400 self-center hidden sm:block">ou</span>
                  <input
                    type="email"
                    placeholder="Email"
                    value={lookupEmail}
                    onChange={(e) => setLookupEmail(e.target.value)}
                    className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-300"
                  />
                  <button
                    onClick={handleLookup}
                    disabled={lookupLoading}
                    className="px-4 py-2 bg-orange-500 text-white text-sm font-600 rounded-lg hover:bg-orange-600 disabled:opacity-50 flex items-center gap-1.5"
                  >
                    {lookupLoading ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
                    Rechercher
                  </button>
                </div>
                {lookupResult && (
                  <div className="mt-3 p-3 bg-slate-50 rounded-lg border border-slate-200">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div>
                        <p className="font-700 text-slate-800 text-sm">{lookupResult.athlete_full_name}</p>
                        <p className="text-xs text-slate-500">{lookupResult.competition_name} — {lookupResult.category_name}</p>
                        <p className="text-xs text-slate-400 font-mono mt-0.5">{lookupResult.confirmation_code}</p>
                      </div>
                      <div className="flex flex-col gap-1 items-end">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 ${entryStatusConfig[lookupResult.entry_status].bg} ${entryStatusConfig[lookupResult.entry_status].color}`}>
                          {React.createElement(entryStatusConfig[lookupResult.entry_status].icon, { size: 11 })}
                          {entryStatusConfig[lookupResult.entry_status].label}
                        </span>
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 ${paymentStatusConfig[lookupResult.payment_status].bg} ${paymentStatusConfig[lookupResult.payment_status].color}`}>
                          {paymentStatusConfig[lookupResult.payment_status].label}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Card */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
          {step < 3 && <StepIndicator current={step} />}

          {/* ── Step 0: Select Competition ── */}
          {step === 0 && (
            <div>
              <h2 className="text-base font-700 text-slate-800 mb-1">Choisir une compétition</h2>
              <p className="text-xs text-slate-500 mb-4">Sélectionnez la compétition à laquelle vous souhaitez vous inscrire.</p>
              {loading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="w-6 h-6 animate-spin text-orange-400" />
                </div>
              ) : competitions.length === 0 ? (
                <div className="text-center py-10 text-slate-400">
                  <Trophy className="w-10 h-10 mx-auto mb-2 opacity-30" />
                  <p className="text-sm">Aucune compétition disponible pour le moment.</p>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {competitions.map((comp) => (
                    <CompetitionCard
                      key={comp.id}
                      comp={comp}
                      selected={selectedComp?.id === comp.id}
                      onSelect={() => { setSelectedComp(comp); setField('category_id', ''); setField('category_name', ''); }}
                    />
                  ))}
                </div>
              )}
              {fieldErrors.competition && (
                <p className="mt-2 text-xs text-red-600 flex items-center gap-1"><AlertCircle size={12} />{fieldErrors.competition}</p>
              )}
            </div>
          )}

          {/* ── Step 1: Athlete / Club Info ── */}
          {step === 1 && (
            <div>
              <h2 className="text-base font-700 text-slate-800 mb-1">Informations du participant</h2>
              <p className="text-xs text-slate-500 mb-4">Renseignez les informations de l'athlète ou du club.</p>

              {/* Entry type toggle */}
              <div className="flex gap-2 mb-5">
                {(['athlete', 'club'] as EntryType[]).map((t) => (
                  <button
                    key={t}
                    onClick={() => setField('entry_type', t)}
                    className={`flex-1 py-2 rounded-lg text-sm font-600 border-2 transition-all ${
                      form.entry_type === t ? 'border-orange-400 bg-orange-50 text-orange-700' : 'border-slate-200 text-slate-500 hover:border-orange-200'
                    }`}
                  >
                    {t === 'athlete' ? '🥋 Athlète individuel' : '🏛️ Club / Équipe'}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Athlete full name */}
                <div className="sm:col-span-2">
                  <label className="block text-xs font-600 text-slate-600 mb-1">Nom complet *</label>
                  <input
                    type="text"
                    value={form.athlete_full_name}
                    onChange={(e) => setField('athlete_full_name', e.target.value)}
                    placeholder="Prénom Nom"
                    className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-300 ${fieldErrors.athlete_full_name ? 'border-red-400' : 'border-slate-200'}`}
                  />
                  {fieldErrors.athlete_full_name && <p className="mt-1 text-xs text-red-600">{fieldErrors.athlete_full_name}</p>}
                </div>

                {/* Email */}
                <div className="sm:col-span-2">
                  <label className="block text-xs font-600 text-slate-600 mb-1">Email de contact *</label>
                  <input
                    type="email"
                    value={form.submitter_email}
                    onChange={(e) => setField('submitter_email', e.target.value)}
                    placeholder="email@exemple.com"
                    className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-300 ${fieldErrors.submitter_email ? 'border-red-400' : 'border-slate-200'}`}
                  />
                  {fieldErrors.submitter_email && <p className="mt-1 text-xs text-red-600">{fieldErrors.submitter_email}</p>}
                </div>

                {/* License */}
                <div>
                  <label className="block text-xs font-600 text-slate-600 mb-1">N° Licence</label>
                  <input
                    type="text"
                    value={form.athlete_license_no}
                    onChange={(e) => setField('athlete_license_no', e.target.value)}
                    placeholder="LIC-XXXX-XXX"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-300"
                  />
                </div>

                {/* Birth date */}
                <div>
                  <label className="block text-xs font-600 text-slate-600 mb-1">Date de naissance</label>
                  <input
                    type="date"
                    value={form.athlete_birth_date}
                    onChange={(e) => setField('athlete_birth_date', e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-300"
                  />
                </div>

                {/* Gender */}
                <div>
                  <label className="block text-xs font-600 text-slate-600 mb-1">Genre</label>
                  <select
                    value={form.athlete_gender}
                    onChange={(e) => setField('athlete_gender', e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-300"
                  >
                    <option value="M">Masculin</option>
                    <option value="F">Féminin</option>
                  </select>
                </div>

                {/* Belt grade */}
                <div>
                  <label className="block text-xs font-600 text-slate-600 mb-1">Grade / Ceinture</label>
                  <select
                    value={form.athlete_belt_grade}
                    onChange={(e) => setField('athlete_belt_grade', e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-300"
                  >
                    {BELT_OPTIONS.map((b) => <option key={b} value={b}>{b}</option>)}
                  </select>
                </div>

                {/* Weight */}
                <div>
                  <label className="block text-xs font-600 text-slate-600 mb-1">Poids (kg)</label>
                  <input
                    type="number"
                    value={form.athlete_weight}
                    onChange={(e) => setField('athlete_weight', e.target.value)}
                    placeholder="68.5"
                    min="20" max="200" step="0.5"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-300"
                  />
                </div>

                {/* Nationality */}
                <div>
                  <label className="block text-xs font-600 text-slate-600 mb-1">Nationalité</label>
                  <select
                    value={form.athlete_nationality}
                    onChange={(e) => setField('athlete_nationality', e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-300"
                  >
                    {NATIONALITIES.map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </div>

                {/* Club name */}
                <div className={form.entry_type === 'club' ? '' : 'sm:col-span-2'}>
                  <label className="block text-xs font-600 text-slate-600 mb-1">Club {form.entry_type === 'club' ? '*' : ''}</label>
                  <input
                    type="text"
                    value={form.club_name}
                    onChange={(e) => setField('club_name', e.target.value)}
                    placeholder="Nom du club"
                    className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-300 ${fieldErrors.club_name ? 'border-red-400' : 'border-slate-200'}`}
                  />
                  {fieldErrors.club_name && <p className="mt-1 text-xs text-red-600">{fieldErrors.club_name}</p>}
                </div>

                {form.entry_type === 'club' && (
                  <>
                    <div>
                      <label className="block text-xs font-600 text-slate-600 mb-1">Responsable club</label>
                      <input
                        type="text"
                        value={form.club_contact_name}
                        onChange={(e) => setField('club_contact_name', e.target.value)}
                        placeholder="Nom du responsable"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-300"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-slate-600 mb-1">Téléphone club</label>
                      <input
                        type="tel"
                        value={form.club_contact_phone}
                        onChange={(e) => setField('club_contact_phone', e.target.value)}
                        placeholder="+225 XX XX XX XX XX"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-300"
                      />
                    </div>
                  </>
                )}

                {/* Category */}
                <div className="sm:col-span-2">
                  <label className="block text-xs font-600 text-slate-600 mb-1">Catégorie *</label>
                  {categories.length === 0 ? (
                    <p className="text-xs text-slate-400 italic">Aucune catégorie disponible pour cette compétition.</p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {categories.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => { setField('category_id', cat.id); setField('category_name', cat.name); }}
                          className={`text-left p-3 rounded-lg border-2 transition-all text-xs ${
                            form.category_id === cat.id ? 'border-orange-400 bg-orange-50' : 'border-slate-200 hover:border-orange-200'
                          }`}
                        >
                          <div className="font-700 text-slate-800">{cat.name}</div>
                          <div className="text-slate-500 mt-0.5 flex items-center gap-2 flex-wrap">
                            <span>{cat.gender === 'M' ? '♂ Masculin' : cat.gender === 'F' ? '♀ Féminin' : '⚥ Mixte'}</span>
                            {cat.age_group && <span>· {cat.age_group}</span>}
                            {cat.weight_label && <span className="flex items-center gap-0.5"><Scale size={10} />{cat.weight_label}</span>}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                  {fieldErrors.category_id && <p className="mt-1 text-xs text-red-600 flex items-center gap-1"><AlertCircle size={12} />{fieldErrors.category_id}</p>}
                </div>

                {/* Compliance checkboxes */}
                <div className="sm:col-span-2 flex flex-col gap-2">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.medical_cert_valid}
                      onChange={(e) => setField('medical_cert_valid', e.target.checked)}
                      className="w-4 h-4 accent-orange-500"
                    />
                    <span className="text-xs text-slate-600">Certificat médical valide</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.licence_valid}
                      onChange={(e) => setField('licence_valid', e.target.checked)}
                      className="w-4 h-4 accent-orange-500"
                    />
                    <span className="text-xs text-slate-600">Licence sportive valide</span>
                  </label>
                </div>

                {/* Notes */}
                <div className="sm:col-span-2">
                  <label className="block text-xs font-600 text-slate-600 mb-1">Notes / Remarques</label>
                  <textarea
                    value={form.notes}
                    onChange={(e) => setField('notes', e.target.value)}
                    rows={2}
                    placeholder="Informations complémentaires..."
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-300 resize-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* ── Step 2: Payment ── */}
          {step === 2 && (
            <div>
              <h2 className="text-base font-700 text-slate-800 mb-1">Frais d'inscription</h2>
              <p className="text-xs text-slate-500 mb-4">Sélectionnez votre méthode de paiement et renseignez les informations requises.</p>

              {/* Fee summary */}
              <div className="p-4 bg-orange-50 border border-orange-200 rounded-xl mb-5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs text-orange-600 font-600">Montant à régler</p>
                    <p className="text-2xl font-800 text-orange-700">{entryFee > 0 ? `${entryFee} FCFA` : 'Gratuit'}</p>
                  </div>
                  <div className="text-right text-xs text-orange-600">
                    <p className="font-600">{selectedComp?.name}</p>
                    <p>{form.category_name}</p>
                  </div>
                </div>
              </div>

              {/* Payment method */}
              <div className="mb-4">
                <label className="block text-xs font-600 text-slate-600 mb-2">Méthode de paiement *</label>
                <div className="grid grid-cols-2 gap-2">
                  {PAYMENT_METHODS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setField('payment_method', m)}
                      className={`py-2.5 px-3 rounded-lg border-2 text-xs font-600 transition-all ${
                        form.payment_method === m ? 'border-orange-400 bg-orange-50 text-orange-700' : 'border-slate-200 text-slate-600 hover:border-orange-200'
                      }`}
                    >
                      {m === 'Virement bancaire' && '🏦 '}
                      {m === 'Espèces' && '💵 '}
                      {m === 'Chèque' && '📄 '}
                      {m === 'Carte bancaire' && '💳 '}
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              {/* Payment reference */}
              <div className="mb-4">
                <label className="block text-xs font-600 text-slate-600 mb-1">Référence de paiement</label>
                <input
                  type="text"
                  value={form.payment_ref}
                  onChange={(e) => setField('payment_ref', e.target.value)}
                  placeholder="N° virement, chèque ou reçu..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-300"
                />
              </div>

              {/* Payment instructions */}
              <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-700">
                <p className="font-600 mb-1 flex items-center gap-1"><Shield size={12} /> Instructions de paiement</p>
                {form.payment_method === 'Virement bancaire' && (
                  <p>Effectuez le virement sur le compte fédéral et indiquez votre nom + code de confirmation en référence. Le paiement sera vérifié sous 48h.</p>
                )}
                {form.payment_method === 'Espèces' && (
                  <p>Le paiement en espèces s'effectue sur place le jour de la compétition ou au siège de la fédération. Votre inscription sera confirmée après réception.</p>
                )}
                {form.payment_method === 'Chèque' && (
                  <p>Envoyez le chèque à l&apos;ordre de la {COUNTRY_PROFILE.federation.name} avec votre nom et code de confirmation au dos.</p>
                )}
                {form.payment_method === 'Carte bancaire' && (
                  <p>Le paiement par carte sera traité en ligne. Vous recevrez un lien de paiement sécurisé par email après soumission.</p>
                )}
              </div>
            </div>
          )}

          {/* ── Step 3: Confirmation ── */}
          {step === 3 && confirmation && (
            <div className="text-center">
              <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-4">
                <CheckCircle2 className="w-8 h-8 text-green-600" />
              </div>
              <h2 className="text-lg font-800 text-slate-800 mb-1">Inscription soumise !</h2>
              <p className="text-sm text-slate-500 mb-5">Votre demande a été enregistrée. Un email de confirmation sera envoyé à <span className="font-600 text-slate-700">{confirmation.submitter_email}</span>.</p>

              {/* Confirmation card */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-left mb-5">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-600 text-slate-500 uppercase tracking-wide">Code de confirmation</span>
                  <span className="font-mono font-800 text-orange-600 text-base">{confirmation.confirmation_code}</span>
                </div>
                <div className="flex flex-col gap-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Athlète</span>
                    <span className="font-600 text-slate-800">{confirmation.athlete_full_name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Compétition</span>
                    <span className="font-600 text-slate-800 text-right max-w-[60%]">{confirmation.competition_name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Catégorie</span>
                    <span className="font-600 text-slate-800">{confirmation.category_name || '—'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Frais</span>
                    <span className="font-600 text-slate-800">{confirmation.entry_fee > 0 ? formatCurrencyXOF(confirmation.entry_fee) : 'Gratuit'}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-slate-500">Statut inscription</span>
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 ${entryStatusConfig[confirmation.entry_status].bg} ${entryStatusConfig[confirmation.entry_status].color}`}>
                      {React.createElement(entryStatusConfig[confirmation.entry_status].icon, { size: 11 })}
                      {entryStatusConfig[confirmation.entry_status].label}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-slate-500">Statut paiement</span>
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 ${paymentStatusConfig[confirmation.payment_status].bg} ${paymentStatusConfig[confirmation.payment_status].color}`}>
                      {paymentStatusConfig[confirmation.payment_status].label}
                    </span>
                  </div>
                </div>
              </div>

              {/* Staff approval notice */}
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-700 text-left mb-5">
                <p className="font-600 flex items-center gap-1 mb-1"><Clock size={12} /> En attente d'approbation</p>
                <p>Votre inscription sera examinée par le staff de la fédération. Vous serez sifié(e) par email dès validation ou en cas de demande de complément de dossier.</p>
              </div>

              <button
                onClick={() => { setStep(0); setForm(defaultForm); setSelectedComp(null); setConfirmation(null); setFieldErrors({}); }}
                className="w-full py-2.5 bg-orange-500 text-white text-sm font-600 rounded-lg hover:bg-orange-600 transition-colors"
              >
                Nouvelle inscription
              </button>
            </div>
          )}

          {/* ── Navigation buttons ── */}
          {step < 3 && (
            <div className="flex items-center justify-between mt-6 pt-5 border-t border-slate-100">
              <button
                onClick={handleBack}
                disabled={step === 0}
                className="flex items-center gap-1.5 px-4 py-2 text-sm font-600 text-slate-600 hover:text-slate-800 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronLeft size={16} /> Retour
              </button>
              {step < 2 ? (
                <button
                  onClick={handleNext}
                  className="flex items-center gap-1.5 px-5 py-2 bg-orange-500 text-white text-sm font-600 rounded-lg hover:bg-orange-600 transition-colors shadow-sm"
                >
                  Suivant <ChevronRight size={16} />
                </button>
              ) : (
                <button
                  onClick={handleSubmit}
                  disabled={submitting}
                  className="flex items-center gap-1.5 px-5 py-2 bg-green-600 text-white text-sm font-600 rounded-lg hover:bg-green-700 disabled:opacity-50 transition-colors shadow-sm"
                >
                  {submitting ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                  {submitting ? 'Envoi...' : 'Soumettre l\'inscription'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
