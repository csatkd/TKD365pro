'use client';
import { formatCurrencyXOF } from '@/lib/countryProfile';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { alertCompetitionRegistrationConfirmation } from '@/lib/emailAlerts';
import { safePublicHttpsUrl } from '@/components/EventSponsorsPanel';
import { Trophy, Calendar, MapPin, Users, Clock, CheckCircle2, AlertCircle, Swords, Star, Layers, ChevronDown, ChevronUp, X, Search, UserPlus, Shield, ArrowRight, Filter, Tag, Loader2, Info, Phone, Mail, User, Building2, ChevronRight } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type CompType = 'Kyorugi' | 'Poomsae' | 'Casse' | 'Mixte';
type CompStatus = 'à venir' | 'en cours' | 'terminée';
type RegStatus = 'ouvertes' | 'fermées' | 'bientôt';

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  status: string;
  date_start: string;
  date_end?: string;
  location?: string;
  city?: string;
  level?: string;
  capacity: number;
  participants_count: number;
  registration_deadline?: string;
  description?: string;
  organizer?: string;
  entry_fee?: number;
}

interface Category {
  id: string;
  competition_id: string;
  name: string;
  gender?: string;
  age_group?: string;
  weight_class?: string;
  min_age?: number;
  max_age?: number;
  min_weight?: number;
  max_weight?: number;
  max_participants?: number;
  current_participants?: number;
}

interface PublicSponsor {
  sponsor_id: string;
  event_id: string;
  display_name: string;
  recognition_level: string;
  logo_url: string | null;
}

interface CompetitionQueryRow {
  id: string;
  name: string | null;
  comp_type: string | null;
  status: string | null;
  date_start: string | null;
  date_end: string | null;
  location: string | null;
  city: string | null;
  level: string | null;
  capacity: number | null;
  participants_count: number | null;
  registration_deadline: string | null;
  description: string | null;
  organizer: string | null;
  entry_fee: number | null;
}

interface CategoryQueryRow {
  id: string;
  competition_id: string;
  name: string;
  gender: string | null;
  age_group: string | null;
  weight_class: string | null;
  min_weight: number | null;
  max_weight: number | null;
  max_participants: number | null;
  current_participants: number | null;
}

