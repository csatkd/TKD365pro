'use client';
import DocumentExpiryNotice from '@/components/DocumentExpiryNotice';
import { uploadRegistrationDocument } from '@/lib/registrationDocuments';
import React, { useState, useEffect, useCallback } from 'react';
import { formatCurrencyXOF } from '@/lib/countryProfile';
import TopBar from '@/components/TopBar';
import Link from '@/lib/next-compat/link';
import CompetitionWorkflowBanner from '@/components/CompetitionWorkflowBanner';
import { QRCodeSVG } from 'qrcode.react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useAthleteGuard } from '@/hooks/useAthleteGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Trophy, Calendar, MapPin, Users, Clock, ChevronRight, ChevronDown, CheckCircle2, AlertCircle, AlertTriangle, ArrowLeft, Search, Filter, CreditCard, Shield, FileText, Tag, Swords, Star, Layers, Info, XCircle, Loader2, RefreshCw, CheckCheck, User, Building2, Hash, Scale, Pencil, RotateCcw, Sparkles, Upload, X, QrCode,  } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type CompStatus = 'open' | 'closed' | 'live' | 'completed';
type Discipline = 'Kyorugi' | 'Poomsae' | 'Casse';
type EnrollStep = 'browse' | 'select-category' | 'review' | 'confirm' | 'success';

interface Competition {
  id: string;
  name: string;
  discipline: Discipline;
  level: string;
  date_start: string;
  date_end: string;
  registration_deadline: string;
  venue: string;
  city: string;
  status: CompStatus;
  global_capacity: number;
  enrolled_count: number;
  organizer: string;
  description: string | null;
  require_medical_cert: boolean;
  require_licence: boolean;
  contact_email: string | null;
}

interface EventCategory {
  id: string;
  competition_id: string;
  name: string;
  gender: 'M' | 'F' | 'Mixte';
  age_group: string;
  bracket_format: string;
  max_participants: number;
  entry_fee: number;
  registration_deadline: string | null;
  enrolled_count: number;
}

interface AthleteProfile {
  id: string;
  full_name: string;
  tkd_code: string | null;
  club_name: string | null;
  belt: string | null;
  gender: string | null;
  date_of_birth: string | null;
  licence_valid: boolean;
  licence_status: string | null;
  licence_number: string | null;
  licence_expiry: string | null;
  medical_cert_valid: boolean;
  medical_cert_url: string | null;
  medical_cert_expiry: string | null;
  medical_cert_status: string | null;
  public_registration_id: string | null;
}

interface EnrollmentDraft {
  competition: Competition;
  category: EventCategory;
  athlete: AthleteProfile;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const DISCIPLINE_ICONS: Record<Discipline, React.ReactNode> = {
  Kyorugi: <Swords className="w-4 h-4" />,
  Poomsae: <Star className="w-4 h-4" />,
  Casse: <Layers className="w-4 h-4" />,
};

const DISCIPLINE_COLORS: Record<Discipline, { bg: string; text: string; border: string }> = {
  Kyorugi: { bg: 'bg-red-50', text: 'text-red-700', border: 'border-red-200' },
  Poomsae: { bg: 'bg-violet-50', text: 'text-violet-700', border: 'border-violet-200' },
  Casse: { bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200' },
};

const STATUS_CONFIG: Record<CompStatus, { label: string; bg: string; text: string; dot: string }> = {
  open: { label: 'Inscriptions ouvertes', bg: 'bg-green-50', text: 'text-green-700', dot: 'bg-green-500' },
  closed: { label: 'Inscriptions clôturées', bg: 'bg-gray-100', text: 'text-gray-600', dot: 'bg-gray-400' },
  live: { label: 'En cours', bg: 'bg-blue-50', text: 'text-blue-700', dot: 'bg-blue-500' },
  completed: { label: 'Terminée', bg: 'bg-slate-100', text: 'text-slate-600', dot: 'bg-slate-400' },
};

function formatFCFA(amount: number): string {
  return formatCurrencyXOF(amount);
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
}

function capacityPercent(enrolled: number, max: number): number {
  if (!max) return 0;
  return Math.min(100, Math.round((enrolled / max) * 100));
}

function capacityColor(pct: number): string {
  if (pct >= 90) return 'bg-red-500';
  if (pct >= 70) return 'bg-amber-500';
  return 'bg-green-500';
}

function capacityTextColor(pct: number): string {
  if (pct >= 90) return 'text-red-700';
  if (pct >= 70) return 'text-amber-700';
  return 'text-green-700';
}

// ─── Weight Category Helpers ──────────────────────────────────────────────────

/** WT official age groups with age boundaries */
const AGE_GROUPS: { name: string; min: number; max: number }[] = [
  { name: 'Poussin',  min: 6,  max: 7  },
  { name: 'Benjamin', min: 8,  max: 9  },
  { name: 'Minime',   min: 10, max: 11 },
  { name: 'Cadet',    min: 12, max: 13 },
  { name: 'Junior',   min: 14, max: 17 },
  { name: 'Espoir',   min: 18, max: 22 },
  { name: 'Senior',   min: 18, max: 35 },
  { name: 'Vétéran',  min: 36, max: 99 },
];

/** Kyorugi weight categories per age group & gender (WT official) */
const KYORUGI_WEIGHT_CATS: {
  ageGroup: string;
  gender: 'H' | 'F';
  categories: { label: string; min: number; max: number }[];
}[] = [
  { ageGroup: 'Poussin',  gender: 'H', categories: [{ label: '-20kg', min: 0, max: 20 }, { label: '-22kg', min: 20, max: 22 }, { label: '-24kg', min: 22, max: 24 }, { label: '-26kg', min: 24, max: 26 }, { label: '+26kg', min: 26, max: 999 }] },
  { ageGroup: 'Poussin',  gender: 'F', categories: [{ label: '-20kg', min: 0, max: 20 }, { label: '-22kg', min: 20, max: 22 }, { label: '-24kg', min: 22, max: 24 }, { label: '+24kg', min: 24, max: 999 }] },
  { ageGroup: 'Benjamin', gender: 'H', categories: [{ label: '-24kg', min: 0, max: 24 }, { label: '-26kg', min: 24, max: 26 }, { label: '-28kg', min: 26, max: 28 }, { label: '-30kg', min: 28, max: 30 }, { label: '-33kg', min: 30, max: 33 }, { label: '+33kg', min: 33, max: 999 }] },
  { ageGroup: 'Benjamin', gender: 'F', categories: [{ label: '-22kg', min: 0, max: 22 }, { label: '-24kg', min: 22, max: 24 }, { label: '-26kg', min: 24, max: 26 }, { label: '-28kg', min: 26, max: 28 }, { label: '+28kg', min: 28, max: 999 }] },
  { ageGroup: 'Minime',   gender: 'H', categories: [{ label: '-30kg', min: 0, max: 30 }, { label: '-33kg', min: 30, max: 33 }, { label: '-37kg', min: 33, max: 37 }, { label: '-41kg', min: 37, max: 41 }, { label: '-45kg', min: 41, max: 45 }, { label: '+45kg', min: 45, max: 999 }] },
  { ageGroup: 'Minime',   gender: 'F', categories: [{ label: '-29kg', min: 0, max: 29 }, { label: '-32kg', min: 29, max: 32 }, { label: '-35kg', min: 32, max: 35 }, { label: '-38kg', min: 35, max: 38 }, { label: '+38kg', min: 38, max: 999 }] },
  { ageGroup: 'Cadet',    gender: 'H', categories: [{ label: '-33kg', min: 0, max: 33 }, { label: '-37kg', min: 33, max: 37 }, { label: '-41kg', min: 37, max: 41 }, { label: '-45kg', min: 41, max: 45 }, { label: '-49kg', min: 45, max: 49 }, { label: '-53kg', min: 49, max: 53 }, { label: '-57kg', min: 53, max: 57 }, { label: '-61kg', min: 57, max: 61 }, { label: '-65kg', min: 61, max: 65 }, { label: '+65kg', min: 65, max: 999 }] },
  { ageGroup: 'Cadet',    gender: 'F', categories: [{ label: '-29kg', min: 0, max: 29 }, { label: '-33kg', min: 29, max: 33 }, { label: '-37kg', min: 33, max: 37 }, { label: '-41kg', min: 37, max: 41 }, { label: '-44kg', min: 41, max: 44 }, { label: '-47kg', min: 44, max: 47 }, { label: '-51kg', min: 47, max: 51 }, { label: '-55kg', min: 51, max: 55 }, { label: '+55kg', min: 55, max: 999 }] },
  { ageGroup: 'Junior',   gender: 'H', categories: [{ label: '-45kg', min: 0, max: 45 }, { label: '-48kg', min: 45, max: 48 }, { label: '-51kg', min: 48, max: 51 }, { label: '-55kg', min: 51, max: 55 }, { label: '-59kg', min: 55, max: 59 }, { label: '-63kg', min: 59, max: 63 }, { label: '-68kg', min: 63, max: 68 }, { label: '-73kg', min: 68, max: 73 }, { label: '-78kg', min: 73, max: 78 }, { label: '+78kg', min: 78, max: 999 }] },
  { ageGroup: 'Junior',   gender: 'F', categories: [{ label: '-42kg', min: 0, max: 42 }, { label: '-44kg', min: 42, max: 44 }, { label: '-46kg', min: 44, max: 46 }, { label: '-49kg', min: 46, max: 49 }, { label: '-52kg', min: 49, max: 52 }, { label: '-55kg', min: 52, max: 55 }, { label: '-59kg', min: 55, max: 59 }, { label: '-63kg', min: 59, max: 63 }, { label: '-68kg', min: 63, max: 68 }, { label: '+68kg', min: 68, max: 999 }] },
  { ageGroup: 'Senior',   gender: 'H', categories: [{ label: '-54kg', min: 0, max: 54 }, { label: '-58kg', min: 54, max: 58 }, { label: '-63kg', min: 58, max: 63 }, { label: '-68kg', min: 63, max: 68 }, { label: '-74kg', min: 68, max: 74 }, { label: '-80kg', min: 74, max: 80 }, { label: '-87kg', min: 80, max: 87 }, { label: '+87kg', min: 87, max: 999 }] },
  { ageGroup: 'Senior',   gender: 'F', categories: [{ label: '-46kg', min: 0, max: 46 }, { label: '-49kg', min: 46, max: 49 }, { label: '-53kg', min: 49, max: 53 }, { label: '-57kg', min: 53, max: 57 }, { label: '-62kg', min: 57, max: 62 }, { label: '-67kg', min: 62, max: 67 }, { label: '-73kg', min: 67, max: 73 }, { label: '+73kg', min: 73, max: 999 }] },
  { ageGroup: 'Espoir',   gender: 'H', categories: [{ label: '-54kg', min: 0, max: 54 }, { label: '-58kg', min: 54, max: 58 }, { label: '-63kg', min: 58, max: 63 }, { label: '-68kg', min: 63, max: 68 }, { label: '-74kg', min: 68, max: 74 }, { label: '-80kg', min: 74, max: 80 }, { label: '-87kg', min: 80, max: 87 }, { label: '+87kg', min: 87, max: 999 }] },
  { ageGroup: 'Espoir',   gender: 'F', categories: [{ label: '-46kg', min: 0, max: 46 }, { label: '-49kg', min: 46, max: 49 }, { label: '-53kg', min: 49, max: 53 }, { label: '-57kg', min: 53, max: 57 }, { label: '-62kg', min: 57, max: 62 }, { label: '-67kg', min: 62, max: 67 }, { label: '-73kg', min: 67, max: 73 }, { label: '+73kg', min: 73, max: 999 }] },
  { ageGroup: 'Vétéran',  gender: 'H', categories: [{ label: '-54kg', min: 0, max: 54 }, { label: '-58kg', min: 54, max: 58 }, { label: '-63kg', min: 58, max: 63 }, { label: '-68kg', min: 63, max: 68 }, { label: '-74kg', min: 68, max: 74 }, { label: '-80kg', min: 74, max: 80 }, { label: '-87kg', min: 80, max: 87 }, { label: '+87kg', min: 87, max: 999 }] },
  { ageGroup: 'Vétéran',  gender: 'F', categories: [{ label: '-46kg', min: 0, max: 46 }, { label: '-49kg', min: 46, max: 49 }, { label: '-53kg', min: 49, max: 53 }, { label: '-57kg', min: 53, max: 57 }, { label: '-62kg', min: 57, max: 62 }, { label: '-67kg', min: 62, max: 67 }, { label: '-73kg', min: 67, max: 73 }, { label: '+73kg', min: 73, max: 999 }] },
];

interface WeightCategorySuggestion {
  ageGroup: string;
  ageAtCompetition: number;
  weightCategoryLabel: string;
  matchedCategory: EventCategory | null;
  allMatchingCategories: EventCategory[];
}

function calculateAge(dob: string, referenceDate: string): number {
  const birth = new Date(dob);
  const ref = new Date(referenceDate);
  let age = ref.getFullYear() - birth.getFullYear();
  const monthDiff = ref.getMonth() - birth.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && ref.getDate() < birth.getDate())) {
    age--;
  }
  return age;
}

