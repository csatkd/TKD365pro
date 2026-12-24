'use client';
import { formatCurrencyXOF } from '@/lib/countryProfile';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { alertCompetitionRegistrationConfirmation } from '@/lib/emailAlerts';
import { Trophy, Search, Calendar, MapPin, Clock, CheckCircle2, AlertCircle, Swords, Star, Layers, ChevronDown, ChevronUp, X, ArrowRight, Filter, Upload, FileText, CreditCard, Eye, RefreshCw, Loader2, Info, Hash, User, Mail, Award, Building2, Globe, ChevronRight, ReceiptText, ShieldCheck, XCircle, AlertTriangle,  } from 'lucide-react';


// ─── Types ────────────────────────────────────────────────────────────────────

type CompType = 'Kyorugi' | 'Poomsae' | 'Casse';
type CompStatus = 'à venir' | 'en cours' | 'terminée';
type EntryStatus = 'pending' | 'confirmed' | 'approved' | 'rejected' | 'cancelled';
type PaymentStatus = 'unpaid' | 'pending_verification' | 'paid' | 'refunded' | 'waived';
type ActiveTab = 'browse' | 'register' | 'track';

interface Competition {
  id: string;
  name: string;
  comp_type: CompType;
  status: CompStatus;
  date_start: string | null;
  date_end: string | null;
  date_display: string | null;
  city: string | null;
  venue: string | null;
  location: string | null;
  level: string | null;
  organizer: string | null;
  capacity: number;
  participants: number;
  categories: string[] | null;
  registration_deadline: string | null;
  entry_fee: number | null;
  published: boolean;
}

interface CompetitionCategory {
  id: string;
  competition_id: string;
  name: string;
  comp_type: string | null;
  gender: string | null;
  min_age: number | null;
  max_age: number | null;
  min_weight: number | null;
  max_weight: number | null;
}

interface RegistrationForm {
  competition_id: string;
  athlete_full_name: string;
  athlete_email: string;
  athlete_phone: string;
  athlete_license_no: string;
  athlete_birth_date: string;
  athlete_gender: string;
  athlete_belt_grade: string;
  athlete_weight: string;
  athlete_nationality: string;
  club_name: string;
  category_id: string;
  category_name: string;
  medical_cert_valid: boolean;
  licence_valid: boolean;
  notes: string;
  payment_method: string;
  payment_ref: string;
}

interface RegistrationEntry {
  id: string;
  competition_name: string;
  competition_type: string;
  date_start: string | null;
  city: string | null;
  athlete_full_name: string;
  athlete_email: string | null;
  category_name: string | null;
  entry_status: EntryStatus;
  payment_status: PaymentStatus;
  entry_fee: number | null;
  confirmation_code: string | null;
  confirmed_at: string | null;
  rejection_reason: string | null;
  created_at: string;
  document_urls: { name: string; url: string }[];
}

const BELT_GRADES = ['Blanche', 'Jaune', 'Orange', 'Verte', 'Bleue', 'Rouge', 'Noire 1er Dan', 'Noire 2e Dan', 'Noire 3e Dan', 'Noire 4e Dan+'];
const GENDERS = [{ value: 'M', label: 'Masculin' }, { value: 'F', label: 'Féminin' }];
const PAYMENT_METHODS = ['Virement bancaire', 'Espèces', 'Mobile Money', 'Chèque'];
const NATIONALITIES = ['CIV', 'TUN', 'ALG', 'MAR', 'EGY', 'LIB', 'JOR', 'SAU', 'UAE', 'FRA', 'Autre'];

const COMP_TYPE_COLORS: Record<CompType, string> = {
  Kyorugi: 'bg-red-100 text-red-700 border-red-200',
  Poomsae: 'bg-blue-100 text-blue-700 border-blue-200',
  Casse: 'bg-amber-100 text-amber-700 border-amber-200',
};

const COMP_TYPE_ICONS: Record<CompType, React.ReactNode> = {
  Kyorugi: <Swords className="w-3.5 h-3.5" />,
  Poomsae: <Star className="w-3.5 h-3.5" />,
  Casse: <Layers className="w-3.5 h-3.5" />,
};

const ENTRY_STATUS_CONFIG: Record<EntryStatus, { label: string; color: string; icon: React.ReactNode }> = {
  pending:   { label: 'En attente',  color: 'bg-amber-100 text-amber-700',  icon: <Clock className="w-3.5 h-3.5" /> },
  confirmed: { label: 'Confirmée',   color: 'bg-blue-100 text-blue-700',    icon: <CheckCircle2 className="w-3.5 h-3.5" /> },
  approved:  { label: 'Approuvée',   color: 'bg-green-100 text-green-700',  icon: <ShieldCheck className="w-3.5 h-3.5" /> },
  rejected:  { label: 'Rejetée',     color: 'bg-red-100 text-red-700',      icon: <XCircle className="w-3.5 h-3.5" /> },
  cancelled: { label: 'Annulée',     color: 'bg-slate-100 text-slate-600',  icon: <X className="w-3.5 h-3.5" /> },
};