interface RegistrationForm {
  athlete_full_name: string;
  athlete_license_no: string;
  athlete_birth_date: string;
  athlete_gender: string;
  athlete_belt_grade: string;
  athlete_weight: string;
  athlete_nationality: string;
  club_name: string;
  club_contact_email: string;
  club_contact_phone: string;
  category_id: string;
  category_name: string;
  medical_cert_valid: boolean;
  licence_valid: boolean;
  submitter_email: string;
  notes: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const BELT_GRADES = [
  'Ceinture Blanche', 'Ceinture Jaune', 'Ceinture Orange', 'Ceinture Verte',
  'Ceinture Bleue', 'Ceinture Rouge', 'Ceinture Noire 1er Dan',
  'Ceinture Noire 2ème Dan', 'Ceinture Noire 3ème Dan', 'Ceinture Noire 4ème Dan+',
];

const EMPTY_FORM: RegistrationForm = {
  athlete_full_name: '',
  athlete_license_no: '',
  athlete_birth_date: '',
  athlete_gender: 'M',
  athlete_belt_grade: '',
  athlete_weight: '',
  athlete_nationality: 'CIV',
  club_name: '',
  club_contact_email: '',
  club_contact_phone: '',
  category_id: '',
  category_name: '',
  medical_cert_valid: false,
  licence_valid: false,
  submitter_email: '',
  notes: '',
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDate(d?: string) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
}

function daysUntil(date?: string) {
  if (!date) return null;
  const diff = new Date(date).getTime() - Date.now();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

function isDeadlinePassed(deadline?: string) {
  if (!deadline) return false;
  return new Date(deadline) < new Date();
}

function getRegStatus(comp: Competition): RegStatus {
  if (!comp.registration_deadline) return 'fermées';
  const days = daysUntil(comp.registration_deadline);
  if (days === null || days < 0) return 'fermées';
  if (days <= 7) return 'bientôt';
  return 'ouvertes';
}

function getCompStatus(comp: Competition): CompStatus {
  const now = new Date();
  const start = new Date(comp.date_start);
  const end = comp.date_end ? new Date(comp.date_end) : start;
  if (now < start) return 'à venir';
  if (now > end) return 'terminée';
  return 'en cours';
}

// ─── Config ───────────────────────────────────────────────────────────────────

const typeConfig: Record<string, { icon: React.ElementType; color: string; bg: string; border: string; accent: string; label: string }> = {
  Kyorugi: { icon: Swords,  color: 'text-orange-700', bg: 'bg-orange-50',  border: 'border-orange-200', accent: 'bg-orange-500', label: 'Kyorugi' },
  Poomsae: { icon: Star,    color: 'text-purple-700', bg: 'bg-purple-50',  border: 'border-purple-200', accent: 'bg-purple-500', label: 'Poomsae' },
  Casse:   { icon: Layers,  color: 'text-secondary-700', bg: 'bg-secondary-50', border: 'border-secondary-200', accent: 'bg-secondary-600', label: 'Casse' },
  Mixte:   { icon: Trophy,  color: 'text-blue-700',   bg: 'bg-blue-50',    border: 'border-blue-200',   accent: 'bg-blue-500',   label: 'Mixte' },
};

const statusConfig: Record<CompStatus, { color: string; bg: string; dot: string; label: string }> = {
  'à venir':  { color: 'text-blue-700',   bg: 'bg-blue-50 border border-blue-200',    dot: 'bg-blue-500',   label: 'À venir' },
  'en cours': { color: 'text-orange-700', bg: 'bg-orange-50 border border-orange-200', dot: 'bg-orange-500', label: 'En cours' },
  'terminée': { color: 'text-slate-600',  bg: 'bg-slate-100 border border-slate-200',  dot: 'bg-slate-400',  label: 'Terminée' },
};

const regStatusConfig: Record<RegStatus, { color: string; bg: string; label: string }> = {
  ouvertes: { color: 'text-secondary-700', bg: 'bg-secondary-100', label: 'Inscriptions ouvertes' },
  bientôt:  { color: 'text-amber-700',     bg: 'bg-amber-100',     label: 'Fermeture imminente' },
  fermées:  { color: 'text-slate-600',     bg: 'bg-slate-100',     label: 'Inscriptions fermées' },
};

// ─── Toast ────────────────────────────────────────────────────────────────────

function Toast({ message, type, onClose }: { message: string; type: 'success' | 'error'; onClose: () => void }) {
  useEffect(() => {
    const t = setTimeout(onClose, 5000);
    return () => clearTimeout(t);
  }, [onClose]);
  return (
    <div className={`fixed bottom-6 right-6 z-50 flex items-center gap-3 px-5 py-3.5 rounded-xl shadow-xl animate-fade-in ${type === 'success' ? 'bg-secondary-600' : 'bg-red-600'} text-white max-w-sm`}>
      {type === 'success' ? <CheckCircle2 size={18} className="shrink-0" /> : <AlertCircle size={18} className="shrink-0" />}
      <span className="text-sm font-medium">{message}</span>
      <button onClick={onClose} className="ml-2 opacity-70 hover:opacity-100 shrink-0"><X size={14} /></button>
    </div>
  );
}

// ─── Registration Modal ───────────────────────────────────────────────────────

function RegistrationModal({
  competition,
  categories,
  onClose,
  onSuccess,
}: {
  competition: Competition;
  categories: Category[];
  onClose: () => void;
  onSuccess: (code: string) => void;
}) {
  const [form, setForm] = useState<RegistrationForm>({ ...EMPTY_FORM });
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (field: keyof RegistrationForm, value: string | boolean) =>
    setForm(f => ({ ...f, [field]: value }));

  const handleCategorySelect = (cat: Category) => {
    set('category_id', cat.id);
    set('category_name', cat.name);
  };

  const validateStep1 = () => {
    if (!form.athlete_full_name.trim()) return 'Le nom complet est requis.';
    if (!form.submitter_email.trim() || !form.submitter_email.includes('@')) return 'Un email valide est requis.';
    if (!form.athlete_birth_date) return 'La date de naissance est requise.';
    return null;
  };

  const validateStep2 = () => {
    if (!form.category_id) return 'Veuillez sélectionner une catégorie.';
    return null;
  };

  const handleNext = () => {
    if (step === 1) {
      const err = validateStep1();
      if (err) { setError(err); return; }
      setError(null);
      setStep(2);
    } else if (step === 2) {
      const err = validateStep2();
      if (err) { setError(err); return; }
      setError(null);
      setStep(3);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const supabase = createClient();
      const { data, error: dbErr } = await supabase
        .from('competition_public_entries')
        .insert({
          competition_id: competition.id,
          entry_type: 'athlete',
          athlete_full_name: form.athlete_full_name.trim(),
          athlete_license_no: form.athlete_license_no.trim() || null,
          athlete_birth_date: form.athlete_birth_date || null,
          athlete_gender: form.athlete_gender,
          athlete_belt_grade: form.athlete_belt_grade || null,
          athlete_weight: form.athlete_weight ? parseFloat(form.athlete_weight) : null,
          athlete_nationality: form.athlete_nationality || 'CIV',
          club_name: form.club_name.trim() || null,
          club_contact_email: form.club_contact_email.trim() || null,
          club_contact_phone: form.club_contact_phone.trim() || null,
          category_id: form.category_id || null,
          category_name: form.category_name || null,
          medical_cert_valid: form.medical_cert_valid,
          licence_valid: form.licence_valid,
          entry_status: 'pending',
          payment_status: 'unpaid',
          entry_fee: competition.entry_fee || 0,
          notes: form.notes.trim() || null,
          submitter_email: form.submitter_email.trim(),
        })
        .select('confirmation_code')
        .single();
      if (dbErr) throw dbErr;

      const confirmationCode = data?.confirmation_code || 'TKD-XXXXXXXX';

      // Send automated confirmation email with TKD code, category details, and deadline reminder
      if (form.submitter_email.trim()) {
        alertCompetitionRegistrationConfirmation({
          athleteName: form.athlete_full_name.trim(),
          athleteEmail: form.submitter_email.trim(),
          competitionName: competition.name,
          competitionType: competition.comp_type || 'Kyorugi',
          competitionDate: formatDate(competition.date_start),
          competitionCity: competition.city,
          categoryName: form.category_name,
          beltGrade: form.athlete_belt_grade || undefined,
          weight: form.athlete_weight || undefined,
          clubName: form.club_name.trim() || undefined,
          confirmationCode,
          registrationDeadline: competition.registration_deadline ? formatDate(competition.registration_deadline) : undefined,
          entryFee: competition.entry_fee,
        });
      }

      onSuccess(confirmationCode);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de la soumission.';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const compType = competition.comp_type || 'Kyorugi';
  const cfg = typeConfig[compType] || typeConfig['Kyorugi'];
  const TypeIcon = cfg.icon;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className={`${cfg.bg} ${cfg.border} border-b px-6 py-5 rounded-t-2xl`}>
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <TypeIcon size={16} className={cfg.color} />
                <span className={`text-xs font-semibold uppercase tracking-wide ${cfg.color}`}>{cfg.label}</span>
              </div>
              <h2 className="text-lg font-bold text-navy-900 leading-tight">{competition.name}</h2>
              <p className="text-sm text-navy-500 mt-0.5 flex items-center gap-1.5">
                <Calendar size={13} />
                {formatDate(competition.date_start)}
                {competition.city && <><span className="mx-1">·</span><MapPin size={13} />{competition.city}</>}
              </p>
            </div>
            <button onClick={onClose} className="p-2 rounded-lg hover:bg-white/60 text-navy-400 hover:text-navy-700 transition-colors shrink-0">
              <X size={18} />
            </button>
          </div>
          {/* Steps */}
          <div className="flex items-center gap-2 mt-4">
            {[1, 2, 3].map(s => (
              <React.Fragment key={s}>
                <div className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full transition-all ${step === s ? 'bg-primary-500 text-white' : step > s ? 'bg-secondary-100 text-secondary-700' : 'bg-white/60 text-navy-400'}`}>
                  {step > s ? <CheckCircle2 size={12} /> : <span>{s}</span>}
                  <span className="hidden sm:inline">{s === 1 ? 'Identité' : s === 2 ? 'Catégorie' : 'Confirmation'}</span>
                </div>
                {s < 3 && <ChevronRight size={14} className="text-navy-300 shrink-0" />}
              </React.Fragment>
            ))}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Step 1: Identity */}
          {step === 1 && (
            <div className="space-y-4">
              <h3 className="text-sm font-semibold text-navy-700 uppercase tracking-wide">Informations personnelles</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-navy-600 mb-1.5">Nom complet <span className="text-red-500">*</span></label>
                  <div className="relative">
                    <User size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                    <input type="text" value={form.athlete_full_name} onChange={e => set('athlete_full_name', e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-400 focus:border-transparent"
                      placeholder="Prénom Nom" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-navy-600 mb-1.5">Email <span className="text-red-500">*</span></label>
                  <div className="relative">
                    <Mail size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                    <input type="email" value={form.submitter_email} onChange={e => set('submitter_email', e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-400 focus:border-transparent"
                      placeholder="email@exemple.com" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-navy-600 mb-1.5">Date de naissance <span className="text-red-500">*</span></label>
                  <input type="date" value={form.athlete_birth_date} onChange={e => set('athlete_birth_date', e.target.value)}
                    className="w-full px-3 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-400 focus:border-transparent" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-navy-600 mb-1.5">Sexe</label>
                  <select value={form.athlete_gender} onChange={e => set('athlete_gender', e.target.value)}
                    className="w-full px-3 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-400 focus:border-transparent bg-white">
                    <option value="M">Masculin</option>
                    <option value="F">Féminin</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-navy-600 mb-1.5">Grade / Ceinture</label>
                  <select value={form.athlete_belt_grade} onChange={e => set('athlete_belt_grade', e.target.value)}
                    className="w-full px-3 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-400 focus:border-transparent bg-white">
                    <option value="">— Sélectionner —</option>
                    {BELT_GRADES.map(g => <option key={g} value={g}>{g}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-navy-600 mb-1.5">Poids (kg)</label>
                  <input type="number" step="0.1" min="20" max="200" value={form.athlete_weight} onChange={e => set('athlete_weight', e.target.value)}
                    className="w-full px-3 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-400 focus:border-transparent"
                    placeholder="ex: 68.5" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-navy-600 mb-1.5">N° Licence</label>
                  <input type="text" value={form.athlete_license_no} onChange={e => set('athlete_license_no', e.target.value)}
                    className="w-full px-3 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-400 focus:border-transparent"
                    placeholder="LIC-XXXX-XXXX" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-navy-600 mb-1.5">Club</label>
                  <div className="relative">
                    <Building2 size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                    <input type="text" value={form.club_name} onChange={e => set('club_name', e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-400 focus:border-transparent"
                      placeholder="Nom du club" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-navy-600 mb-1.5">Téléphone club</label>
                  <div className="relative">
                    <Phone size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                    <input type="tel" value={form.club_contact_phone} onChange={e => set('club_contact_phone', e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-400 focus:border-transparent"
                      placeholder="+225 XX XX XX XX XX" />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Step 2: Category */}
          {step === 2 && (
            <div className="space-y-4">
              <h3 className="text-sm font-semibold text-navy-700 uppercase tracking-wide">Sélection de catégorie</h3>
              {categories.length === 0 ? (
                <div className="text-center py-10 text-navy-400">
                  <Tag size={32} className="mx-auto mb-2 opacity-40" />
                  <p className="text-sm">Aucune catégorie disponible pour cette compétition.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {categories.map(cat => {
                    const selected = form.category_id === cat.id;
                    const full = cat.max_participants && cat.current_participants !== undefined
                      ? cat.current_participants >= cat.max_participants : false;
                    return (
                      <button key={cat.id} type="button"
                        onClick={() => !full && handleCategorySelect(cat)}
                        disabled={full}
                        className={`text-left p-4 rounded-xl border-2 transition-all ${selected ? 'border-primary-500 bg-primary-50' : full ? 'border-navy-100 bg-navy-50 opacity-60 cursor-not-allowed' : 'border-navy-200 hover:border-primary-300 hover:bg-primary-50/40 cursor-pointer'}`}>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className={`text-sm font-semibold ${selected ? 'text-primary-700' : 'text-navy-800'}`}>{cat.name}</p>
                            <div className="flex flex-wrap gap-1.5 mt-1.5">
                              {cat.gender && <span className="text-xs px-2 py-0.5 bg-navy-100 text-navy-600 rounded-full">{cat.gender === 'M' ? 'Masculin' : cat.gender === 'F' ? 'Féminin' : cat.gender}</span>}
                              {cat.age_group && <span className="text-xs px-2 py-0.5 bg-blue-100 text-blue-700 rounded-full">{cat.age_group}</span>}
                              {cat.weight_class && <span className="text-xs px-2 py-0.5 bg-orange-100 text-orange-700 rounded-full">{cat.weight_class}</span>}
                            </div>
                            {cat.max_participants && (
                              <p className="text-xs text-navy-400 mt-1.5">
                                {cat.current_participants ?? 0}/{cat.max_participants} inscrits
                              </p>
                            )}
                          </div>
                          {selected && <CheckCircle2 size={18} className="text-primary-500 shrink-0 mt-0.5" />}
                          {full && <span className="text-xs text-red-500 font-medium shrink-0">Complet</span>}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Step 3: Confirmation */}
          {step === 3 && (
            <div className="space-y-4">
              <h3 className="text-sm font-semibold text-navy-700 uppercase tracking-wide">Récapitulatif & Confirmation</h3>
              <div className="bg-navy-50 rounded-xl p-4 space-y-3 text-sm">
                <div className="flex justify-between"><span className="text-navy-500">Athlète</span><span className="font-semibold text-navy-800">{form.athlete_full_name}</span></div>
                <div className="flex justify-between"><span className="text-navy-500">Email</span><span className="font-medium text-navy-700">{form.submitter_email}</span></div>
                {form.athlete_belt_grade && <div className="flex justify-between"><span className="text-navy-500">Grade</span><span className="font-medium text-navy-700">{form.athlete_belt_grade}</span></div>}
                {form.athlete_weight && <div className="flex justify-between"><span className="text-navy-500">Poids</span><span className="font-medium text-navy-700">{form.athlete_weight} kg</span></div>}
                {form.club_name && <div className="flex justify-between"><span className="text-navy-500">Club</span><span className="font-medium text-navy-700">{form.club_name}</span></div>}
                {form.category_name && <div className="flex justify-between"><span className="text-navy-500">Catégorie</span><span className="font-semibold text-primary-600">{form.category_name}</span></div>}
                {competition.entry_fee && competition.entry_fee > 0 && (
                  <div className="flex justify-between border-t border-navy-200 pt-3 mt-1">
                    <span className="text-navy-500">Frais d&apos;inscription</span>
                    <span className="font-bold text-navy-900">{formatCurrencyXOF(competition.entry_fee)}</span>
                  </div>
                )}
              </div>
              {/* Documents */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-navy-600 uppercase tracking-wide">Documents</p>
                <label className="flex items-center gap-3 cursor-pointer group">
                  <input type="checkbox" checked={form.medical_cert_valid} onChange={e => set('medical_cert_valid', e.target.checked)}
                    className="w-4 h-4 rounded border-navy-300 text-primary-500 focus:ring-primary-400" />
                  <span className="text-sm text-navy-700 group-hover:text-navy-900">Je certifie avoir un certificat médical valide</span>
                </label>
                <label className="flex items-center gap-3 cursor-pointer group">
                  <input type="checkbox" checked={form.licence_valid} onChange={e => set('licence_valid', e.target.checked)}
                    className="w-4 h-4 rounded border-navy-300 text-primary-500 focus:ring-primary-400" />
                  <span className="text-sm text-navy-700 group-hover:text-navy-900">Je certifie avoir une licence fédérale valide</span>
                </label>
              </div>
              {/* Notes */}
              <div>
                <label className="block text-xs font-medium text-navy-600 mb-1.5">Notes / Remarques (optionnel)</label>
                <textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={2}
                  className="w-full px-3 py-2.5 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-400 focus:border-transparent resize-none"
                  placeholder="Informations complémentaires..." />
              </div>
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 flex gap-2">
                <Info size={15} className="text-amber-600 shrink-0 mt-0.5" />
                <p className="text-xs text-amber-700">Votre inscription sera examinée par le staff de la fédération. Un code de confirmation vous sera envoyé par email.</p>
              </div>
            </div>
          )}

          {/* Error */}
          {error && (
            <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
              <AlertCircle size={15} className="shrink-0" />
              {error}
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-between pt-2 border-t border-navy-100">
            <button type="button" onClick={step === 1 ? onClose : () => setStep(s => (s - 1) as 1 | 2 | 3)}
              className="px-4 py-2 text-sm font-medium text-navy-600 hover:text-navy-900 hover:bg-navy-50 rounded-lg transition-colors">
              {step === 1 ? 'Annuler' : '← Retour'}
            </button>
            {step < 3 ? (
              <button type="button" onClick={handleNext}
                className="px-5 py-2 bg-primary-500 hover:bg-primary-600 text-white text-sm font-semibold rounded-lg transition-colors flex items-center gap-2">
                Suivant <ArrowRight size={15} />
              </button>
            ) : (
              <button type="submit" disabled={submitting}
                className="px-5 py-2 bg-secondary-600 hover:bg-secondary-700 text-white text-sm font-semibold rounded-lg transition-colors flex items-center gap-2 disabled:opacity-60">
                {submitting ? <><Loader2 size={15} className="animate-spin" /> Envoi…</> : <><CheckCircle2 size={15} /> Confirmer l&apos;inscription</>}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Confirmation Modal ───────────────────────────────────────────────────────

function ConfirmationModal({ code, competitionName, onClose }: { code: string; competitionName: string; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md text-center p-8">
        <div className="w-16 h-16 bg-secondary-100 rounded-full flex items-center justify-center mx-auto mb-4">
          <CheckCircle2 size={32} className="text-secondary-600" />
        </div>
        <h2 className="text-xl font-bold text-navy-900 mb-2">Inscription soumise !</h2>
        <p className="text-sm text-navy-500 mb-5">{competitionName}</p>
        <div className="bg-navy-50 rounded-xl p-4 mb-5">
          <p className="text-xs text-navy-500 mb-1">Code de confirmation</p>
          <p className="text-2xl font-mono font-bold text-primary-600 tracking-widest">{code}</p>
        </div>
        <p className="text-xs text-navy-400 mb-6">Conservez ce code. Votre dossier sera examiné par le staff fédéral et vous recevrez une confirmation par email.</p>
        <button onClick={onClose} className="w-full py-2.5 bg-primary-500 hover:bg-primary-600 text-white font-semibold rounded-xl transition-colors">
          Fermer
        </button>
      </div>
    </div>
  );
}

// ─── Competition Card ─────────────────────────────────────────────────────────

function CompetitionCard({
  competition,
  categories,
  sponsors,
  onRegister,
}: {
  competition: Competition;
  categories: Category[];
  sponsors: PublicSponsor[];
  onRegister: (comp: Competition) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const compType = competition.comp_type || 'Kyorugi';
  const cfg = typeConfig[compType] || typeConfig['Kyorugi'];
  const TypeIcon = cfg.icon;
  const compStatus = getCompStatus(competition);
  const regStatus = getRegStatus(competition);
  const statusCfg = statusConfig[compStatus];
  const regCfg = regStatusConfig[regStatus];
  const days = daysUntil(competition.registration_deadline);
  const canRegister = regStatus !== 'fermées' && compStatus !== 'terminée';
  const fillPct = competition.capacity > 0 ? Math.min(100, Math.round((competition.participants_count / competition.capacity) * 100)) : 0;

  return (
    <div className={`bg-white rounded-2xl border-2 ${cfg.border} shadow-sm hover:shadow-md transition-all overflow-hidden`}>
      {/* Top accent bar */}
      <div className={`h-1 ${cfg.accent}`} />
      <div className="p-5">
        {/* Header row */}
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1.5 flex-wrap">
              <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full ${cfg.bg} ${cfg.color}`}>
                <TypeIcon size={12} />
                {cfg.label}
              </span>
              <span className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full ${statusCfg.bg} ${statusCfg.color}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${statusCfg.dot}`} />
                {statusCfg.label}
              </span>
              {competition.level && (
                <span className="text-xs px-2 py-0.5 bg-navy-100 text-navy-600 rounded-full">{competition.level}</span>
              )}
            </div>
            <h3 className="text-base font-bold text-navy-900 leading-tight">{competition.name}</h3>
          </div>
          <span className={`text-xs font-semibold px-2.5 py-1 rounded-full shrink-0 ${regCfg.bg} ${regCfg.color}`}>
            {regCfg.label}
          </span>
        </div>

        {/* Info grid */}
        <div className="grid grid-cols-2 gap-2 mb-3 text-xs text-navy-600">
          <div className="flex items-center gap-1.5">
            <Calendar size={13} className="text-navy-400 shrink-0" />
            <span>{formatDate(competition.date_start)}</span>
          </div>
          {competition.city && (
            <div className="flex items-center gap-1.5">
              <MapPin size={13} className="text-navy-400 shrink-0" />
              <span className="truncate">{competition.city}</span>
            </div>
          )}
          {competition.registration_deadline && (
            <div className="flex items-center gap-1.5">
              <Clock size={13} className={days !== null && days <= 7 && days >= 0 ? 'text-amber-500 shrink-0' : 'text-navy-400 shrink-0'} />
              <span className={days !== null && days <= 7 && days >= 0 ? 'text-amber-700 font-medium' : ''}>
                Clôture : {formatDate(competition.registration_deadline)}
                {days !== null && days >= 0 && days <= 7 && ` (J-${days})`}
              </span>
            </div>
          )}
          {competition.capacity > 0 && (
            <div className="flex items-center gap-1.5">
              <Users size={13} className="text-navy-400 shrink-0" />
              <span>{competition.participants_count}/{competition.capacity} inscrits</span>
            </div>
          )}
        </div>

        {/* Capacity bar */}
        {competition.capacity > 0 && (
          <div className="mb-3">
            <div className="h-1.5 bg-navy-100 rounded-full overflow-hidden">
              <div className={`h-full rounded-full transition-all ${fillPct >= 90 ? 'bg-red-500' : fillPct >= 70 ? 'bg-amber-500' : 'bg-secondary-500'}`}
                style={{ width: `${fillPct}%` }} />
            </div>
          </div>
        )}

        {/* Categories preview */}
        {categories.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-3">
            {categories.slice(0, 4).map(cat => (
              <span key={cat.id} className="text-xs px-2 py-0.5 bg-navy-50 border border-navy-200 text-navy-600 rounded-full">{cat.name}</span>
            ))}
            {categories.length > 4 && (
              <span className="text-xs px-2 py-0.5 bg-navy-50 border border-navy-200 text-navy-500 rounded-full">+{categories.length - 4}</span>
            )}
          </div>
        )}

        {/* Expand toggle */}
        {competition.description && (
          <button onClick={() => setExpanded(v => !v)}
            className="flex items-center gap-1 text-xs text-navy-400 hover:text-navy-700 transition-colors mb-3">
            {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            {expanded ? 'Masquer' : 'Voir les détails'}
          </button>
        )}
        {expanded && competition.description && (
          <p className="text-sm text-navy-600 mb-3 leading-relaxed border-t border-navy-100 pt-3">{competition.description}</p>
        )}

        {sponsors.length > 0 && (
          <div className="mb-3 flex flex-wrap items-center gap-2 border-t border-navy-100 pt-3" data-testid={`list-public-sponsors-${competition.id}`}>
            <span className="text-xs font-semibold text-navy-500">Partenaires</span>
            {sponsors.map((sponsor) => (
              <span key={sponsor.sponsor_id} title={sponsor.recognition_level} className="inline-flex items-center gap-1.5 rounded-full bg-navy-50 px-2 py-1 text-xs text-navy-700">
                {safePublicHttpsUrl(sponsor.logo_url) && (
                  <img
                    src={safePublicHttpsUrl(sponsor.logo_url) ?? undefined}
                    alt={`Logo de ${sponsor.display_name}`}
                    loading="lazy"
                    className="h-5 w-7 object-contain"
                    onError={(event) => { event.currentTarget.hidden = true; }}
                  />
                )}
                {sponsor.display_name}
              </span>
            ))}
          </div>
        )}

        {/* Entry fee + CTA */}
        <div className="flex items-center justify-between gap-3 pt-3 border-t border-navy-100">
          {competition.entry_fee && competition.entry_fee > 0 ? (
            <div>
              <p className="text-xs text-navy-400">Frais d&apos;inscription</p>
              <p className="text-base font-bold text-navy-900">{formatCurrencyXOF(competition.entry_fee)}</p>
            </div>
          ) : <div />}
          <button
            onClick={() => canRegister && onRegister(competition)}
            disabled={!canRegister}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${canRegister ? 'bg-primary-500 hover:bg-primary-600 text-white shadow-sm hover:shadow-md' : 'bg-navy-100 text-navy-400 cursor-not-allowed'}`}>
            <UserPlus size={15} />
            {canRegister ? "S'inscrire" : 'Inscriptions fermées'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function EventShowcasePage() {
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [categoriesMap, setCategoriesMap] = useState<Record<string, Category[]>>({});
  const [publicSponsorsMap, setPublicSponsorsMap] = useState<Record<string, PublicSponsor[]>>({});
  const [publicSponsorError, setPublicSponsorError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [showFilters, setShowFilters] = useState(false);

  // Modals
  const [registerComp, setRegisterComp] = useState<Competition | null>(null);
  const [confirmCode, setConfirmCode] = useState<{ code: string; name: string } | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const showToast = useCallback((message: string, type: 'success' | 'error') => {
    setToast({ message, type });
  }, []);

  // Load data
  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const supabase = createClient();
        const { data: comps, error: compsErr } = await supabase
          .from('competitions')
          .select('id, name, comp_type, status, date_start, date_end, location, city, level, capacity, participants_count, registration_deadline, description:instance_notes, organizer, entry_fee')
          .order('date_start', { ascending: true });
        if (compsErr) throw compsErr;

        const compList: Competition[] = ((comps ?? []) as CompetitionQueryRow[]).map(c => ({
          id: c.id,
          name: c.name ?? '',
          comp_type: c.comp_type || 'Kyorugi',
          status: c.status || 'à venir',
          date_start: c.date_start ?? '',
          date_end: c.date_end ?? undefined,
          location: c.location ?? undefined,
          city: c.city ?? undefined,
          level: c.level ?? undefined,
          capacity: c.capacity || 0,
          participants_count: c.participants_count || 0,
          registration_deadline: c.registration_deadline ?? undefined,
          description: c.description ?? undefined,
          organizer: c.organizer ?? undefined,
          entry_fee: c.entry_fee ?? undefined,
        }));
        setCompetitions(compList);

        const { data: publicSponsors, error: sponsorsError } = await supabase.rpc('list_public_event_sponsors', {
          p_event_type: 'competition',
          p_event_id: null,
        });
        if (sponsorsError) {
          setPublicSponsorError(true);
        } else {
          const byEvent: Record<string, PublicSponsor[]> = {};
          (publicSponsors ?? []).forEach((row: PublicSponsor) => {
            (byEvent[row.event_id] ??= []).push(row);
          });
          setPublicSponsorsMap(byEvent);
          setPublicSponsorError(false);
        }

        if (compList.length > 0) {
          const ids = compList.map(c => c.id);
          const { data: cats } = await supabase
            .from('competition_categories')
            .select('id, competition_id, name, gender, age_group, weight_class, min_weight:weight_min, max_weight:weight_max, max_participants, current_participants')
            .in('competition_id', ids);
          const map: Record<string, Category[]> = {};
          ((cats ?? []) as CategoryQueryRow[]).forEach(cat => {
            if (!map[cat.competition_id]) map[cat.competition_id] = [];
            map[cat.competition_id].push({
              ...cat,
              gender: cat.gender ?? undefined,
              age_group: cat.age_group ?? undefined,
              weight_class: cat.weight_class ?? undefined,
              min_weight: cat.min_weight ?? undefined,
              max_weight: cat.max_weight ?? undefined,
              max_participants: cat.max_participants ?? undefined,
              current_participants: cat.current_participants ?? undefined,
            });
          });
          setCategoriesMap(map);
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Erreur de chargement.';
        setError(msg);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const filtered = useMemo(() => {
    return competitions.filter(c => {
      if (search && !c.name.toLowerCase().includes(search.toLowerCase()) &&
          !(c.city || '').toLowerCase().includes(search.toLowerCase())) return false;
      if (typeFilter && c.comp_type !== typeFilter) return false;
      if (statusFilter) {
        const cs = getCompStatus(c);
        if (cs !== statusFilter) return false;
      }
      return true;
    });
  }, [competitions, search, typeFilter, statusFilter]);

  const upcoming = filtered.filter(c => getCompStatus(c) !== 'terminée');
  const past = filtered.filter(c => getCompStatus(c) === 'terminée');

  const handleRegisterSuccess = (code: string) => {
    setRegisterComp(null);
    setConfirmCode({ code, name: registerComp?.name || '' });
  };

  const allTypes = Array.from(new Set(competitions.map(c => c.comp_type).filter(Boolean)));

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />

      {/* Hero */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-5">
          <div className="absolute top-8 left-12 w-64 h-64 rounded-full border-2 border-white" />
          <div className="absolute bottom-4 right-20 w-40 h-40 rounded-full border border-white" />
          <div className="absolute top-16 right-1/3 w-24 h-24 rounded-full border border-white" />
        </div>
        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 bg-primary-500 rounded-xl flex items-center justify-center">
              <Trophy size={20} className="text-white" />
            </div>
            <span className="text-primary-400 text-sm font-semibold uppercase tracking-widest">Compétitions TKD365 pro</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-white mb-3 leading-tight">
            Calendrier des Compétitions
          </h1>
          <p className="text-navy-300 text-base sm:text-lg max-w-2xl mb-8">
            Découvrez les prochaines compétitions de Taekwondo et inscrivez-vous directement en ligne. Kyorugi, Poomsae, Casse — toutes les disciplines.
          </p>
          {/* Stats row */}
          <div className="flex flex-wrap gap-4">
            {[
              { label: 'Compétitions à venir', value: competitions.filter(c => getCompStatus(c) !== 'terminée').length, icon: Calendar },
              { label: 'Inscriptions ouvertes', value: competitions.filter(c => getRegStatus(c) === 'ouvertes').length, icon: UserPlus },
              { label: 'Catégories disponibles', value: Object.values(categoriesMap).flat().length, icon: Tag },
            ].map(stat => {
              const StatIcon = stat.icon;
              return (
                <div key={stat.label} className="flex items-center gap-3 bg-white/10 backdrop-blur-sm border border-white/20 rounded-xl px-4 py-3">
                  <StatIcon size={18} className="text-primary-400" />
                  <div>
                    <p className="text-xl font-bold text-white">{stat.value}</p>
                    <p className="text-xs text-navy-300">{stat.label}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="sticky top-0 z-30 bg-white border-b border-navy-100 shadow-sm">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3">
          <div className="flex items-center gap-3 flex-wrap">
            <div className="relative flex-1 min-w-48">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
              <input type="text" value={search} onChange={e => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-400 focus:border-transparent"
                placeholder="Rechercher une compétition, ville…" />
            </div>
            <button onClick={() => setShowFilters(v => !v)}
              className={`flex items-center gap-2 px-3 py-2 border rounded-lg text-sm font-medium transition-colors ${showFilters ? 'bg-primary-50 border-primary-300 text-primary-700' : 'border-navy-200 text-navy-600 hover:bg-navy-50'}`}>
              <Filter size={14} />
              Filtres
              {(typeFilter || statusFilter) && <span className="w-4 h-4 bg-primary-500 text-white text-xs rounded-full flex items-center justify-center">!</span>}
            </button>
            {(typeFilter || statusFilter || search) && (
              <button onClick={() => { setSearch(''); setTypeFilter(''); setStatusFilter(''); }}
                className="text-xs text-navy-400 hover:text-navy-700 flex items-center gap-1">
                <X size={12} /> Réinitialiser
              </button>
            )}
          </div>
          {showFilters && (
            <div className="flex flex-wrap gap-3 mt-3 pt-3 border-t border-navy-100">
              <div>
                <label className="block text-xs text-navy-500 mb-1">Discipline</label>
                <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)}
                  className="px-3 py-1.5 border border-navy-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-400">
                    <option value="">Toutes</option>
                    {allTypes.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
              </div>
              <div>
                <label className="block text-xs text-navy-500 mb-1">Statut</label>
                <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
                  className="px-3 py-1.5 border border-navy-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-400">
                    <option value="">Tous</option>
                    <option value="à venir">À venir</option>
                    <option value="en cours">En cours</option>
                    <option value="terminée">Terminée</option>
                </select>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Content */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
        {publicSponsorError && (
          <p role="status" className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            L’affichage des partenaires sera disponible après l’activation du suivi des sponsors.
          </p>
        )}
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 text-navy-400">
            <Loader2 size={32} className="animate-spin mb-3" />
            <p className="text-sm">Chargement des compétitions…</p>
          </div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center py-20">
            <AlertCircle size={32} className="text-red-400 mb-3" />
            <p className="text-sm text-red-600 mb-4">{error}</p>
            <button onClick={() => window.location.reload()} className="px-4 py-2 bg-primary-500 text-white text-sm rounded-lg hover:bg-primary-600">
              Réessayer
            </button>
          </div>
        ) : (
          <>
            {/* Upcoming */}
            {upcoming.length > 0 && (
              <section className="mb-10">
                <div className="flex items-center gap-3 mb-5">
                  <div className="w-1 h-6 bg-primary-500 rounded-full" />
                  <h2 className="text-lg font-bold text-navy-900">Compétitions à venir & en cours</h2>
                  <span className="text-xs px-2 py-0.5 bg-primary-100 text-primary-700 rounded-full font-semibold">{upcoming.length}</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                  {upcoming.map(comp => (
                    <CompetitionCard
                      key={comp.id}
                      competition={comp}
                      categories={categoriesMap[comp.id] || []}
                      sponsors={publicSponsorsMap[comp.id] || []}
                      onRegister={setRegisterComp}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* Past */}
            {past.length > 0 && (
              <section>
                <div className="flex items-center gap-3 mb-5">
                  <div className="w-1 h-6 bg-navy-300 rounded-full" />
                  <h2 className="text-lg font-bold text-navy-700">Compétitions passées</h2>
                  <span className="text-xs px-2 py-0.5 bg-navy-100 text-navy-500 rounded-full font-semibold">{past.length}</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 opacity-75">
                  {past.map(comp => (
                    <CompetitionCard
                      key={comp.id}
                      competition={comp}
                      categories={categoriesMap[comp.id] || []}
                      sponsors={publicSponsorsMap[comp.id] || []}
                      onRegister={setRegisterComp}
                    />
                  ))}
                </div>
              </section>
            )}

            {filtered.length === 0 && (
              <div className="flex flex-col items-center justify-center py-20 text-navy-400">
                <Trophy size={40} className="mb-3 opacity-30" />
                <p className="text-base font-medium text-navy-600 mb-1">Aucune compétition trouvée</p>
                <p className="text-sm">Modifiez vos filtres ou revenez plus tard.</p>
              </div>
            )}
          </>
        )}
      </div>

      {/* Info banner */}
      <div className="bg-primary-50 border-t border-primary-100">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-start sm:items-center gap-4">
          <div className="w-10 h-10 bg-primary-100 rounded-xl flex items-center justify-center shrink-0">
            <Info size={20} className="text-primary-600" />
          </div>
          <div>
            <p className="text-sm font-semibold text-primary-800 mb-0.5">Comment s&apos;inscrire ?</p>
            <p className="text-sm text-primary-700">Cliquez sur &quot;S&apos;inscrire&quot; sur la compétition souhaitée, remplissez le formulaire et soumettez votre dossier. Le staff fédéral examinera votre inscription et vous contactera par email.</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Shield size={14} className="text-primary-500" />
            <span className="text-xs text-primary-600 font-medium">Portail officiel TKD365 pro</span>
          </div>
        </div>
      </div>

      {/* Modals */}
      {registerComp && (
        <RegistrationModal
          competition={registerComp}
          categories={categoriesMap[registerComp.id] || []}
          onClose={() => setRegisterComp(null)}
          onSuccess={handleRegisterSuccess}
        />
      )}
      {confirmCode && (
        <ConfirmationModal
          code={confirmCode.code}
          competitionName={confirmCode.name}
          onClose={() => setConfirmCode(null)}
        />
      )}
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