function getAgeGroup(age: number): string {
  for (const ag of AGE_GROUPS) {
    if (age >= ag.min && age <= ag.max) {
      // Prefer Espoir over Senior for 18-22
      if (ag.name === 'Senior' && age <= 22) continue;
      return ag.name;
    }
  }
  return 'Senior';
}

function getWeightCategoryLabel(ageGroup: string, gender: 'H' | 'F', weight: number): string | null {
  const group = KYORUGI_WEIGHT_CATS.find((g) => g.ageGroup === ageGroup && g.gender === gender);
  if (!group) return null;
  const cat = group.categories.find((c) => weight > c.min && weight <= c.max);
  return cat?.label ?? null;
}

function suggestCategory(
  dob: string,
  gender: string,
  weight: number,
  competitionDate: string,
  availableCategories: EventCategory[]
): WeightCategorySuggestion | null {
  if (!dob || !gender || weight <= 0) return null;

  let age = calculateAge(dob, competitionDate);
  const ageGroup = getAgeGroup(age);
  const genderCode: 'H' | 'F' = gender === 'M' || gender === 'H' ? 'H' : 'F';
  const weightLabel = getWeightCategoryLabel(ageGroup, genderCode, weight);

  // Try to match available competition categories
  const allMatching = availableCategories.filter((cat) => {
    const nameLC = cat.name.toLowerCase();
    const ageGroupLC = ageGroup.toLowerCase();
    // Match by age_group field or name containing age group
    const ageMatch =
      cat.age_group?.toLowerCase() === ageGroupLC ||
      nameLC.includes(ageGroupLC) ||
      cat.age_group?.toLowerCase() === 'tous' ||
      cat.age_group?.toLowerCase() === 'all';
    // Match by gender
    const genderMatch =
      cat.gender === 'Mixte' ||
      (genderCode === 'H' && (cat.gender === 'M' || nameLC.includes('masculin') || nameLC.includes(' h '))) ||
      (genderCode === 'F' && (cat.gender === 'F' || nameLC.includes('féminin') || nameLC.includes('feminin') || nameLC.includes(' f ')));
    return ageMatch && genderMatch;
  });

  // Try to find exact weight match within matching categories
  let bestMatch: EventCategory | null = null;
  if (weightLabel) {
    bestMatch = allMatching.find((cat) => cat.name.includes(weightLabel)) ?? null;
    // Fallback: match by weight range in category name
    if (!bestMatch) {
      bestMatch = allMatching.find((cat) => {
        const m = cat.name.match(/(\d+)\s*kg/i);
        if (!m) return false;
        const limit = parseInt(m[1], 10);
        const isPlus = cat.name.includes('+');
        return isPlus ? weight >= limit : weight <= limit;
      }) ?? null;
    }
  }
  if (!bestMatch && allMatching.length > 0) bestMatch = allMatching[0];

  return {
    ageGroup,
    ageAtCompetition: age,
    weightCategoryLabel: weightLabel ?? '—',
    matchedCategory: bestMatch,
    allMatchingCategories: allMatching,
  };
}

// ─── WeightCategoryPanel sub-component ───────────────────────────────────────

interface WeightCategoryPanelProps {
  athleteProfile: AthleteProfile;
  competitionDate: string;
  discipline: Discipline;
  availableCategories: EventCategory[];
  measuredWeight: number | null;
  onWeightChange: (w: number | null) => void;
  suggestion: WeightCategorySuggestion | null;
  overrideActive: boolean;
  onOverrideToggle: () => void;
  onApplySuggestion: (cat: EventCategory) => void;
  selectedCategory: EventCategory | null;
}