const PAYMENT_STATUS_CONFIG: Record<PaymentStatus, { label: string; color: string }> = {
  unpaid:               { label: 'Non payé',         color: 'bg-red-100 text-red-700' },
  pending_verification: { label: 'Vérification',     color: 'bg-amber-100 text-amber-700' },
  paid:                 { label: 'Payé',              color: 'bg-green-100 text-green-700' },
  refunded:             { label: 'Remboursé',         color: 'bg-purple-100 text-purple-700' },
  waived:               { label: 'Exonéré',           color: 'bg-slate-100 text-slate-600' },
};

const EMPTY_FORM: RegistrationForm = {
  competition_id: '',
  athlete_full_name: '',
  athlete_email: '',
  athlete_phone: '',
  athlete_license_no: '',
  athlete_birth_date: '',
  athlete_gender: 'M',
  athlete_belt_grade: '',
  athlete_weight: '',
  athlete_nationality: 'CIV',
  club_name: '',
  category_id: '',
  category_name: '',
  medical_cert_valid: false,
  licence_valid: false,
  notes: '',
  payment_method: 'Virement bancaire',
  payment_ref: '',
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function generateConfirmationCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'TKD-';
  for (let i = 0; i < 8; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

function formatDate(d: string | null): string {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch { return d; }
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function CompetitionCard({
  comp,
  onRegister,
}: {
  comp: Competition;
  onRegister: (comp: Competition) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const spotsLeft = comp.capacity > 0 ? comp.capacity - (comp.participants ?? 0) : null;
  const regOpen = comp.status === 'à venir' || comp.status === 'en cours';

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden hover:shadow-md transition-shadow">
      <div className="p-5">
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${COMP_TYPE_COLORS[comp.comp_type]}`}>
                {COMP_TYPE_ICONS[comp.comp_type]}
                {comp.comp_type}
              </span>
              {comp.level && (
                <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200">
                  {comp.level}
                </span>
              )}
              <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                comp.status === 'à venir' ? 'bg-green-100 text-green-700' :
                comp.status === 'en cours'? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-500'
              }`}>
                {comp.status}
              </span>
            </div>
            <h3 className="font-semibold text-slate-800 text-base leading-snug">{comp.name}</h3>
          </div>
          {comp.entry_fee != null && comp.entry_fee > 0 && (
            <div className="text-right shrink-0">
              <div className="text-lg font-bold text-slate-800">{formatCurrencyXOF(comp.entry_fee)}</div>
              <div className="text-xs text-slate-500">frais d'entrée</div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm text-slate-600 mb-3">
          {(comp.date_display || comp.date_start) && (
            <div className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>{comp.date_display || formatDate(comp.date_start)}</span>
            </div>
          )}
          {(comp.city || comp.venue) && (
            <div className="flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate">{comp.city || comp.venue}</span>
            </div>
          )}
          {comp.registration_deadline && (
            <div className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>Limite : {comp.registration_deadline}</span>
            </div>
          )}
          {comp.organizer && (
            <div className="flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate">{comp.organizer}</span>
            </div>
          )}
        </div>

        {spotsLeft !== null && (
          <div className="mb-3">
            <div className="flex justify-between text-xs text-slate-500 mb-1">
              <span>{comp.participants ?? 0} inscrits</span>
              <span>{spotsLeft > 0 ? `${spotsLeft} places restantes` : 'Complet'}</span>
            </div>
            <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${spotsLeft === 0 ? 'bg-red-400' : spotsLeft < 10 ? 'bg-amber-400' : 'bg-green-400'}`}
                style={{ width: `${Math.min(100, ((comp.participants ?? 0) / comp.capacity) * 100)}%` }}
              />
            </div>
          </div>
        )}

        {expanded && comp.categories && comp.categories.length > 0 && (
          <div className="mb-3 pt-3 border-t border-slate-100">
            <p className="text-xs font-medium text-slate-500 mb-1.5">Catégories</p>
            <div className="flex flex-wrap gap-1.5">
              {comp.categories.map((cat, i) => (
                <span key={i} className="px-2 py-0.5 bg-slate-50 border border-slate-200 rounded text-xs text-slate-600">{cat}</span>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between pt-3 border-t border-slate-100">
          <button
            onClick={() => setExpanded(e => !e)}
            className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700 transition-colors"
          >
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            {expanded ? 'Moins' : 'Détails'}
          </button>
          {regOpen && (spotsLeft === null || spotsLeft > 0) ? (
            <button
              onClick={() => onRegister(comp)}
              className="flex items-center gap-1.5 px-4 py-1.5 bg-red-600 hover:bg-red-700 text-white text-sm font-medium rounded-lg transition-colors"
            >
              S'inscrire <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <span className="text-xs text-slate-400 italic">
              {comp.status === 'terminée' ? 'Terminée' : 'Complet'}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function PublicAthletePortalPage() {
  const supabase = createClient();

  // Tab state
  const [activeTab, setActiveTab] = useState<ActiveTab>('browse');

  // Browse state
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [loadingComps, setLoadingComps] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');

  // Registration state
  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);
  const [categories, setCategories] = useState<CompetitionCategory[]>([]);
  const [form, setForm] = useState<RegistrationForm>(EMPTY_FORM);
  const [docFiles, setDocFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState<{ code: string; email: string } | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [formErrors, setFormErrors] = useState<Partial<Record<keyof RegistrationForm, string>>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Track state
  const [trackEmail, setTrackEmail] = useState('');
  const [trackCode, setTrackCode] = useState('');
  const [trackResults, setTrackResults] = useState<RegistrationEntry[]>([]);
  const [tracking, setTracking] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackedOnce, setTrackedOnce] = useState(false);

  // ── Load competitions ──────────────────────────────────────────────────────

  const loadCompetitions = useCallback(async () => {
    setLoadingComps(true);
    try {
      const { data, error } = await supabase
        .from('competitions')
        .select('id,name,comp_type,status,date_start,date_end,date_display,city,venue,location,level,organizer,capacity,participants,categories,registration_deadline,entry_fee,published')
        .eq('published', true)
        .order('date_start', { ascending: true });
      if (error) throw error;
      setCompetitions((data as Competition[]) ?? []);
    } catch (err: unknown) {
      console.error('Failed to load competitions:', err);
    } finally {
      setLoadingComps(false);
    }
  }, [supabase]);

  useEffect(() => { loadCompetitions(); }, [loadCompetitions]);

  // ── Load categories when competition selected ──────────────────────────────

  useEffect(() => {
    if (!selectedComp) { setCategories([]); return; }
    supabase
      .from('competition_categories')
      .select('id,competition_id,name,comp_type,gender,min_weight:weight_min,max_weight:weight_max')
      .eq('competition_id', selectedComp.id)
      .then(({ data }) => setCategories((data as CompetitionCategory[]) ?? []));
  }, [selectedComp, supabase]);

  // ── Filtered competitions ──────────────────────────────────────────────────

  const filteredComps = competitions.filter(c => {
    const matchSearch = !searchQuery ||
      c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (c.city ?? '').toLowerCase().includes(searchQuery.toLowerCase());
    const matchType = filterType === 'all' || c.comp_type === filterType;
    const matchStatus = filterStatus === 'all' || c.status === filterStatus;
    return matchSearch && matchType && matchStatus;
  });

  // ── Registration handlers ──────────────────────────────────────────────────

  function handleSelectCompForReg(comp: Competition) {
    setSelectedComp(comp);
    setForm({ ...EMPTY_FORM, competition_id: comp.id });
    setDocFiles([]);
    setSubmitSuccess(null);
    setSubmitError(null);
    setFormErrors({});
    setActiveTab('register');
  }

  function handleFormChange(field: keyof RegistrationForm, value: string | boolean) {
    setForm(prev => ({ ...prev, [field]: value }));
    if (formErrors[field]) setFormErrors(prev => ({ ...prev, [field]: undefined }));
  }

  function handleCategoryChange(catId: string) {
    const cat = categories.find(c => c.id === catId);
    setForm(prev => ({ ...prev, category_id: catId, category_name: cat?.name ?? '' }));
  }

  function handleFileAdd(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    setDocFiles(prev => [...prev, ...files].slice(0, 5));
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function handleFileRemove(idx: number) {
    setDocFiles(prev => prev.filter((_, i) => i !== idx));
  }

  function validateForm(): boolean {
    const errors: Partial<Record<keyof RegistrationForm, string>> = {};
    if (!form.athlete_full_name.trim()) errors.athlete_full_name = 'Nom requis';
    if (!form.athlete_email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.athlete_email))
      errors.athlete_email = 'Email valide requis';
    if (!form.athlete_birth_date) errors.athlete_birth_date = 'Date de naissance requise';
    if (!form.athlete_belt_grade) errors.athlete_belt_grade = 'Ceinture requise';
    if (!form.club_name.trim()) errors.club_name = 'Club requis';
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmitRegistration(e: React.FormEvent) {
    e.preventDefault();
    if (!validateForm()) return;
    setSubmitting(true);
    setSubmitError(null);

    try {
      const confirmationCode = generateConfirmationCode();

      // Build document_urls from file names (no actual upload — store names as metadata)
      const documentUrls = docFiles.map(f => ({ name: f.name, url: '' }));

      const entryPayload = {
        competition_id: form.competition_id,
        entry_type: 'athlete',
        athlete_full_name: form.athlete_full_name.trim(),
        athlete_email: form.athlete_email.trim().toLowerCase(),
        athlete_phone: form.athlete_phone.trim() || null,
        athlete_license_no: form.athlete_license_no.trim() || null,
        athlete_birth_date: form.athlete_birth_date || null,
        athlete_gender: form.athlete_gender,
        athlete_belt_grade: form.athlete_belt_grade || null,
        athlete_weight: form.athlete_weight ? parseFloat(form.athlete_weight) : null,
        athlete_nationality: form.athlete_nationality,
        club_name: form.club_name.trim(),
        category_id: form.category_id || null,
        category_name: form.category_name || null,
        medical_cert_valid: form.medical_cert_valid,
        licence_valid: form.licence_valid,
        notes: form.notes.trim() || null,
        entry_status: 'pending',
        payment_status: 'unpaid',
        entry_fee: selectedComp?.entry_fee ?? 0,
        confirmation_code: confirmationCode,
        confirmed_at: new Date().toISOString(),
        submitter_email: form.athlete_email.trim().toLowerCase(),
        document_urls: documentUrls,
      };

      const { data: entryData, error: entryError } = await supabase
        .from('competition_public_entries')
        .insert(entryPayload)
        .select('id')
        .single();

      if (entryError) throw entryError;

      // Insert payment record if payment ref provided
      if (form.payment_ref.trim() && entryData?.id) {
        await supabase.from('competition_entry_payments').insert({
          entry_id: entryData.id,
          amount: selectedComp?.entry_fee ?? 0,
          payment_method: form.payment_method,
          payment_ref: form.payment_ref.trim(),
          notes: `Soumis par ${form.athlete_full_name}`,
        });
      }

      // Send confirmation email
      if (selectedComp) {
        await alertCompetitionRegistrationConfirmation({
          athleteName: form.athlete_full_name,
          athleteEmail: form.athlete_email,
          competitionName: selectedComp.name,
          competitionType: selectedComp.comp_type,
          competitionDate: selectedComp.date_display || selectedComp.date_start || '',
          competitionCity: selectedComp.city || selectedComp.venue || '',
          categoryName: form.category_name || 'Non spécifiée',
          confirmationCode,
          registrationDeadline: selectedComp.registration_deadline ?? undefined,
          entryFee: selectedComp.entry_fee ?? undefined,
        });
      }

      setSubmitSuccess({ code: confirmationCode, email: form.athlete_email });
      setForm(EMPTY_FORM);
      setDocFiles([]);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de la soumission';
      setSubmitError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  // ── Track registration ─────────────────────────────────────────────────────

  async function handleTrack(e: React.FormEvent) {
    e.preventDefault();
    if (!trackEmail.trim() && !trackCode.trim()) {
      setTrackError('Saisissez votre email ou votre code de confirmation');
      return;
    }
    setTracking(true);
    setTrackError(null);
    setTrackedOnce(false);

    try {
      let query = supabase
        .from('v_athlete_registration_tracker')
        .select('*')
        .order('created_at', { ascending: false });

      if (trackCode.trim()) {
        query = query.eq('confirmation_code', trackCode.trim().toUpperCase());
      } else {
        query = query.ilike('submitter_email', trackEmail.trim());
      }

      const { data, error } = await query;
      if (error) throw error;

      setTrackResults(
        (data ?? []).map((r: Record<string, unknown>) => ({
          id: r.id as string,
          competition_name: (r.competition_name as string) ?? '—',
          competition_type: (r.competition_type as string) ?? '',
          date_start: r.date_start as string | null,
          city: r.city as string | null,
          athlete_full_name: (r.athlete_full_name as string) ?? '',
          athlete_email: r.athlete_email as string | null,
          category_name: r.category_name as string | null,
          entry_status: (r.entry_status as EntryStatus) ?? 'pending',
          payment_status: (r.payment_status as PaymentStatus) ?? 'unpaid',
          entry_fee: r.entry_fee as number | null,
          confirmation_code: r.confirmation_code as string | null,
          confirmed_at: r.confirmed_at as string | null,
          rejection_reason: r.rejection_reason as string | null,
          created_at: r.created_at as string,
          document_urls: (r.document_urls as { name: string; url: string }[]) ?? [],
        }))
      );
      setTrackedOnce(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur de recherche';
      setTrackError(msg);
    } finally {
      setTracking(false);
    }
  }

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />

      {/* Hero */}
      <div className="bg-gradient-to-br from-slate-900 via-red-950 to-slate-900 text-white">
        <div className="max-w-6xl mx-auto px-4 py-10">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-xl bg-red-600 flex items-center justify-center">
              <Trophy className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold">Portail Athlète — Compétitions</h1>
              <p className="text-slate-300 text-sm">Inscrivez-vous aux compétitions, suivez vos dossiers et recevez vos confirmations</p>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex gap-1 mt-6 bg-white/10 rounded-xl p-1 w-fit">
            {([
              { key: 'browse',   label: 'Parcourir',    icon: <Globe className="w-4 h-4" /> },
              { key: 'register', label: 'S\'inscrire',  icon: <User className="w-4 h-4" /> },
              { key: 'track',    label: 'Suivi',        icon: <Eye className="w-4 h-4" /> },
            ] as { key: ActiveTab; label: string; icon: React.ReactNode }[]).map(tab => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                  activeTab === tab.key
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-white/80 hover:text-white hover:bg-white/10'
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 py-8">

        {/* ── BROWSE TAB ─────────────────────────────────────────────────── */}
        {activeTab === 'browse' && (
          <div>
            {/* Filters */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 mb-6 flex flex-wrap gap-3 items-center">
              <div className="flex-1 min-w-48 relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="Rechercher une compétition, ville…"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-400"
                />
              </div>
              <select
                value={filterType}
                onChange={e => setFilterType(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-500/30 bg-white"
              >
                <option value="all">Tous types</option>
                <option value="Kyorugi">Kyorugi</option>
                <option value="Poomsae">Poomsae</option>
                <option value="Casse">Casse</option>
              </select>
              <select
                value={filterStatus}
                onChange={e => setFilterStatus(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-500/30 bg-white"
              >
                <option value="all">Tous statuts</option>
                <option value="à venir">À venir</option>
                <option value="en cours">En cours</option>
                <option value="terminée">Terminée</option>
              </select>
              <button
                onClick={loadCompetitions}
                className="flex items-center gap-1.5 px-3 py-2 border border-slate-200 rounded-lg text-sm text-slate-600 hover:bg-slate-50 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Actualiser
              </button>
            </div>

            {loadingComps ? (
              <div className="flex items-center justify-center py-20">
                <Loader2 className="w-8 h-8 text-red-500 animate-spin" />
              </div>
            ) : filteredComps.length === 0 ? (
              <div className="text-center py-20 text-slate-400">
                <Trophy className="w-12 h-12 mx-auto mb-3 opacity-30" />
                <p className="font-medium">Aucune compétition trouvée</p>
                <p className="text-sm mt-1">Modifiez vos filtres ou revenez plus tard</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredComps.map(comp => (
                  <CompetitionCard key={comp.id} comp={comp} onRegister={handleSelectCompForReg} />
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── REGISTER TAB ───────────────────────────────────────────────── */}
        {activeTab === 'register' && (
          <div className="max-w-3xl mx-auto">
            {submitSuccess ? (
              /* Success state */
              <div className="bg-white border border-green-200 rounded-2xl p-8 text-center">
                <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <CheckCircle2 className="w-8 h-8 text-green-600" />
                </div>
                <h2 className="text-xl font-bold text-slate-800 mb-2">Inscription soumise !</h2>
                <p className="text-slate-500 mb-6">Votre dossier a été reçu. Conservez votre code de confirmation.</p>
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 mb-6 inline-block">
                  <p className="text-xs text-slate-500 mb-1">Code de confirmation</p>
                  <p className="text-2xl font-mono font-bold text-red-600 tracking-widest">{submitSuccess.code}</p>
                </div>
                <div className="flex items-center justify-center gap-2 text-sm text-slate-500 mb-6">
                  <Mail className="w-4 h-4" />
                  Un email de confirmation a été envoyé à <strong>{submitSuccess.email}</strong>
                </div>
                <div className="flex flex-col sm:flex-row gap-3 justify-center">
                  <button
                    onClick={() => { setSubmitSuccess(null); setSelectedComp(null); setActiveTab('browse'); }}
                    className="px-5 py-2.5 border border-slate-200 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    Parcourir d'autres compétitions
                  </button>
                  <button
                    onClick={() => { setTrackEmail(submitSuccess.email); setTrackCode(submitSuccess.code); setActiveTab('track'); }}
                    className="px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm font-medium transition-colors"
                  >
                    Suivre mon inscription
                  </button>
                </div>
              </div>
            ) : (
              /* Registration form */
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                {/* Competition selector header */}
                <div className="p-5 border-b border-slate-100 bg-slate-50">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs text-slate-500 mb-0.5">Compétition sélectionnée</p>
                      {selectedComp ? (
                        <div className="flex items-center gap-2">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${COMP_TYPE_COLORS[selectedComp.comp_type]}`}>
                            {COMP_TYPE_ICONS[selectedComp.comp_type]}
                            {selectedComp.comp_type}
                          </span>
                          <span className="font-semibold text-slate-800">{selectedComp.name}</span>
                          {selectedComp.city && <span className="text-slate-500 text-sm">· {selectedComp.city}</span>}
                        </div>
                      ) : (
                        <p className="text-slate-400 text-sm italic">Aucune compétition sélectionnée</p>
                      )}
                    </div>
                    <button
                      onClick={() => setActiveTab('browse')}
                      className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg text-xs text-slate-600 hover:bg-white transition-colors"
                    >
                      <Filter className="w-3.5 h-3.5" />
                      Changer
                    </button>
                  </div>
                </div>

                {!selectedComp ? (
                  <div className="p-10 text-center text-slate-400">
                    <Trophy className="w-10 h-10 mx-auto mb-3 opacity-30" />
                    <p className="font-medium">Sélectionnez d'abord une compétition</p>
                    <button
                      onClick={() => setActiveTab('browse')}
                      className="mt-4 px-4 py-2 bg-red-600 text-white rounded-lg text-sm font-medium hover:bg-red-700 transition-colors"
                    >
                      Parcourir les compétitions
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleSubmitRegistration} className="p-6 space-y-6">
                    {submitError && (
                      <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                        <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                        {submitError}
                      </div>
                    )}

                    {/* Athlete info */}
                    <div>
                      <h3 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
                        <User className="w-4 h-4 text-red-500" /> Informations athlète
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-medium text-slate-600 mb-1">Nom complet <span className="text-red-500">*</span></label>
                          <input
                            type="text"
                            value={form.athlete_full_name}
                            onChange={e => handleFormChange('athlete_full_name', e.target.value)}
                            placeholder="Prénom Nom"
                            className={`w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-500/30 ${formErrors.athlete_full_name ? 'border-red-400' : 'border-slate-200 focus:border-red-400'}`}
                          />
                          {formErrors.athlete_full_name && <p className="text-xs text-red-500 mt-1">{formErrors.athlete_full_name}</p>}
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">Email <span className="text-red-500">*</span></label>
                          <input
                            type="email"
                            value={form.athlete_email}
                            onChange={e => handleFormChange('athlete_email', e.target.value)}
                            placeholder="email@exemple.com"
                            className={`w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-500/30 ${formErrors.athlete_email ? 'border-red-400' : 'border-slate-200 focus:border-red-400'}`}
                          />
                          {formErrors.athlete_email && <p className="text-xs text-red-500 mt-1">{formErrors.athlete_email}</p>}
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">Téléphone</label>
                          <input
                            type="tel"
                            value={form.athlete_phone}
                            onChange={e => handleFormChange('athlete_phone', e.target.value)}
                            placeholder="+225 XX XX XX XX XX"
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-400"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">Date de naissance <span className="text-red-500">*</span></label>
                          <input
                            type="date"
                            value={form.athlete_birth_date}
                            onChange={e => handleFormChange('athlete_birth_date', e.target.value)}
                            className={`w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-500/30 ${formErrors.athlete_birth_date ? 'border-red-400' : 'border-slate-200 focus:border-red-400'}`}
                          />
                          {formErrors.athlete_birth_date && <p className="text-xs text-red-500 mt-1">{formErrors.athlete_birth_date}</p>}
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">Genre</label>
                          <select
                            value={form.athlete_gender}
                            onChange={e => handleFormChange('athlete_gender', e.target.value)}
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-500/30 bg-white"
                          >
                            {GENDERS.map(g => <option key={g.value} value={g.value}>{g.label}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">N° Licence</label>
                          <input
                            type="text"
                            value={form.athlete_license_no}
                            onChange={e => handleFormChange('athlete_license_no', e.target.value)}
                            placeholder="TKD-XXXX"
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-400"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">Ceinture <span className="text-red-500">*</span></label>
                          <select
                            value={form.athlete_belt_grade}
                            onChange={e => handleFormChange('athlete_belt_grade', e.target.value)}
                            className={`w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-500/30 bg-white ${formErrors.athlete_belt_grade ? 'border-red-400' : 'border-slate-200'}`}
                          >
                            <option value="">Sélectionner…</option>
                            {BELT_GRADES.map(b => <option key={b} value={b}>{b}</option>)}
                          </select>
                          {formErrors.athlete_belt_grade && <p className="text-xs text-red-500 mt-1">{formErrors.athlete_belt_grade}</p>}
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">Poids (kg)</label>
                          <input
                            type="number"
                            step="0.1"
                            min="20"
                            max="200"
                            value={form.athlete_weight}
                            onChange={e => handleFormChange('athlete_weight', e.target.value)}
                            placeholder="ex: 68.5"
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-400"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">Nationalité</label>
                          <select
                            value={form.athlete_nationality}
                            onChange={e => handleFormChange('athlete_nationality', e.target.value)}
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-500/30 bg-white"
                          >
                            {NATIONALITIES.map(n => <option key={n} value={n}>{n}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">Club <span className="text-red-500">*</span></label>
                          <input
                            type="text"
                            value={form.club_name}
                            onChange={e => handleFormChange('club_name', e.target.value)}
                            placeholder="Nom du club"
                            className={`w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-500/30 ${formErrors.club_name ? 'border-red-400' : 'border-slate-200 focus:border-red-400'}`}
                          />
                          {formErrors.club_name && <p className="text-xs text-red-500 mt-1">{formErrors.club_name}</p>}
                        </div>
                      </div>
                    </div>

                    {/* Category */}
                    {categories.length > 0 && (
                      <div>
                        <h3 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
                          <Award className="w-4 h-4 text-red-500" /> Catégorie de compétition
                        </h3>
                        <select
                          value={form.category_id}
                          onChange={e => handleCategoryChange(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-500/30 bg-white"
                        >
                          <option value="">Sélectionner une catégorie…</option>
                          {categories.map(cat => (
                            <option key={cat.id} value={cat.id}>
                              {cat.name}
                              {cat.gender ? ` — ${cat.gender === 'M' ? 'Masculin' : cat.gender === 'F' ? 'Féminin' : cat.gender}` : ''}
                              {cat.min_weight && cat.max_weight ? ` (${cat.min_weight}–${cat.max_weight} kg)` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {/* Documents */}
                    <div>
                      <h3 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
                        <FileText className="w-4 h-4 text-red-500" /> Documents (optionnel)
                      </h3>
                      <div className="space-y-2">
                        <div className="flex flex-wrap gap-2 mb-2">
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={form.medical_cert_valid}
                              onChange={e => handleFormChange('medical_cert_valid', e.target.checked)}
                              className="rounded border-slate-300 text-red-600 focus:ring-red-500"
                            />
                            <span className="text-sm text-slate-600">Certificat médical valide</span>
                          </label>
                          <label className="flex items-center gap-2 cursor-pointer ml-4">
                            <input
                              type="checkbox"
                              checked={form.licence_valid}
                              onChange={e => handleFormChange('licence_valid', e.target.checked)}
                              className="rounded border-slate-300 text-red-600 focus:ring-red-500"
                            />
                            <span className="text-sm text-slate-600">Licence valide</span>
                          </label>
                        </div>

                        <div
                          onClick={() => fileInputRef.current?.click()}
                          className="border-2 border-dashed border-slate-200 rounded-xl p-5 text-center cursor-pointer hover:border-red-300 hover:bg-red-50/30 transition-colors"
                        >
                          <Upload className="w-6 h-6 text-slate-400 mx-auto mb-2" />
                          <p className="text-sm text-slate-500">Cliquez pour joindre des documents</p>
                          <p className="text-xs text-slate-400 mt-1">PDF, JPG, PNG — max 5 fichiers</p>
                        </div>
                        <input
                          ref={fileInputRef}
                          type="file"
                          multiple
                          accept=".pdf,.jpg,.jpeg,.png"
                          onChange={handleFileAdd}
                          className="hidden"
                        />
                        {docFiles.length > 0 && (
                          <div className="space-y-1.5">
                            {docFiles.map((f, i) => (
                              <div key={i} className="flex items-center justify-between px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg">
                                <div className="flex items-center gap-2 min-w-0">
                                  <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                  <span className="text-xs text-slate-600 truncate">{f.name}</span>
                                  <span className="text-xs text-slate-400 shrink-0">({(f.size / 1024).toFixed(0)} KB)</span>
                                </div>
                                <button type="button" onClick={() => handleFileRemove(i)} className="text-slate-400 hover:text-red-500 transition-colors ml-2">
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Payment */}
                    <div>
                      <h3 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
                        <CreditCard className="w-4 h-4 text-red-500" /> Paiement
                        {selectedComp?.entry_fee != null && selectedComp.entry_fee > 0 && (
                          <span className="ml-auto text-base font-bold text-slate-800">{formatCurrencyXOF(selectedComp.entry_fee)}</span>
                        )}
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">Mode de paiement</label>
                          <select
                            value={form.payment_method}
                            onChange={e => handleFormChange('payment_method', e.target.value)}
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-500/30 bg-white"
                          >
                            {PAYMENT_METHODS.map(m => <option key={m} value={m}>{m}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">Référence de paiement</label>
                          <input
                            type="text"
                            value={form.payment_ref}
                            onChange={e => handleFormChange('payment_ref', e.target.value)}
                            placeholder="N° virement, reçu…"
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-400"
                          />
                        </div>
                      </div>
                      <div className="mt-3 p-3 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-2 text-xs text-amber-700">
                        <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                        Le paiement sera vérifié par la fédération. Votre inscription sera confirmée après validation.
                      </div>
                    </div>

                    {/* Notes */}
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Notes / Remarques</label>
                      <textarea
                        value={form.notes}
                        onChange={e => handleFormChange('notes', e.target.value)}
                        rows={2}
                        placeholder="Informations complémentaires…"
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-400 resize-none"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full flex items-center justify-center gap-2 py-3 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-semibold rounded-xl transition-colors"
                    >
                      {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ChevronRight className="w-4 h-4" />}
                      {submitting ? 'Soumission en cours…' : 'Soumettre mon inscription'}
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        )}

        {/* ── TRACK TAB ──────────────────────────────────────────────────── */}
        {activeTab === 'track' && (
          <div className="max-w-2xl mx-auto">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 mb-6">
              <h2 className="text-base font-semibold text-slate-800 mb-1 flex items-center gap-2">
                <Eye className="w-4 h-4 text-red-500" /> Suivre mon inscription
              </h2>
              <p className="text-sm text-slate-500 mb-4">Saisissez votre email ou votre code de confirmation pour retrouver vos inscriptions.</p>

              <form onSubmit={handleTrack} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Email</label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="email"
                      value={trackEmail}
                      onChange={e => setTrackEmail(e.target.value)}
                      placeholder="email@exemple.com"
                      className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-400"
                    />
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex-1 h-px bg-slate-200" />
                  <span className="text-xs text-slate-400">ou</span>
                  <div className="flex-1 h-px bg-slate-200" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Code de confirmation</label>
                  <div className="relative">
                    <Hash className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      value={trackCode}
                      onChange={e => setTrackCode(e.target.value.toUpperCase())}
                      placeholder="TKD-XXXXXXXX"
                      className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-400"
                    />
                  </div>
                </div>
                {trackError && (
                  <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    {trackError}
                  </div>
                )}
                <button
                  type="submit"
                  disabled={tracking}
                  className="w-full flex items-center justify-center gap-2 py-2.5 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-medium rounded-xl transition-colors text-sm"
                >
                  {tracking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                  {tracking ? 'Recherche…' : 'Rechercher'}
                </button>
              </form>
            </div>

            {/* Track results */}
            {trackedOnce && (
              trackResults.length === 0 ? (
                <div className="text-center py-12 text-slate-400">
                  <AlertTriangle className="w-10 h-10 mx-auto mb-3 opacity-30" />
                  <p className="font-medium">Aucune inscription trouvée</p>
                  <p className="text-sm mt-1">Vérifiez votre email ou votre code de confirmation</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {trackResults.map(entry => {
                    const esCfg = ENTRY_STATUS_CONFIG[entry.entry_status];
                    const psCfg = PAYMENT_STATUS_CONFIG[entry.payment_status];
                    return (
                      <div key={entry.id} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                        <div className="p-4 border-b border-slate-100 flex items-start justify-between gap-3">
                          <div>
                            <p className="font-semibold text-slate-800">{entry.competition_name}</p>
                            <div className="flex flex-wrap items-center gap-2 mt-1">
                              {entry.competition_type && (
                                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${COMP_TYPE_COLORS[entry.competition_type as CompType] ?? 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                                  {entry.competition_type}
                                </span>
                              )}
                              {entry.date_start && (
                                <span className="flex items-center gap-1 text-xs text-slate-500">
                                  <Calendar className="w-3 h-3" />
                                  {formatDate(entry.date_start)}
                                </span>
                              )}
                              {entry.city && (
                                <span className="flex items-center gap-1 text-xs text-slate-500">
                                  <MapPin className="w-3 h-3" />
                                  {entry.city}
                                </span>
                              )}
                            </div>
                          </div>
                          {entry.confirmation_code && (
                            <div className="text-right shrink-0">
                              <p className="text-xs text-slate-400">Code</p>
                              <p className="font-mono font-bold text-red-600 text-sm">{entry.confirmation_code}</p>
                            </div>
                          )}
                        </div>
                        <div className="p-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
                          <div>
                            <p className="text-xs text-slate-400 mb-1">Athlète</p>
                            <p className="text-sm font-medium text-slate-700">{entry.athlete_full_name}</p>
                          </div>
                          {entry.category_name && (
                            <div>
                              <p className="text-xs text-slate-400 mb-1">Catégorie</p>
                              <p className="text-sm font-medium text-slate-700">{entry.category_name}</p>
                            </div>
                          )}
                          <div>
                            <p className="text-xs text-slate-400 mb-1">Statut dossier</p>
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${esCfg.color}`}>
                              {esCfg.icon} {esCfg.label}
                            </span>
                          </div>
                          <div>
                            <p className="text-xs text-slate-400 mb-1">Paiement</p>
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${psCfg.color}`}>
                              <ReceiptText className="w-3 h-3" /> {psCfg.label}
                            </span>
                          </div>
                        </div>
                        {entry.rejection_reason && (
                          <div className="px-4 pb-4">
                            <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                              <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                              <span><strong>Motif de rejet :</strong> {entry.rejection_reason}</span>
                            </div>
                          </div>
                        )}
                        {entry.document_urls && entry.document_urls.length > 0 && (
                          <div className="px-4 pb-4">
                            <p className="text-xs text-slate-400 mb-1.5">Documents joints</p>
                            <div className="flex flex-wrap gap-1.5">
                              {entry.document_urls.map((doc, i) => (
                                <span key={i} className="flex items-center gap-1 px-2 py-1 bg-slate-50 border border-slate-200 rounded text-xs text-slate-600">
                                  <FileText className="w-3 h-3" /> {doc.name}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                        <div className="px-4 pb-4 text-xs text-slate-400">
                          Soumis le {formatDate(entry.created_at)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            )}
          </div>
        )}
      </div>
    </div>
  );
}