function WeightCategoryPanel({
  athleteProfile,
  competitionDate,
  discipline,
  availableCategories,
  measuredWeight,
  onWeightChange,
  suggestion,
  overrideActive,
  onOverrideToggle,
  onApplySuggestion,
  selectedCategory,
}: WeightCategoryPanelProps) {
  const [weightInput, setWeightInput] = React.useState(measuredWeight !== null ? String(measuredWeight) : '');

  function handleWeightBlur() {
    const val = parseFloat(weightInput);
    if (!isNaN(val) && val > 0) {
      onWeightChange(val);
    } else {
      onWeightChange(null);
    }
  }

  const isKyorugi = discipline === 'Kyorugi';

  return (
    <div className="bg-gradient-to-br from-primary-50 to-white rounded-2xl border border-primary-200 shadow-sm overflow-hidden mb-4">
      {/* Header */}
      <div className="px-4 py-3 border-b border-primary-100 flex items-center gap-2">
        <Scale size={14} className="text-primary-600 shrink-0" />
        <span className="text-sm font-800 text-navy-800">Calcul automatique de catégorie</span>
        <span className="ml-auto text-[10px] font-600 px-2 py-0.5 rounded-full bg-primary-100 text-primary-700">WT Officiel</span>
      </div>

      <div className="p-4 space-y-4">
        {/* Athlete info row */}
        <div className="grid grid-cols-3 gap-2 text-xs">
          <div className="bg-white rounded-xl border border-navy-100 p-2.5 text-center">
            <p className="text-navy-400 font-500 mb-0.5">Date de naissance</p>
            <p className="font-700 text-navy-800">
              {athleteProfile.date_of_birth
                ? new Date(athleteProfile.date_of_birth).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })
                : <span className="text-navy-400 italic">Non renseignée</span>}
            </p>
          </div>
          <div className="bg-white rounded-xl border border-navy-100 p-2.5 text-center">
            <p className="text-navy-400 font-500 mb-0.5">Âge (jour J)</p>
            <p className="font-700 text-navy-800">
              {athleteProfile.date_of_birth
                ? `${calculateAge(athleteProfile.date_of_birth, competitionDate)} ans`
                : <span className="text-navy-400 italic">—</span>}
            </p>
          </div>
          <div className="bg-white rounded-xl border border-navy-100 p-2.5 text-center">
            <p className="text-navy-400 font-500 mb-0.5">Catégorie d'âge</p>
            <p className="font-700 text-primary-700">
              {athleteProfile.date_of_birth
                ? getAgeGroup(calculateAge(athleteProfile.date_of_birth, competitionDate))
                : <span className="text-navy-400 italic">—</span>}
            </p>
          </div>
        </div>

        {/* Weight input */}
        <div>
          <label className="block text-xs font-700 text-navy-700 mb-1.5">
            Poids mesuré (kg) <span className="text-red-500">*</span>
            {isKyorugi && <span className="ml-1 text-navy-400 font-500">(pesée officielle)</span>}
          </label>
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Scale size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
              <input
                type="number"
                min="10"
                max="200"
                step="0.1"
                placeholder="ex: 67.5"
                value={weightInput}
                onChange={(e) => setWeightInput(e.target.value)}
                onBlur={handleWeightBlur}
                className="w-full pl-9 pr-10 py-2.5 text-sm border border-navy-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 bg-white text-navy-800 placeholder-navy-400"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-navy-400 font-600">kg</span>
            </div>
            {measuredWeight !== null && (
              <button
                onClick={() => { setWeightInput(''); onWeightChange(null); }}
                className="p-2.5 rounded-xl border border-navy-200 text-navy-500 hover:text-red-500 hover:border-red-200 transition-colors"
                title="Effacer le poids"
              >
                <RotateCcw size={13} />
              </button>
            )}
          </div>
        </div>

        {/* Suggestion result */}
        {suggestion && measuredWeight !== null && (
          <div className="space-y-3">
            {/* Calculated category badge */}
            <div className="flex items-center gap-2 p-3 bg-white rounded-xl border border-primary-200">
              <Sparkles size={14} className="text-primary-500 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-xs text-navy-500 font-500">Catégorie calculée</p>
                <p className="text-sm font-800 text-primary-700">
                  {suggestion.ageGroup} {suggestion.weightCategoryLabel}
                  {athleteProfile.gender && (
                    <span className={`ml-1.5 text-xs font-600 ${athleteProfile.gender === 'M' || athleteProfile.gender === 'H' ? 'text-blue-600' : 'text-pink-600'}`}>
                      {athleteProfile.gender === 'M' || athleteProfile.gender === 'H' ? '(Masculin)' : '(Féminin)'}
                    </span>
                  )}
                </p>
              </div>
              {suggestion.matchedCategory && !overrideActive && (
                <button
                  onClick={() => onApplySuggestion(suggestion.matchedCategory!)}
                  className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-700 transition-all ${
                    selectedCategory?.id === suggestion.matchedCategory.id
                      ? 'bg-green-100 text-green-700 border border-green-200' :'gradient-orange text-white hover:opacity-90 shadow-sm'
                  }`}
                >
                  {selectedCategory?.id === suggestion.matchedCategory.id ? (
                    <span className="flex items-center gap-1"><CheckCircle2 size={11} /> Appliquée</span>
                  ) : (
                    <span className="flex items-center gap-1"><CheckCircle2 size={11} /> Appliquer</span>
                  )}
                </button>
              )}
            </div>

            {/* No match warning */}
            {!suggestion.matchedCategory && (
              <div className="flex items-start gap-2 p-2.5 bg-amber-50 rounded-xl border border-amber-200">
                <AlertTriangle size={12} className="text-amber-600 shrink-0 mt-0.5" />
                <p className="text-xs text-amber-700 font-500">
                  Aucune catégorie disponible ne correspond exactement à ce profil ({suggestion.ageGroup} {suggestion.weightCategoryLabel}).
                  Sélectionnez manuellement ou activez la correction staff.
                </p>
              </div>
            )}

            {/* All matching categories */}
            {suggestion.allMatchingCategories.length > 1 && (
              <div>
                <p className="text-[10px] font-700 text-navy-500 uppercase tracking-wider mb-1.5">
                  Autres catégories compatibles ({suggestion.ageGroup})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {suggestion.allMatchingCategories.map((cat) => (
                    <button
                      key={cat.id}
                      onClick={() => !overrideActive && onApplySuggestion(cat)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-600 border transition-all ${
                        selectedCategory?.id === cat.id
                          ? 'bg-primary-100 border-primary-400 text-primary-700' :'bg-white border-navy-200 text-navy-600 hover:border-primary-300 hover:text-primary-600'
                      }`}
                    >
                      {cat.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Staff override toggle */}
        <div className="border-t border-primary-100 pt-3">
          <button
            onClick={onOverrideToggle}
            className={`flex items-center gap-2 text-xs font-700 transition-colors ${
              overrideActive ? 'text-amber-700' : 'text-navy-500 hover:text-amber-600'
            }`}
          >
            <div className={`w-8 h-4 rounded-full transition-all flex items-center px-0.5 ${overrideActive ? 'bg-amber-500' : 'bg-navy-200'}`}>
              <div className={`w-3 h-3 rounded-full bg-white shadow transition-transform ${overrideActive ? 'translate-x-4' : 'translate-x-0'}`} />
            </div>
            <Pencil size={11} />
            Correction manuelle (staff)
            {overrideActive && <span className="ml-1 px-1.5 py-0.5 bg-amber-100 text-amber-700 rounded-md text-[10px]">Actif</span>}
          </button>
          {overrideActive && (
            <p className="text-[10px] text-amber-600 mt-1.5 ml-10 font-500">
              Mode correction activé — sélectionnez manuellement n'importe quelle catégorie ci-dessous.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function StepIndicator({ step }: { step: EnrollStep }) {
  const steps: { key: EnrollStep; label: string }[] = [
    { key: 'browse', label: 'Compétitions' },
    { key: 'select-category', label: 'Catégorie' },
    { key: 'review', label: 'Récapitulatif' },
    { key: 'confirm', label: 'Confirmation' },
  ];
  const activeIdx = steps.findIndex((s) => s.key === step);

  return (
    <div className="flex items-center gap-0 mb-8">
      {steps.map((s, i) => {
        const done = i < activeIdx;
        const active = i === activeIdx;
        return (
          <React.Fragment key={s.key}>
            <div className="flex flex-col items-center gap-1 min-w-0">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-700 transition-all ${
                done ? 'bg-green-500 text-white' : active ? 'bg-primary-600 text-white shadow-md shadow-primary-200' : 'bg-navy-100 text-navy-400'
              }`}>
                {done ? <CheckCheck size={14} /> : i + 1}
              </div>
              <span className={`text-[10px] font-600 whitespace-nowrap ${active ? 'text-primary-700' : done ? 'text-green-600' : 'text-navy-400'}`}>
                {s.label}
              </span>
            </div>
            {i < steps.length - 1 && (
              <div className={`flex-1 h-0.5 mx-1 mb-4 transition-all ${done ? 'bg-green-400' : 'bg-navy-100'}`} />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

function CapacityBar({ enrolled, max }: { enrolled: number; max: number }) {
  const pct = capacityPercent(enrolled, max);
  const remaining = max - enrolled;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="text-navy-500 font-500">{enrolled}/{max} inscrits</span>
        <span className={`font-700 ${capacityTextColor(pct)}`}>
          {remaining > 0 ? `${remaining} place${remaining > 1 ? 's' : ''} restante${remaining > 1 ? 's' : ''}` : 'Complet'}
        </span>
      </div>
      <div className="h-1.5 bg-navy-100 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all ${capacityColor(pct)}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function CompetitionEnrollmentPage() {
  const { isAuthorized, isLoading: guardLoading } = useAthleteGuard(['athlete', 'coach', 'club', 'federation', 'ligue']);
  const { user, profile } = useAuth();
  const { showToast, toasts, removeToast } = useToast();

  const [step, setStep] = useState<EnrollStep>('browse');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [categories, setCategories] = useState<EventCategory[]>([]);
  const [athleteProfile, setAthleteProfile] = useState<AthleteProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Browse filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterDiscipline, setFilterDiscipline] = useState<Discipline | 'Toutes'>('Toutes');

  // Selection state
  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<EventCategory | null>(null);
  const [expandedComp, setExpandedComp] = useState<string | null>(null);

  // Confirmation
  const [enrollmentId, setEnrollmentId] = useState<string | null>(null);
  const [agreedToTerms, setAgreedToTerms] = useState(false);

  // ── Weight category state ─────────────────────────────────────────────────
  const [measuredWeight, setMeasuredWeight] = useState<number | null>(null);
  const [weightOverrideActive, setWeightOverrideActive] = useState(false);
  const [weightSuggestion, setWeightSuggestion] = useState<WeightCategorySuggestion | null>(null);

  // ── Medical cert state ────────────────────────────────────────────────────
  const [medicalCertFile, setMedicalCertFile] = useState<File | null>(null);
  const [medicalCertExpiry, setMedicalCertExpiry] = useState<string>('');
  const [uploadingCert, setUploadingCert] = useState(false);
  const [certUploadError, setCertUploadError] = useState<string | null>(null);

  // ── Data loading ──────────────────────────────────────────────────────────

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();

      // Load open competitions
      const { data: compsData } = await supabase
        .from('competitions')
        .select('id, name, discipline:comp_type, level, date_start, date_end, registration_deadline, venue, city, status, global_capacity:capacity, organizer, description:instance_notes, require_medical_cert, require_licence, contact_email, is_public')
        .eq('status', 'à venir')
        .eq('is_public', true)
        .order('date_start', { ascending: true });

      if (compsData && compsData.length > 0) {
        // Count enrollments per competition using athlete_competition_entries
        const compIds = compsData.map((c: any) => c.id);
        const { data: aceCounts } = await supabase
          .from('athlete_competition_entries')
          .select('competition_id')
          .in('competition_id', compIds);

        const countMap: Record<string, number> = {};
        (aceCounts || []).forEach((r: any) => {
          countMap[r.competition_id] = (countMap[r.competition_id] || 0) + 1;
        });

        setCompetitions(compsData.map((c: any) => ({ ...c, enrolled_count: countMap[c.id] || 0 })));
      } else {
        setCompetitions([]);
      }

      // Load categories
      const { data: catsData } = await supabase
        .from('competition_categories')
        .select('id, competition_id, name, gender, age_group, bracket_format:bracket_type, max_participants')
        .order('name', { ascending: true });

      if (catsData && catsData.length > 0) {
        // Count per category using athlete_competition_entries
        const catIds = catsData.map((c: any) => c.id);
        const { data: catCounts } = await supabase
          .from('athlete_competition_entries')
          .select('category_id')
          .in('category_id', catIds)
          .neq('entry_status', 'cancelled');

        const catCountMap: Record<string, number> = {};
        (catCounts || []).forEach((r: any) => {
          if (r.category_id) catCountMap[r.category_id] = (catCountMap[r.category_id] || 0) + 1;
        });

        setCategories(catsData.map((c: any) => ({ ...c, enrolled_count: catCountMap[c.id] || 0 })));
      } else {
        setCategories([]);
      }

      // Load athlete profile
      if (user) {
        const { data: athleteData } = await supabase
          .from('athletes')
          .select('id, full_name:name, tkd_code:license_no, club_name:clubs(name), belt, gender, date_of_birth')
          .eq('user_id', user.id)
          .maybeSingle();

        // Load license from license_registry via user email
        const { data: licenseData } = await supabase
          .from('license_registry')
          .select('license_number, license_status, valid_until')
          .eq('athlete_email', user.email ?? '')
          .order('issued_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const licenceActive = licenseData?.license_status === 'active';
        const licenceNotExpired = licenseData?.valid_until
          ? new Date(licenseData.valid_until) >= today
          : false;
        const licenceValid = licenceActive && licenceNotExpired;

        // ── Load medical cert from public_registrations ──────────────────
        const { data: pubRegData } = await supabase
          .from('public_registrations')
          .select('id, medical_cert_url, medical_cert_expiry, medical_cert_status')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        const certExpiry = pubRegData?.medical_cert_expiry ?? null;
        const certStatus = pubRegData?.medical_cert_status ?? 'missing';
        const certUrl = pubRegData?.medical_cert_url ?? null;
        const certValid =
          ['valid','verified','approved'].includes(certStatus) &&
          certUrl !== null &&
          certExpiry !== null &&
          new Date(certExpiry) >= today;

        if (athleteData) {
          setAthleteProfile({
            id: athleteData.id,
            full_name: athleteData.full_name,
            tkd_code: athleteData.tkd_code,
            club_name: (athleteData.club_name as any)?.name ?? null,
            belt: athleteData.belt,
            gender: athleteData.gender,
            date_of_birth: athleteData.date_of_birth,
            licence_valid: licenceValid,
            licence_status: licenseData?.license_status ?? null,
            licence_number: licenseData?.license_number ?? null,
            licence_expiry: licenseData?.valid_until ?? null,
            medical_cert_valid: certValid,
            medical_cert_url: certUrl,
            medical_cert_expiry: certExpiry,
            medical_cert_status: certStatus,
            public_registration_id: pubRegData?.id ?? null,
          });
        } else {
          setAthleteProfile(null);
        }
      } else {
        setAthleteProfile(null);
      }
    } catch {
      setCompetitions([]);
      setCategories([]);
    } finally {
      setLoading(false);
    }
  }, [user, profile]);

  useEffect(() => {
    if (!guardLoading && isAuthorized) {
      loadData();
    }
  }, [guardLoading, isAuthorized, loadData]);

  // ── Derived data ──────────────────────────────────────────────────────────

  const filteredComps = competitions.filter((c) => {
    const matchSearch = !searchQuery || c.name.toLowerCase().includes(searchQuery.toLowerCase()) || c.city.toLowerCase().includes(searchQuery.toLowerCase());
    const matchDisc = filterDiscipline === 'Toutes' || c.discipline === filterDiscipline;
    return matchSearch && matchDisc;
  });

  const compCategories = selectedComp
    ? categories.filter((cat) => cat.competition_id === selectedComp.id)
    : [];

  // ── Weight category calculation ───────────────────────────────────────────

  useEffect(() => {
    if (!athleteProfile?.date_of_birth || !selectedComp || measuredWeight === null) {
      setWeightSuggestion(null);
      return;
    }
    const suggestion = suggestCategory(
      athleteProfile.date_of_birth,
      athleteProfile.gender ?? 'M',
      measuredWeight,
      selectedComp.date_start,
      compCategories
    );
    setWeightSuggestion(suggestion);
    // Auto-apply if not in override mode and no category selected yet
    if (suggestion?.matchedCategory && !weightOverrideActive && !selectedCategory) {
      setSelectedCategory(suggestion.matchedCategory);
    }
  }, [measuredWeight, athleteProfile, selectedComp, weightOverrideActive]);

  // Reset weight state when competition changes
  useEffect(() => {
    setMeasuredWeight(null);
    setWeightSuggestion(null);
    setWeightOverrideActive(false);
  }, [selectedComp?.id]);

  // ── Capacity validation ───────────────────────────────────────────────────

  function isCategoryFull(cat: EventCategory): boolean {
    return cat.enrolled_count >= cat.max_participants;
  }

  function isCompFull(comp: Competition): boolean {
    return comp.enrolled_count >= comp.global_capacity;
  }

  function getCapacityWarning(cat: EventCategory): string | null {
    const pct = capacityPercent(cat.enrolled_count, cat.max_participants);
    const remaining = cat.max_participants - cat.enrolled_count;
    if (remaining <= 0) return 'Cette catégorie est complète.';
    if (pct >= 90) return `Attention : seulement ${remaining} place${remaining > 1 ? 's' : ''} restante${remaining > 1 ? 's' : ''} !`;
    return null;
  }

  // ── Athlete profile block reason ──────────────────────────────────────────

  function getAthleteProfileBlockReason(): string | null {
    if (!athleteProfile) {
      return "Aucun profil athlète n'est associé à votre compte. Créez votre profil athlète avant de vous inscrire à une compétition.";
    }
    return null;
  }

  // ── License validation ────────────────────────────────────────────────────

  function getLicenceBlockReason(comp: Competition): string | null {
    if (!comp.require_licence) return null;
    if (!athleteProfile) return null;
    if (!athleteProfile.licence_status) {
      return 'Aucune licence fédérale trouvée. Veuillez compléter votre inscription fédérale avant de vous inscrire à une compétition.';
    }
    if (athleteProfile.licence_status !== 'active') {
      const statusLabels: Record<string, string> = {
        suspended: 'suspendue',
        expired: 'expirée',
        revoked: 'révoquée',
      };
      const label = statusLabels[athleteProfile.licence_status] ?? athleteProfile.licence_status;
      return `Votre licence fédérale est ${label}. Vous ne pouvez pas vous inscrire à une compétition avec une licence inactive.`;
    }
    if (athleteProfile.licence_expiry) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      if (new Date(athleteProfile.licence_expiry) < today) {
        return `Votre licence fédérale a expiré le ${new Date(athleteProfile.licence_expiry).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}. Veuillez renouveler votre licence avant de vous inscrire.`;
      }
    }
    return null;
  }

  // ── Medical cert block reason ─────────────────────────────────────────────

  function getMedicalCertBlockReason(comp: Competition): string | null {
    if (!comp.require_medical_cert) return null;
    if (!athleteProfile) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    if (!athleteProfile.medical_cert_url || athleteProfile.medical_cert_status === 'missing') {
      return 'Aucun certificat médical trouvé. Veuillez téléverser votre certificat médical avant de vous inscrire à cette compétition.';
    }
    if (athleteProfile.medical_cert_expiry && new Date(athleteProfile.medical_cert_expiry) < today) {
      return `Votre certificat médical a expiré le ${new Date(athleteProfile.medical_cert_expiry).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}. Veuillez renouveler votre certificat avant de vous inscrire.`;
    }
    if (!athleteProfile.medical_cert_valid) {
      return 'Votre certificat médical n\'est pas valide. Veuillez téléverser un certificat médical valide.';
    }
    return null;
  }

  // ── Upload medical certificate ────────────────────────────────────────────

  async function handleUploadMedicalCert() {
    if (!medicalCertFile || !medicalCertExpiry || !user) return;
    setCertUploadError(null);
    setUploadingCert(true);
    try {
      const supabase = createClient();
      const certUrl = (await uploadRegistrationDocument(supabase, 'athlete-certificates', `medical-certs/${user.id}`, medicalCertFile)).reference;
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const isExpired = new Date(medicalCertExpiry) < today;
      const newStatus = isExpired ? 'expired' : 'pending';

      // Update public_registrations if record exists, otherwise insert
      if (athleteProfile?.public_registration_id) {
        const { error } = await supabase
          .from('public_registrations')
          .update({
            medical_cert_url: certUrl,
            medical_cert_expiry: medicalCertExpiry,
            medical_cert_status: newStatus,
          })
          .eq('id', athleteProfile.public_registration_id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('public_registrations')
          .insert({
            user_id: user.id,
            full_name: athleteProfile?.full_name ?? '',
            email: user.email ?? '',
            medical_cert_url: certUrl,
            medical_cert_expiry: medicalCertExpiry,
            medical_cert_status: newStatus,
          });
        if (error) throw error;
      }

      setMedicalCertFile(null);
      setMedicalCertExpiry('');
      await loadData();
      showToast('Certificat médical téléversé avec succès !', 'success');
    } catch (err: any) {
      setCertUploadError(err?.message ?? 'Erreur lors du téléversement');
    } finally {
      setUploadingCert(false);
    }
  }

  // ── Fee calculation ───────────────────────────────────────────────────────

  function calculateFees(cat: EventCategory): { base: number; total: number; breakdown: { label: string; amount: number }[] } {
    const base = cat.entry_fee;
    const federalLevy = Math.round(base * 0.1); // 10% federal levy
    const total = base + federalLevy;
    return {
      base,
      total,
      breakdown: [
        { label: 'Frais d\'inscription', amount: base },
        { label: 'Prélèvement fédéral (10%)', amount: federalLevy },
      ],
    };
  }

  // ── Enrollment submission ─────────────────────────────────────────────────

  async function handleEnroll() {
    if (!athleteProfile) {
      showToast("Aucun profil athlète n'est associé à votre compte. Créez votre profil athlète avant de vous inscrire.", 'error');
      return;
    }
    if (!selectedComp || !selectedCategory) return;
    setSubmitting(true);
    try {
      const supabase = createClient();
      const fees = calculateFees(selectedCategory);
      const totalFee = Number.isFinite(fees.total) ? fees.total : 0;
      const notes = [
        totalFee > 0 ? `Frais: ${formatFCFA(totalFee)}` : null,
        measuredWeight !== null ? `Poids: ${measuredWeight} kg` : null,
        weightOverrideActive ? 'Dérogation catégorie poids' : null,
      ].filter(Boolean).join(' · ');

      const { data, error } = await supabase
        .from('athlete_competition_entries')
        .insert({
          athlete_id: athleteProfile.id,
          competition_id: selectedComp.id,
          competition_name: selectedComp.name,
          competition_type: selectedComp.discipline,
          discipline: selectedComp.discipline,
          competition_date: selectedComp.date_start,
          location: [selectedComp.city, selectedComp.venue].filter(Boolean).join(' — '),
          category_id: selectedCategory.id,
          category: selectedCategory.name,
          category_name: selectedCategory.name,
          weight_category: selectedCategory.name,
          entry_status: 'pending',
          admin_approval_status: 'pending',
          payment_status: 'unpaid',
          entry_fee: totalFee,
          fee_amount: totalFee,
          licence_valid: athleteProfile.licence_valid,
          medical_cert_valid: athleteProfile.medical_cert_valid,
          medical_cert_url: athleteProfile.medical_cert_url,
          medical_cert_expiry: athleteProfile.medical_cert_expiry,
          medical_cert_status: athleteProfile.medical_cert_status ?? 'pending',
          weigh_in_declared_weight: measuredWeight,
          submitted_by_role: profile?.role || 'athlete',
          submitted_by_user_id: user?.id ?? null,
          submitted_at: new Date().toISOString(),
          notes: notes || null,
          result: 'pending',
        })
        .select('id')
        .single();

      if (error) throw error;

      setEnrollmentId(data?.id ?? 'ENR-' + Date.now());
      setStep('success');
      showToast('Inscription soumise avec succès !', 'success');
    } catch {
      showToast('Erreur lors de l\'inscription. Veuillez réessayer.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  // ── Guard ─────────────────────────────────────────────────────────────────

  if (guardLoading || loading) {
    return (
      <div className="min-h-screen bg-navy-50">
        <TopBar />
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="flex flex-col items-center gap-3">
            <Loader2 className="w-8 h-8 text-primary-500 animate-spin" />
            <p className="text-navy-500 text-sm font-500">Chargement des compétitions…</p>
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthorized) return null;

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <CompetitionWorkflowBanner
        currentStep="enrollment"
        showNextStep={step === 'success'}
        nextStepHref="/staff-mobile-money-validation"
        nextStepLabel="Étape suivante : Validation Staff"
      />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <main id="main-content" className="max-w-4xl mx-auto px-4 py-8">

        {/* ── Header ───────────────────────────────────────────────────────── */}
        <div className="mb-6">
          <Link
            href="/athlete-competition-dashboard"
            className="inline-flex items-center gap-1.5 text-sm text-navy-500 hover:text-primary-600 font-500 mb-4 transition-colors"
          >
            <ArrowLeft size={14} />
            Retour à mon espace compétition
          </Link>
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-800 text-navy-900 tracking-tight">Inscription aux compétitions</h1>
              <p className="text-navy-500 text-sm mt-1">Sélectionnez une compétition et une catégorie pour vous inscrire</p>
            </div>
            {athleteProfile && (
              <div className="hidden sm:flex items-center gap-2 px-3 py-2 bg-white rounded-xl border border-navy-200 shadow-sm shrink-0">
                <div className="w-8 h-8 rounded-full bg-primary-100 flex items-center justify-center">
                  <User size={14} className="text-primary-600" />
                </div>
                <div>
                  <p className="text-xs font-700 text-navy-800">{athleteProfile.full_name}</p>
                  {athleteProfile.tkd_code && (
                    <p className="text-[10px] text-navy-400 font-500">{athleteProfile.tkd_code}</p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ── Missing athlete profile banner ──────────────────────────────── */}
        {!athleteProfile && step !== 'success' && (
          <div className="mb-6 bg-amber-50 border border-amber-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-700 text-amber-900">Profil athlète requis pour s'inscrire</p>
                <p className="text-xs text-amber-800 mt-0.5">
                  Aucun profil athlète n'est associé à votre compte. Créez votre profil athlète avant de vous inscrire à une compétition.
                </p>
              </div>
            </div>
            <Link
              href="/athlete-registration-profile"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-amber-600 text-white rounded-xl text-xs font-700 hover:bg-amber-700 transition-colors shrink-0"
            >
              Créer mon profil athlète
              <ChevronRight size={14} />
            </Link>
          </div>
        )}

        {/* ── Step Indicator ───────────────────────────────────────────────── */}
        {step !== 'success' && <StepIndicator step={step} />}

        {/* ════════════════════════════════════════════════════════════════════
            STEP 1 — BROWSE COMPETITIONS
        ════════════════════════════════════════════════════════════════════ */}
        {step === 'browse' && (
          <div className="space-y-4">
            {/* Filters */}
            <div className="bg-white rounded-2xl border border-navy-200 shadow-sm p-4 flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                <input
                  type="text"
                  placeholder="Rechercher une compétition, ville…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-4 py-2.5 text-sm border border-navy-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 bg-navy-50 text-navy-800 placeholder-navy-400"
                />
              </div>
              <div className="flex items-center gap-2">
                <Filter size={14} className="text-navy-400 shrink-0" />
                <select
                  value={filterDiscipline}
                  onChange={(e) => setFilterDiscipline(e.target.value as Discipline | 'Toutes')}
                  className="text-sm border border-navy-200 rounded-xl px-3 py-2.5 bg-navy-50 text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 font-500"
                >
                  <option value="Toutes">Toutes disciplines</option>
                  <option value="Kyorugi">Kyorugi</option>
                  <option value="Poomsae">Poomsae</option>
                  <option value="Casse">Casse</option>
                </select>
              </div>
            </div>

            {/* Competition cards */}
            {filteredComps.length === 0 ? (
              <div className="bg-white rounded-2xl border border-navy-200 p-12 text-center">
                <Trophy className="w-10 h-10 text-navy-300 mx-auto mb-3" />
                <p className="text-navy-600 font-600">Aucune compétition disponible</p>
                <p className="text-navy-400 text-sm mt-1">Modifiez vos filtres ou revenez plus tard.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredComps.map((comp) => {
                  const disc = comp.discipline as Discipline;
                  const discStyle = DISCIPLINE_COLORS[disc] ?? { bg: 'bg-gray-50', text: 'text-gray-700', border: 'border-gray-200' };
                  const statusCfg = STATUS_CONFIG[comp.status] ?? STATUS_CONFIG.open;
                  const full = isCompFull(comp);
                  const pct = capacityPercent(comp.enrolled_count, comp.global_capacity);
                  const isExpanded = expandedComp === comp.id;
                  const compCats = categories.filter((c) => c.competition_id === comp.id);

                  return (
                    <div
                      key={comp.id}
                      className={`bg-white rounded-2xl border shadow-sm overflow-hidden transition-all ${
                        full ? 'border-navy-200 opacity-75' : 'border-navy-200 hover:border-primary-300 hover:shadow-md'
                      }`}
                    >
                      {/* Card header */}
                      <div className="p-5">
                        <div className="flex items-start justify-between gap-3 mb-3">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-700 border ${discStyle.bg} ${discStyle.text} ${discStyle.border}`}>
                                {DISCIPLINE_ICONS[disc]}
                                {comp.discipline}
                              </span>
                              <span className="text-xs font-500 text-navy-400 bg-navy-50 px-2 py-0.5 rounded-lg border border-navy-100">
                                {comp.level}
                              </span>
                              <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg text-xs font-600 ${statusCfg.bg} ${statusCfg.text}`}>
                                <span className={`w-1.5 h-1.5 rounded-full ${statusCfg.dot}`} />
                                {statusCfg.label}
                              </span>
                            </div>
                            <h3 className="text-base font-800 text-navy-900 leading-tight">{comp.name}</h3>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-3 text-xs text-navy-600">
                          <div className="flex items-center gap-1.5">
                            <Calendar size={12} className="text-navy-400 shrink-0" />
                            <span>{formatDate(comp.date_start)}</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <MapPin size={12} className="text-navy-400 shrink-0" />
                            <span className="truncate">{comp.city} — {comp.venue}</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Clock size={12} className="text-navy-400 shrink-0" />
                            <span>Clôture : {formatDate(comp.registration_deadline)}</span>
                          </div>
                        </div>

                        <CapacityBar enrolled={comp.enrolled_count} max={comp.global_capacity} />

                        {comp.description && (
                          <p className="text-xs text-navy-500 mt-2 line-clamp-2">{comp.description}</p>
                        )}
                      </div>

                      {/* Requirements strip */}
                      <div className="px-5 py-2.5 bg-navy-50/60 border-t border-navy-100 flex items-center gap-4 flex-wrap">
                        {comp.require_licence && (
                          <span className="flex items-center gap-1 text-xs text-navy-600 font-500">
                            <Shield size={11} className="text-primary-500" />
                            Licence requise
                          </span>
                        )}
                        {comp.require_medical_cert && (
                          <span className="flex items-center gap-1 text-xs text-navy-600 font-500">
                            <FileText size={11} className="text-primary-500" />
                            Certificat médical requis
                          </span>
                        )}
                        <span className="flex items-center gap-1 text-xs text-navy-600 font-500">
                          <Tag size={11} className="text-primary-500" />
                          {compCats.length} catégorie{compCats.length > 1 ? 's' : ''}
                        </span>
                        <button
                          onClick={() => setExpandedComp(isExpanded ? null : comp.id)}
                          className="ml-auto flex items-center gap-1 text-xs text-primary-600 font-600 hover:text-primary-700 transition-colors"
                        >
                          {isExpanded ? 'Masquer' : 'Voir les catégories'}
                          <ChevronDown size={12} className={`transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                        </button>
                      </div>

                      {/* Expanded categories preview */}
                      {isExpanded && (
                        <div className="px-5 py-3 border-t border-navy-100 space-y-2">
                          {compCats.length === 0 ? (
                            <p className="text-xs text-navy-400 italic">Aucune catégorie configurée.</p>
                          ) : (
                            compCats.map((cat) => {
                              const catFull = isCategoryFull(cat);
                              const catPct = capacityPercent(cat.enrolled_count, cat.max_participants);
                              return (
                                <div key={cat.id} className={`flex items-center justify-between gap-3 p-2.5 rounded-xl border text-xs ${catFull ? 'bg-gray-50 border-gray-200 opacity-60' : 'bg-white border-navy-100 hover:border-primary-200'}`}>
                                  <div className="flex-1 min-w-0">
                                    <p className="font-700 text-navy-800 truncate">{cat.name}</p>
                                    <p className="text-navy-400 mt-0.5">{cat.age_group} · {cat.bracket_format}</p>
                                  </div>
                                  <div className="text-right shrink-0">
                                    <p className={`font-700 ${capacityTextColor(catPct)}`}>{cat.enrolled_count}/{cat.max_participants}</p>
                                    <p className="text-navy-600 font-600">{formatFCFA(cat.entry_fee)}</p>
                                  </div>
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}

                      {/* CTA */}
                      <div className="px-5 py-3 border-t border-navy-100">
                        {(() => {
                          const profileBlock = getAthleteProfileBlockReason();
                          const licenceBlock = getLicenceBlockReason(comp);
                          const certBlock = getMedicalCertBlockReason(comp);
                          const blockReason = profileBlock ?? licenceBlock ?? certBlock;
                          if (blockReason) {
                            return (
                              <div className="space-y-2">
                                <div className="flex items-start gap-2 p-2.5 bg-red-50 rounded-xl border border-red-200">
                                  <AlertCircle size={13} className="text-red-500 shrink-0 mt-0.5" />
                                  <div className="flex-1 min-w-0">
                                    <p className="text-xs text-red-700 font-500">{blockReason}</p>
                                    {profileBlock && (
                                      <Link
                                        href="/athlete-registration-profile"
                                        className="inline-flex items-center gap-1 mt-1.5 text-xs font-700 text-red-800 underline hover:text-red-900"
                                      >
                                        Créer mon profil athlète <ChevronRight size={12} />
                                      </Link>
                                    )}
                                  </div>
                                </div>
                                <button
                                  disabled
                                  className="w-full py-2.5 rounded-xl text-sm font-700 bg-navy-100 text-navy-400 cursor-not-allowed flex items-center justify-center gap-2"
                                >
                                  <XCircle size={14} /> Inscription bloquée
                                </button>
                              </div>
                            );
                          }
                          return (
                            <button
                              disabled={full}
                              onClick={() => {
                                setSelectedComp(comp);
                                setStep('select-category');
                              }}
                              className={`w-full py-2.5 rounded-xl text-sm font-700 transition-all flex items-center justify-center gap-2 ${
                                full
                                  ? 'bg-navy-100 text-navy-400 cursor-not-allowed' :'gradient-orange text-white hover:opacity-90 shadow-sm hover:shadow-md'
                              }`}
                            >
                              {full ? (
                                <><XCircle size={14} /> Complet</>
                              ) : (
                                <>S'inscrire à cette compétition <ChevronRight size={14} /></>
                              )}
                            </button>
                          );
                        })()}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ════════════════════════════════════════════════════════════════════
            STEP 2 — SELECT CATEGORY
        ════════════════════════════════════════════════════════════════════ */}
        {step === 'select-category' && selectedComp && (
          <div className="space-y-4">
            <button
              onClick={() => { setStep('browse'); setSelectedComp(null); }}
              className="flex items-center gap-1.5 text-sm text-navy-500 hover:text-primary-600 font-500 transition-colors"
            >
              <ArrowLeft size={14} /> Retour aux compétitions
            </button>

            {/* Competition summary */}
            <div className="bg-white rounded-2xl border border-navy-200 shadow-sm p-5">
              <div className="flex items-start gap-3">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${DISCIPLINE_COLORS[selectedComp.discipline as Discipline]?.bg ?? 'bg-gray-50'}`}>
                  {DISCIPLINE_ICONS[selectedComp.discipline as Discipline]}
                </div>
                <div className="flex-1 min-w-0">
                  <h2 className="text-base font-800 text-navy-900">{selectedComp.name}</h2>
                  <div className="flex items-center gap-3 mt-1 text-xs text-navy-500 flex-wrap">
                    <span className="flex items-center gap-1"><Calendar size={11} /> {formatDate(selectedComp.date_start)}</span>
                    <span className="flex items-center gap-1"><MapPin size={11} /> {selectedComp.city}</span>
                    <span className="flex items-center gap-1"><Clock size={11} /> Clôture : {formatDate(selectedComp.registration_deadline)}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* ── Weight Category Panel (Kyorugi only, or always if DOB available) ── */}
            {athleteProfile?.date_of_birth && (
              <WeightCategoryPanel
                athleteProfile={athleteProfile}
                competitionDate={selectedComp.date_start}
                discipline={selectedComp.discipline as Discipline}
                availableCategories={compCategories}
                measuredWeight={measuredWeight}
                onWeightChange={(w) => setMeasuredWeight(w)}
                suggestion={weightSuggestion}
                overrideActive={weightOverrideActive}
                onOverrideToggle={() => {
                  setWeightOverrideActive((v) => !v);
                  if (!weightOverrideActive) setSelectedCategory(null);
                }}
                onApplySuggestion={(cat) => setSelectedCategory(cat)}
                selectedCategory={selectedCategory}
              />
            )}

            {/* Missing DOB warning */}
            {athleteProfile && !athleteProfile.date_of_birth && (
              <div className="flex items-start gap-2.5 p-3 bg-amber-50 rounded-xl border border-amber-200">
                <AlertTriangle size={14} className="text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-700 text-amber-800">Date de naissance manquante</p>
                  <p className="text-xs text-amber-700 mt-0.5">
                    Le calcul automatique de catégorie nécessite votre date de naissance. Mettez à jour votre profil ou sélectionnez manuellement une catégorie.
                  </p>
                </div>
              </div>
            )}

            {/* Category selection */}
            <div>
              <h3 className="text-sm font-700 text-navy-700 mb-3 flex items-center gap-2">
                <Users size={14} className="text-primary-500" />
                {weightOverrideActive ? (
                  <span className="flex items-center gap-1.5">
                    Sélection manuelle (correction staff)
                    <span className="text-[10px] font-600 px-1.5 py-0.5 bg-amber-100 text-amber-700 rounded-md">Override</span>
                  </span>
                ) : (
                  'Choisissez votre catégorie'
                )}
              </h3>

              {compCategories.length === 0 ? (
                <div className="bg-white rounded-2xl border border-navy-200 p-10 text-center">
                  <Info className="w-8 h-8 text-navy-300 mx-auto mb-2" />
                  <p className="text-navy-500 text-sm">Aucune catégorie disponible pour cette compétition.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {compCategories.map((cat) => {
                    const full = isCategoryFull(cat);
                    const warning = getCapacityWarning(cat);
                    const pct = capacityPercent(cat.enrolled_count, cat.max_participants);
                    const fees = calculateFees(cat);
                    const isSelected = selectedCategory?.id === cat.id;

                    return (
                      <button
                        key={cat.id}
                        disabled={full}
                        onClick={() => setSelectedCategory(cat)}
                        className={`w-full text-left p-4 rounded-2xl border-2 transition-all ${
                          full
                            ? 'border-navy-100 bg-navy-50 opacity-60 cursor-not-allowed'
                            : isSelected
                            ? 'border-primary-500 bg-primary-50 shadow-md shadow-primary-100'
                            : 'border-navy-200 bg-white hover:border-primary-300 hover:shadow-sm'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1">
                              <span className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-all ${isSelected ? 'border-primary-500 bg-primary-500' : 'border-navy-300'}`}>
                                {isSelected && <CheckCircle2 size={12} className="text-white" />}
                              </span>
                              <p className="font-800 text-navy-900 text-sm">{cat.name}</p>
                              {full && <span className="text-xs font-600 text-red-600 bg-red-50 px-2 py-0.5 rounded-lg">Complet</span>}
                            </div>
                            <div className="flex items-center gap-3 text-xs text-navy-500 ml-7 flex-wrap">
                              <span>{cat.age_group}</span>
                              <span>·</span>
                              <span>{cat.bracket_format}</span>
                              <span>·</span>
                              <span className={`font-600 ${cat.gender === 'M' ? 'text-blue-600' : cat.gender === 'F' ? 'text-pink-600' : 'text-violet-600'}`}>
                                {cat.gender === 'M' ? 'Masculin' : cat.gender === 'F' ? 'Féminin' : 'Mixte'}
                              </span>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-base font-800 text-primary-700">{formatFCFA(fees.total)}</p>
                            <p className="text-[10px] text-navy-400 font-500">frais inclus</p>
                          </div>
                        </div>

                        <div className="mt-3 ml-7">
                          <CapacityBar enrolled={cat.enrolled_count} max={cat.max_participants} />
                        </div>

                        {warning && !full && (
                          <div className="mt-2 ml-7 flex items-center gap-1.5 text-xs text-amber-700 bg-amber-50 px-2.5 py-1.5 rounded-lg border border-amber-200">
                            <AlertTriangle size={11} />
                            {warning}
                          </div>
                        )}

                        {/* Fee breakdown on selection */}
                        {isSelected && (
                          <div className="mt-3 ml-7 bg-white rounded-xl border border-primary-200 p-3 space-y-1.5">
                            <p className="text-xs font-700 text-navy-700 mb-2">Détail des frais</p>
                            {fees.breakdown.map((item) => (
                              <div key={item.label} className="flex items-center justify-between text-xs">
                                <span className="text-navy-500">{item.label}</span>
                                <span className="font-600 text-navy-700">{formatFCFA(item.amount)}</span>
                              </div>
                            ))}
                            <div className="border-t border-primary-100 pt-1.5 flex items-center justify-between text-sm">
                              <span className="font-700 text-navy-800">Total à payer</span>
                              <span className="font-800 text-primary-700">{formatFCFA(fees.total)}</span>
                            </div>
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {(() => {
              const profileBlock = getAthleteProfileBlockReason();
              const licenceBlock = selectedComp ? getLicenceBlockReason(selectedComp) : null;
              const certBlock = selectedComp ? getMedicalCertBlockReason(selectedComp) : null;
              const blockReason = profileBlock ?? licenceBlock ?? certBlock;
              if (blockReason) {
                return (
                  <div className="space-y-2">
                    <div className="flex items-start gap-2 p-3 bg-red-50 rounded-xl border border-red-200">
                      <AlertCircle size={14} className="text-red-500 shrink-0 mt-0.5" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm text-red-700 font-500">{blockReason}</p>
                        {profileBlock && (
                          <Link
                            href="/athlete-registration-profile"
                            className="inline-flex items-center gap-1 mt-1.5 text-xs font-700 text-red-800 underline hover:text-red-900"
                          >
                            Créer mon profil athlète <ChevronRight size={12} />
                          </Link>
                        )}
                      </div>
                    </div>
                    <button
                      disabled
                      className="w-full py-3 rounded-xl text-sm font-700 bg-navy-100 text-navy-400 cursor-not-allowed flex items-center justify-center gap-2"
                    >
                      <XCircle size={14} /> Inscription bloquée
                    </button>
                  </div>
                );
              }
              return (
                <button
                  disabled={!selectedCategory}
                  onClick={() => setStep('review')}
                  className={`w-full py-3 rounded-xl text-sm font-700 transition-all flex items-center justify-center gap-2 ${
                    selectedCategory
                      ? 'gradient-orange text-white hover:opacity-90 shadow-sm hover:shadow-md'
                      : 'bg-navy-100 text-navy-400 cursor-not-allowed'
                  }`}
                >
                  Continuer vers le récapitulatif <ChevronRight size={14} />
                </button>
              );
            })()}
          </div>
        )}

        {/* ════════════════════════════════════════════════════════════════════
            STEP 3 — REVIEW
        ════════════════════════════════════════════════════════════════════ */}
        {step === 'review' && selectedComp && selectedCategory && (
          <div className="space-y-4">
            <button
              onClick={() => setStep('select-category')}
              className="flex items-center gap-1.5 text-sm text-navy-500 hover:text-primary-600 font-500 transition-colors"
            >
              <ArrowLeft size={14} /> Modifier la catégorie
            </button>

            <div className="bg-white rounded-2xl border border-navy-200 shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-navy-100 bg-navy-50/50">
                <h2 className="text-sm font-800 text-navy-800 flex items-center gap-2">
                  <FileText size={14} className="text-primary-500" />
                  Récapitulatif de l'inscription
                </h2>
              </div>

              <div className="p-5 space-y-5">
                {/* Athlete */}
                {athleteProfile && (
                  <div>
                    <p className="text-xs font-700 text-navy-500 uppercase tracking-wider mb-2">Athlète</p>
                    <div className="flex items-center gap-3 p-3 bg-navy-50 rounded-xl border border-navy-100">
                      <div className="w-9 h-9 rounded-full bg-primary-100 flex items-center justify-center shrink-0">
                        <User size={14} className="text-primary-600" />
                      </div>
                      <div>
                        <p className="text-sm font-700 text-navy-800">{athleteProfile.full_name}</p>
                        <div className="flex items-center gap-3 text-xs text-navy-500 mt-0.5 flex-wrap">
                          {athleteProfile.tkd_code && <span className="flex items-center gap-1"><Hash size={10} />{athleteProfile.tkd_code}</span>}
                          {athleteProfile.club_name && <span className="flex items-center gap-1"><Building2 size={10} />{athleteProfile.club_name}</span>}
                          {athleteProfile.belt && <span className="flex items-center gap-1"><Shield size={10} />{athleteProfile.belt}</span>}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Competition */}
                <div>
                  <p className="text-xs font-700 text-navy-500 uppercase tracking-wider mb-2">Compétition</p>
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between gap-2">
                      <span className="text-navy-500">Nom</span>
                      <span className="font-700 text-navy-800 text-right">{selectedComp.name}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-navy-500">Discipline</span>
                      <span className="font-600 text-navy-700">{selectedComp.discipline}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-navy-500">Date</span>
                      <span className="font-600 text-navy-700">{formatDate(selectedComp.date_start)}{selectedComp.date_end !== selectedComp.date_start ? ` – ${formatDate(selectedComp.date_end)}` : ''}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-navy-500">Lieu</span>
                      <span className="font-600 text-navy-700">{selectedComp.venue}, {selectedComp.city}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-navy-500">Clôture inscriptions</span>
                      <span className="font-600 text-amber-700">{formatDate(selectedComp.registration_deadline)}</span>
                    </div>
                  </div>
                </div>

                <div className="border-t border-navy-100" />

                {/* Category */}
                <div>
                  <p className="text-xs font-700 text-navy-500 uppercase tracking-wider mb-2">Catégorie sélectionnée</p>
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between gap-2">
                      <span className="text-navy-500">Catégorie</span>
                      <span className="font-700 text-navy-800">{selectedCategory.name}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-navy-500">Format</span>
                      <span className="font-600 text-navy-700">{selectedCategory.bracket_format}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-navy-500">Places restantes</span>
                      <span className={`font-700 ${capacityTextColor(capacityPercent(selectedCategory.enrolled_count, selectedCategory.max_participants))}`}>
                        {selectedCategory.max_participants - selectedCategory.enrolled_count} / {selectedCategory.max_participants}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="border-t border-navy-100" />

                {/* Fee breakdown */}
                <div>
                  <p className="text-xs font-700 text-navy-500 uppercase tracking-wider mb-2">Frais d'inscription</p>
                  {(() => {
                    const fees = calculateFees(selectedCategory);
                    return (
                      <div className="bg-navy-50 rounded-xl border border-navy-100 p-3 space-y-2">
                        {fees.breakdown.map((item) => (
                          <div key={item.label} className="flex items-center justify-between text-sm">
                            <span className="text-navy-600">{item.label}</span>
                            <span className="font-600 text-navy-700">{formatFCFA(item.amount)}</span>
                          </div>
                        ))}
                        <div className="border-t border-navy-200 pt-2 flex items-center justify-between">
                          <span className="font-800 text-navy-900">Total</span>
                          <span className="font-800 text-lg text-primary-700">{formatFCFA(fees.total)}</span>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Requirements check */}
                {(selectedComp.require_licence || selectedComp.require_medical_cert) && (
                  <div>
                    <p className="text-xs font-700 text-navy-500 uppercase tracking-wider mb-2">Documents requis</p>
                    <div className="space-y-2">
                      {selectedComp.require_licence && (
                        <div className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-sm ${athleteProfile?.licence_valid ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'}`}>
                          {athleteProfile?.licence_valid ? <CheckCircle2 size={14} className="text-green-600 shrink-0" /> : <AlertCircle size={14} className="text-red-500 shrink-0" />}
                          <div className="flex-1 min-w-0">
                            <span className={`font-600 ${athleteProfile?.licence_valid ? 'text-green-700' : 'text-red-700'}`}>
                              Licence fédérale {athleteProfile?.licence_valid ? '— Valide' : '— Non valide ou manquante'}
                            </span>
                            {athleteProfile?.licence_number && (
                              <p className="text-xs text-navy-500 mt-0.5">N° {athleteProfile.licence_number}{athleteProfile.licence_expiry ? ` · Expire le ${new Date(athleteProfile.licence_expiry).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}` : ''}</p>
                            )}
                            <DocumentExpiryNotice date={athleteProfile?.licence_expiry}/>
                            {!athleteProfile?.licence_valid && athleteProfile?.licence_status && athleteProfile.licence_status !== 'active' && (
                              <p className="text-xs text-red-600 mt-0.5">Statut : {athleteProfile.licence_status}</p>
                            )}
                          </div>
                        </div>
                      )}
                      {selectedComp.require_medical_cert && (
                        <div className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-sm ${athleteProfile?.medical_cert_valid ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'}`}>
                          {athleteProfile?.medical_cert_valid ? <CheckCircle2 size={14} className="text-green-600 shrink-0 mt-0.5" /> : <AlertCircle size={14} className="text-red-500 shrink-0 mt-0.5" />}
                          <div className="flex-1 min-w-0">
                            <span className={`font-600 ${athleteProfile?.medical_cert_valid ? 'text-green-700' : 'text-red-700'}`}>
                              Certificat médical {athleteProfile?.medical_cert_valid ? '— Valide' : '— Non valide ou manquant'}
                            </span>
                            {athleteProfile?.medical_cert_expiry && (
                              <p className="text-xs text-navy-500 mt-0.5">
                                Expire le {new Date(athleteProfile.medical_cert_expiry).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}
                              </p>
                            )}
                            <DocumentExpiryNotice date={athleteProfile?.medical_cert_expiry}/>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* ── Medical cert upload panel (shown when cert missing/expired) ── */}
                    {selectedComp.require_medical_cert && !athleteProfile?.medical_cert_valid && (
                      <div className="mt-3 p-4 bg-amber-50 rounded-xl border border-amber-200 space-y-3">
                        <div className="flex items-center gap-2">
                          <Upload size={14} className="text-amber-600 shrink-0" />
                          <p className="text-sm font-700 text-amber-800">Téléverser votre certificat médical</p>
                        </div>
                        <p className="text-xs text-amber-700">
                          Un certificat médical valide est requis pour cette compétition. Téléversez-le maintenant pour débloquer votre inscription.
                        </p>

                        {/* File input */}
                        <div>
                          <label className="block text-xs font-600 text-navy-700 mb-1.5">
                            Fichier (PDF, JPG, PNG — max 10 Mo)
                          </label>
                          <div className="flex items-center gap-2">
                            <label className="flex-1 flex items-center gap-2 px-3 py-2.5 rounded-xl border border-navy-200 bg-white cursor-pointer hover:border-primary-300 transition-colors text-sm text-navy-600">
                              <Upload size={13} className="text-navy-400 shrink-0" />
                              <span className="truncate">{medicalCertFile ? medicalCertFile.name : 'Choisir un fichier…'}</span>
                              <input
                                type="file"
                                accept=".pdf,.jpg,.jpeg,.png,.webp"
                                className="hidden"
                                onChange={(e) => setMedicalCertFile(e.target.files?.[0] ?? null)}
                              />
                            </label>
                            {medicalCertFile && (
                              <button
                                onClick={() => setMedicalCertFile(null)}
                                className="p-2 rounded-lg border border-navy-200 text-navy-400 hover:text-red-500 hover:border-red-200 transition-colors"
                              >
                                <X size={13} />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Expiry date */}
                        <div>
                          <label className="block text-xs font-600 text-navy-700 mb-1.5">
                            Date d'expiration du certificat <span className="text-red-500">*</span>
                          </label>
                          <input
                            type="date"
                            value={medicalCertExpiry}
                            onChange={(e) => setMedicalCertExpiry(e.target.value)}
                            min={new Date().toISOString().split('T')[0]}
                            className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 bg-white"
                          />
                        </div>

                        {certUploadError && (
                          <div className="flex items-center gap-2 p-2.5 bg-red-50 rounded-xl border border-red-200">
                            <AlertCircle size={12} className="text-red-500 shrink-0" />
                            <p className="text-xs text-red-700">{certUploadError}</p>
                          </div>
                        )}

                        <button
                          disabled={!medicalCertFile || !medicalCertExpiry || uploadingCert}
                          onClick={handleUploadMedicalCert}
                          className={`w-full py-2.5 rounded-xl text-sm font-700 flex items-center justify-center gap-2 transition-all ${
                            medicalCertFile && medicalCertExpiry && !uploadingCert
                              ? 'bg-primary-600 text-white hover:bg-primary-700 shadow-sm'
                              : 'bg-navy-100 text-navy-400 cursor-not-allowed'
                          }`}
                        >
                          {uploadingCert ? (
                            <><Loader2 size={14} className="animate-spin" /> Téléversement…</>
                          ) : (
                            <><Upload size={14} /> Téléverser le certificat</>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {(() => {
              const profileBlock = getAthleteProfileBlockReason();
              const licenceBlock = selectedComp ? getLicenceBlockReason(selectedComp) : null;
              const certBlock = selectedComp ? getMedicalCertBlockReason(selectedComp) : null;
              const blockReason = profileBlock ?? licenceBlock ?? certBlock;
              if (blockReason) {
                return (
                  <div className="space-y-2">
                    <div className="flex items-start gap-2 p-3 bg-red-50 rounded-xl border border-red-200">
                      <AlertCircle size={14} className="text-red-500 shrink-0 mt-0.5" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm text-red-700 font-500">{blockReason}</p>
                        {profileBlock && (
                          <Link
                            href="/athlete-registration-profile"
                            className="inline-flex items-center gap-1 mt-1.5 text-xs font-700 text-red-800 underline hover:text-red-900"
                          >
                            Créer mon profil athlète <ChevronRight size={12} />
                          </Link>
                        )}
                      </div>
                    </div>
                    <button
                      disabled
                      className="w-full py-3 rounded-xl text-sm font-700 bg-navy-100 text-navy-400 cursor-not-allowed flex items-center justify-center gap-2"
                    >
                      <XCircle size={14} /> Inscription bloquée
                    </button>
                  </div>
                );
              }
              return (
                <button
                  onClick={() => setStep('confirm')}
                  className="w-full py-3 rounded-xl text-sm font-700 gradient-orange text-white hover:opacity-90 shadow-sm hover:shadow-md transition-all flex items-center justify-center gap-2"
                >
                  Procéder à la confirmation <ChevronRight size={14} />
                </button>
              );
            })()}
          </div>
        )}

        {/* ════════════════════════════════════════════════════════════════════
            STEP 4 — CONFIRM
        ════════════════════════════════════════════════════════════════════ */}
        {step === 'confirm' && selectedComp && selectedCategory && (
          <div className="space-y-4">
            <button
              onClick={() => setStep('review')}
              className="flex items-center gap-1.5 text-sm text-navy-500 hover:text-primary-600 font-500 transition-colors"
            >
              <ArrowLeft size={14} /> Retour au récapitulatif
            </button>

            <div className="bg-white rounded-2xl border border-navy-200 shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-navy-100 bg-gradient-to-r from-primary-50 to-white">
                <h2 className="text-sm font-800 text-navy-800 flex items-center gap-2">
                  <CreditCard size={14} className="text-primary-500" />
                  Confirmation de l'inscription
                </h2>
                <p className="text-xs text-navy-500 mt-0.5">Vérifiez les informations avant de valider</p>
              </div>

              <div className="p-5 space-y-4">
                {/* Summary pill */}
                <div className="flex items-center gap-3 p-4 bg-primary-50 rounded-xl border border-primary-200">
                  <Trophy size={20} className="text-primary-600 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-800 text-navy-900 truncate">{selectedComp.name}</p>
                    <p className="text-xs text-navy-600 mt-0.5">{selectedCategory.name} · {formatDate(selectedComp.date_start)}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-base font-800 text-primary-700">{formatFCFA(calculateFees(selectedCategory).total)}</p>
                  </div>
                </div>

                {/* Capacity re-check */}
                {(() => {
                  const warning = getCapacityWarning(selectedCategory);
                  if (!warning) return null;
                  return (
                    <div className="flex items-start gap-2.5 p-3 bg-amber-50 rounded-xl border border-amber-200">
                      <AlertTriangle size={14} className="text-amber-600 shrink-0 mt-0.5" />
                      <p className="text-xs text-amber-700 font-600">{warning}</p>
                    </div>
                  );
                })()}

                {/* Terms */}
                <label className="flex items-start gap-3 cursor-pointer group">
                  <div
                    onClick={() => setAgreedToTerms(!agreedToTerms)}
                    className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 mt-0.5 transition-all ${
                      agreedToTerms ? 'bg-primary-600 border-primary-600' : 'border-navy-300 group-hover:border-primary-400'
                    }`}
                  >
                    {agreedToTerms && <CheckCheck size={11} className="text-white" />}
                  </div>
                  <p className="text-xs text-navy-600 leading-relaxed">
                    Je confirme que les informations fournies sont exactes. Je m'engage à respecter le règlement de la compétition et à m'acquitter des frais d'inscription de{' '}
                    <span className="font-700 text-primary-700">{formatFCFA(calculateFees(selectedCategory).total)}</span>{' '}
                    selon les modalités de paiement de la fédération.
                  </p>
                </label>

                {/* Contact info */}
                {selectedComp.contact_email && (
                  <div className="flex items-center gap-2 text-xs text-navy-500 bg-navy-50 px-3 py-2 rounded-xl border border-navy-100">
                    <Info size={11} className="text-navy-400 shrink-0" />
                    Pour toute question : <a href={`mailto:${selectedComp.contact_email}`} className="text-primary-600 font-600 hover:underline">{selectedComp.contact_email}</a>
                  </div>
                )}
              </div>

              <div className="px-5 py-4 border-t border-navy-100 bg-navy-50/40">
                {(() => {
                  const profileBlock = getAthleteProfileBlockReason();
                  const licenceBlock = selectedComp ? getLicenceBlockReason(selectedComp) : null;
                  const certBlock = selectedComp ? getMedicalCertBlockReason(selectedComp) : null;
                  const blockReason = profileBlock ?? licenceBlock ?? certBlock;
                  if (blockReason) {
                    return (
                      <div className="space-y-2">
                        <div className="flex items-start gap-2 p-3 bg-red-50 rounded-xl border border-red-200">
                          <AlertCircle size={14} className="text-red-500 shrink-0 mt-0.5" />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm text-red-700 font-500">{blockReason}</p>
                            {profileBlock && (
                              <Link
                                href="/athlete-registration-profile"
                                className="inline-flex items-center gap-1 mt-1.5 text-xs font-700 text-red-800 underline hover:text-red-900"
                              >
                                Créer mon profil athlète <ChevronRight size={12} />
                              </Link>
                            )}
                          </div>
                        </div>
                        <button
                          disabled
                          className="w-full py-3 rounded-xl text-sm font-700 bg-navy-100 text-navy-400 cursor-not-allowed flex items-center justify-center gap-2"
                        >
                          <XCircle size={14} /> Inscription bloquée
                        </button>
                      </div>
                    );
                  }
                  return (
                    <button
                      disabled={!agreedToTerms || submitting || !athleteProfile}
                      onClick={handleEnroll}
                      className={`w-full py-3 rounded-xl text-sm font-700 transition-all flex items-center justify-center gap-2 ${
                        agreedToTerms && !submitting
                          ? 'gradient-orange text-white hover:opacity-90 shadow-sm hover:shadow-md'
                          : 'bg-navy-100 text-navy-400 cursor-not-allowed'
                      }`}
                    >
                      {submitting ? (
                        <><Loader2 size={14} className="animate-spin" /> Inscription en cours…</>
                      ) : (
                        <><CheckCircle2 size={14} /> Confirmer mon inscription</>
                      )}
                    </button>
                  );
                })()}
              </div>
            </div>
          </div>
        )}

        {/* ════════════════════════════════════════════════════════════════════
            STEP 5 — SUCCESS
        ════════════════════════════════════════════════════════════════════ */}
        {step === 'success' && selectedComp && selectedCategory && (
          <div className="space-y-4">
            {/* Success card */}
            <div className="bg-white rounded-2xl border border-green-200 shadow-sm overflow-hidden">
              <div className="px-5 py-8 text-center border-b border-green-100 bg-gradient-to-b from-green-50 to-white">
                <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-4">
                  <CheckCircle2 className="w-8 h-8 text-green-600" />
                </div>
                <h2 className="text-xl font-800 text-navy-900 mb-1">Inscription soumise !</h2>
                <p className="text-navy-500 text-sm">Votre demande d'inscription a été enregistrée avec succès.</p>
                {enrollmentId && (
                  <div className="mt-3 inline-flex items-center gap-2 px-3 py-1.5 bg-green-50 border border-green-200 rounded-xl">
                    <Hash size={12} className="text-green-600" />
                    <span className="text-xs font-700 text-green-700">Référence : {enrollmentId}</span>
                  </div>
                )}
              </div>

              {/* ── QR Code Section ── */}
              {enrollmentId && athleteProfile && (
                <div className="px-5 py-5 border-b border-navy-100 bg-gradient-to-b from-white to-navy-50">
                  <div className="flex items-center gap-2 mb-4">
                    <QrCode size={16} className="text-primary-600" />
                    <h3 className="text-sm font-700 text-navy-800">QR Code de Check-in</h3>
                    <span className="ml-auto text-xs text-navy-400 font-500">À présenter le jour J</span>
                  </div>
                  <div className="flex flex-col sm:flex-row items-center gap-5">
                    {/* QR Code */}
                    <div className="flex-shrink-0 p-3 bg-white rounded-xl border-2 border-primary-200 shadow-sm">
                      <QRCodeSVG
                        value={JSON.stringify({
                          id: enrollmentId,
                          license: athleteProfile.licence_number ?? athleteProfile.tkd_code ?? '',
                          athlete: athleteProfile.full_name,
                          competition_id: selectedComp.id,
                          competition: selectedComp.name,
                          category: selectedCategory.name,
                          discipline: selectedComp.discipline,
                          ts: new Date().toISOString(),
                        })}
                        size={140}
                        level="M"
                        includeMargin={false}
                        fgColor="#1e293b"
                      />
                    </div>
                    {/* Info */}
                    <div className="flex-1 space-y-2 text-left">
                      <p className="text-xs text-navy-500 leading-relaxed">
                        Ce QR code contient vos informations d'inscription. Présentez-le au staff lors du check-in le jour de la compétition pour une validation rapide.
                      </p>
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="w-20 text-navy-400 font-500 shrink-0">Athlète</span>
                          <span className="font-700 text-navy-800 truncate">{athleteProfile.full_name}</span>
                        </div>
                        {(athleteProfile.licence_number || athleteProfile.tkd_code) && (
                          <div className="flex items-center gap-2 text-xs">
                            <span className="w-20 text-navy-400 font-500 shrink-0">Licence</span>
                            <span className="font-700 text-navy-800 font-mono">{athleteProfile.licence_number ?? athleteProfile.tkd_code}</span>
                          </div>
                        )}
                        <div className="flex items-center gap-2 text-xs">
                          <span className="w-20 text-navy-400 font-500 shrink-0">Catégorie</span>
                          <span className="font-700 text-navy-800">{selectedCategory.name}</span>
                        </div>
                        <div className="flex items-center gap-2 text-xs">
                          <span className="w-20 text-navy-400 font-500 shrink-0">Référence</span>
                          <span className="font-700 text-primary-700 font-mono text-xs">{enrollmentId}</span>
                        </div>
                      </div>
                      <p className="text-xs text-amber-600 font-500 mt-2 flex items-start gap-1.5">
                        <AlertCircle size={12} className="shrink-0 mt-0.5" />
                        Faites une capture d'écran ou imprimez ce QR code pour l'avoir disponible hors ligne.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <div className="p-5 space-y-3">
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div className="p-3 bg-navy-50 rounded-xl border border-navy-100">
                    <p className="text-xs text-navy-400 font-500 mb-0.5">Compétition</p>
                    <p className="font-700 text-navy-800 text-xs leading-tight">{selectedComp.name}</p>
                  </div>
                  <div className="p-3 bg-navy-50 rounded-xl border border-navy-100">
                    <p className="text-xs text-navy-400 font-500 mb-0.5">Catégorie</p>
                    <p className="font-700 text-navy-800 text-xs leading-tight">{selectedCategory.name}</p>
                  </div>
                  <div className="p-3 bg-navy-50 rounded-xl border border-navy-100">
                    <p className="text-xs text-navy-400 font-500 mb-0.5">Date</p>
                    <p className="font-700 text-navy-800 text-xs">{formatDate(selectedComp.date_start)}</p>
                  </div>
                  <div className="p-3 bg-primary-50 rounded-xl border border-primary-200">
                    <p className="text-xs text-primary-500 font-500 mb-0.5">Montant dû</p>
                    <p className="font-800 text-primary-700 text-sm">{formatFCFA(calculateFees(selectedCategory).total)}</p>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 p-3 bg-amber-50 rounded-xl border border-amber-200">
                  <AlertCircle size={14} className="text-amber-600 shrink-0 mt-0.5" />
                  <p className="text-xs text-amber-700 font-500 leading-relaxed">
                    Votre inscription est en attente de validation. Le paiement des frais d'inscription devra être effectué avant le <strong>{formatDate(selectedComp.registration_deadline)}</strong> pour confirmer votre participation.
                  </p>
                </div>
              </div>

              <div className="px-5 py-4 border-t border-navy-100 flex flex-col sm:flex-row gap-3">
                <button
                  onClick={() => {
                    setStep('browse');
                    setSelectedComp(null);
                    setSelectedCategory(null);
                    setAgreedToTerms(false);
                    setEnrollmentId(null);
                  }}
                  className="flex-1 py-2.5 rounded-xl text-sm font-700 border border-navy-200 text-navy-700 hover:bg-navy-50 transition-all flex items-center justify-center gap-2"
                >
                  <RefreshCw size={13} /> Nouvelle inscription
                </button>
                <Link
                  href="/athlete-competition-dashboard"
                  className="flex-1 py-2.5 rounded-xl text-sm font-700 gradient-orange text-white hover:opacity-90 transition-all flex items-center justify-center gap-2 shadow-sm"
                >
                  <Trophy size={13} /> Mon espace compétition
                </Link>
              </div>
              {/* Workflow next step */}
              <div className="px-5 pb-4">
                <Link
                  href="/staff-mobile-money-validation"
                  className="w-full py-2.5 rounded-xl text-sm font-700 bg-slate-800 text-white hover:bg-slate-900 transition-all flex items-center justify-center gap-2 shadow-sm"
                >
                  <Shield size={13} /> Aller à la Validation Staff →
                </Link>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
