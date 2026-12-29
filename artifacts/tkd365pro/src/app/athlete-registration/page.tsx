'use client';
import { formatCurrencyXOF } from '@/lib/countryProfile';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Users, Plus, Search, X, Save, CheckCircle2, Clock, AlertCircle, Hash, RefreshCw, Pencil, Trash2, Upload, FileText, Calendar } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { isNonNegativeInt } from '@/lib/validation';
import { alertEventRegistrationConfirmation } from '@/lib/emailAlerts';
import { useClubGuard } from '@/hooks/useClubGuard';

type RegistrationStatus = 'pending' | 'approved' | 'rejected' | 'waitlisted';
type PaymentStatus = 'en_attente' | 'payé' | 'exonéré' | 'annulé';
type DbPaymentStatus = 'unpaid' | 'paid' | 'waived' | 'cancelled';

const BELT_LABELS: Record<string, string> = {
  blanche: 'Blanche',
  jaune: 'Jaune',
  orange: 'Orange',
  verte: 'Verte',
  bleue: 'Bleue',
  rouge: 'Rouge',
  noire: 'Noire',
  '1dan': '1er Dan',
  '1er dan': '1er Dan',
  '2dan': '2e Dan',
  '2e dan': '2e Dan',
  '3dan': '3e Dan',
  '3e dan': '3e Dan',
  '4dan': '4e Dan',
  '4e dan': '4e Dan',
  '5dan': '5e Dan',
  '5e dan': '5e Dan',
  '6dan': '6e Dan',
  '6e dan': '6e Dan',
};

function formatBeltGrade(raw: string | null | undefined): string {
  const trimmed = raw?.trim() || '';
  if (!trimmed) return '';
  return BELT_LABELS[trimmed.toLowerCase()] ?? trimmed;
}

function parseWeight(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  const cleaned = String(raw).trim().replace(',', '.').replace(/[^\d.]/g, '');
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

function fromDbPaymentStatus(raw: string | null | undefined): PaymentStatus {
  if (raw === 'paid' || raw === 'payé') return 'payé';
  if (raw === 'waived' || raw === 'exonéré') return 'exonéré';
  if (raw === 'cancelled' || raw === 'annulé') return 'annulé';
  return 'en_attente';
}

function toDbPaymentStatus(status: PaymentStatus): DbPaymentStatus {
  if (status === 'payé') return 'paid';
  if (status === 'exonéré') return 'waived';
  if (status === 'annulé') return 'cancelled';
  return 'unpaid';
}

interface Registration {
  id: string;
  competition_id: string;
  athlete_id: string;
  competition_name?: string;
  registration_status: RegistrationStatus;
  athlete_name: string;
  license_no: string;
  club_name: string;
  gender: string;
  birth_date: string;
  weight: number | null;
  belt_grade: string;
  category_name: string;
  medical_cert_valid: boolean;
  medical_cert_url: string | null;
  medical_cert_expiry: string | null;
  payment_status: PaymentStatus;
  fee_amount: number;
  notes: string;
  created_at: string;
  submitted_by_user_id?: string | null;
  admin_approval_status?: string | null;
}

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  date_start: string;
  location?: string | null;
}

const statusConfig: Record<RegistrationStatus, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  pending:    { label: 'En attente',  color: 'text-amber-700',  bg: 'bg-amber-50 border border-amber-200',  icon: Clock },
  approved:   { label: 'Approuvée',   color: 'text-green-700',  bg: 'bg-green-50 border border-green-200',  icon: CheckCircle2 },
  rejected:   { label: 'Rejetée',     color: 'text-red-700',    bg: 'bg-red-50 border border-red-200',      icon: AlertCircle },
  waitlisted: { label: 'Liste att.', color: 'text-blue-700',   bg: 'bg-blue-50 border border-blue-200',    icon: Clock },
};

const paymentConfig: Record<PaymentStatus, { label: string; color: string }> = {
  en_attente: { label: 'En attente', color: 'text-amber-700' },
  payé:       { label: 'Payé',       color: 'text-green-700' },
  exonéré:    { label: 'Exonéré',    color: 'text-blue-700' },
  annulé:     { label: 'Annulé',     color: 'text-red-700' },
};

const GENDER_OPTIONS = [{ value: 'H', label: 'Homme' }, { value: 'F', label: 'Femme' }];

export default function AthleteRegistrationPage() {
  const supabase = createClient();
  const { user, profile, isSuperAdmin } = useAuth();
  const canManageEntries = profile?.isActive === true && (isSuperAdmin || profile.role === 'federation' || profile.role === 'ligue');
  const { toasts, addToast, removeToast } = useToast();
  const { isAuthorized, isLoading } = useClubGuard(['federation', 'ligue', 'club', 'coach']);

  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [showModal, setShowModal] = useState(false);
  const [editingReg, setEditingReg] = useState<Partial<Registration> | null>(null);
  const [activeTab, setActiveTab] = useState<'list' | 'stats'>('list');
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  // Medical cert upload state
  const [medicalCertFile, setMedicalCertFile] = useState<File | null>(null);
  const [uploadingCert, setUploadingCert] = useState(false);
  const [lookingUpAthlete, setLookingUpAthlete] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('athlete_competition_entries')
        .select(`
          id,
          competition_id,
          athlete_id,
          competition_name,
          category,
          category_name,
          weight_category,
          entry_status,
          admin_approval_status,
          submitted_by_user_id,
          payment_status,
          medical_cert_url,
          medical_cert_status,
          medical_cert_valid,
          medical_cert_expiry,
          fee_amount,
          entry_fee,
          notes,
          created_at,
          athletes!athlete_competition_entries_athlete_id_fkey (
            id,
            name,
            license_no,
            club,
            club_id,
            belt,
            gender,
            date_of_birth,
            weight,
            clubs ( name )
          )
        `)
        .order('created_at', { ascending: false });
      if (selectedComp) query = query.eq('competition_id', selectedComp);

      const { data, error } = await query;
      if (error) {
        addToast({ type: 'error', message: error.message });
        setRegistrations([]);
      } else {
        setRegistrations((data || []).map((row: any) => {
          const athlete = Array.isArray(row.athletes) ? row.athletes[0] : row.athletes;
          const club = Array.isArray(athlete?.clubs) ? athlete.clubs[0] : athlete?.clubs;
          const rawStatus = row.entry_status;
          const registrationStatus: RegistrationStatus =
            rawStatus === 'approved' || rawStatus === 'rejected' || rawStatus === 'waitlisted'
              ? rawStatus
              : 'pending';
          return {
            id: row.id,
            competition_id: row.competition_id,
            athlete_id: row.athlete_id,
            competition_name: row.competition_name || '',
            registration_status: registrationStatus,
            athlete_name: athlete?.name || '',
            license_no: athlete?.license_no || '',
            club_name: club?.name || athlete?.club || '',
            gender: athlete?.gender || '',
            birth_date: athlete?.date_of_birth || '',
            weight: parseWeight(athlete?.weight),
            belt_grade: formatBeltGrade(athlete?.belt),
            category_name: row.category_name || row.category || row.weight_category || '',
            medical_cert_valid: row.medical_cert_valid ?? row.medical_cert_status === 'verified',
            medical_cert_url: row.medical_cert_url || null,
            medical_cert_expiry: row.medical_cert_expiry || null,
            payment_status: fromDbPaymentStatus(row.payment_status),
            fee_amount: Number(row.fee_amount ?? row.entry_fee ?? 0),
            notes: row.notes || '',
            created_at: row.created_at,
            submitted_by_user_id: row.submitted_by_user_id || null,
            admin_approval_status: row.admin_approval_status || 'pending',
          };
        }) as Registration[]);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedComp]);

  useEffect(() => {
    const fetchComps = async () => {
      const { data, error } = await supabase
        .from('competitions')
        .select('id, name, comp_type, date_start, location')
        .order('date_start', { ascending: false });
      if (error) {
        addToast({ type: 'error', message: error.message });
        return;
      }
      if (data) setCompetitions(data as Competition[]);
    };
    fetchComps();
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const lookupAthlete = async () => {
    const licenseNo = editingReg?.license_no?.trim();
    if (!licenseNo) {
      addToast({ type: 'error', message: 'Saisissez le numéro de licence à rechercher' });
      return;
    }

    setLookingUpAthlete(true);
    const { data, error } = await supabase
      .from('athletes')
      .select('id, name, license_no, club, club_id, belt, gender, date_of_birth, weight, clubs ( name )')
      .eq('license_no', licenseNo)
      .maybeSingle();
    setLookingUpAthlete(false);

    if (error) {
      addToast({ type: 'error', message: error.message });
      return;
    }
    if (!data) {
      setEditingReg((current) => ({
        ...current,
        athlete_id: undefined,
        athlete_name: '',
        club_name: '',
        gender: '',
        birth_date: '',
        weight: null,
        belt_grade: '',
      }));
      addToast({ type: 'error', message: 'Dossier introuvable ou non accessible pour ce compte' });
      return;
    }

    const athlete = data as any;
    const club = Array.isArray(athlete.clubs) ? athlete.clubs[0] : athlete.clubs;
    setEditingReg((current) => ({
      ...current,
      athlete_id: athlete.id,
      athlete_name: athlete.name || '',
      license_no: athlete.license_no || licenseNo,
      club_name: club?.name || athlete.club || '',
      gender: athlete.gender || '',
      birth_date: athlete.date_of_birth || '',
      weight: parseWeight(athlete.weight),
      belt_grade: formatBeltGrade(athlete.belt),
    }));
    setFormErrors((current) => ({ ...current, license_no: '', athlete_name: '' }));
    addToast({ type: 'success', message: 'Dossier athlète vérifié et associé' });
  };

  const saveRegistration = async () => {
    if (!editingReg) return;
    const competitionId = editingReg.competition_id || selectedComp;
    const categoryName = editingReg.category_name?.trim() || '';
    const feeAmount = editingReg.fee_amount ?? 0;
    const errors: Record<string, string> = {};

    if (!editingReg.athlete_id) {
      errors.license_no = 'Vérifiez le numéro de licence pour associer un dossier athlète';
    }
    if (!categoryName) {
      errors.category_name = 'La catégorie est obligatoire';
    }
    if (!competitionId) {
      errors.competition_id = 'La compétition est obligatoire';
    }
    if (!isNonNegativeInt(feeAmount)) {
      errors.fee_amount = 'Le montant doit être un entier positif';
    } else if (feeAmount > 10_000_000) {
      errors.fee_amount = 'Le montant semble trop élevé';
    }

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      addToast({
        type: 'error',
        message: errors.license_no || 'Veuillez corriger les erreurs dans le formulaire',
      });
      return;
    }
    setFormErrors({});

    setSaving(true);

    // ── Upload medical cert file if provided ──────────────────────────────
    let certUrl: string | null = editingReg.medical_cert_url ?? null;
    if (medicalCertFile && user) {
      setUploadingCert(true);
      const ext = medicalCertFile.name.split('.').pop() ?? 'pdf';
      const athleteSlug = (editingReg.license_no ?? 'unknown').replace(/[^a-z0-9]/gi, '_').toLowerCase();
      const filePath = `${user.id}/${athleteSlug}_medical_cert_${Date.now()}.${ext}`;
      const { error: uploadError } = await supabase.storage
        .from('athlete-certificates')
        .upload(filePath, medicalCertFile, { upsert: true });
      if (uploadError) {
        addToast({ type: 'error', message: `Erreur upload certificat : ${uploadError.message}` });
        setSaving(false);
        setUploadingCert(false);
        return;
      }
      const { data: urlData } = supabase.storage.from('athlete-certificates').getPublicUrl(filePath);
      certUrl = urlData?.publicUrl ?? filePath;
      setUploadingCert(false);
    }

    // ── Determine cert validity from expiry date ──────────────────────────
    const certExpiry = editingReg.medical_cert_expiry ?? null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const certValid = certUrl !== null && certExpiry !== null && new Date(certExpiry) >= today;

    if (!editingReg.id) {
      const { data: duplicate, error: duplicateError } = await supabase
        .from('athlete_competition_entries')
        .select('id')
        .eq('competition_id', competitionId)
        .eq('athlete_id', editingReg.athlete_id)
        .eq('category_name', categoryName)
        .maybeSingle();
      if (duplicateError) {
        addToast({ type: 'error', message: duplicateError.message });
        setSaving(false);
        return;
      }
      if (duplicate) {
        addToast({ type: 'error', message: 'Cet athlète est déjà inscrit dans cette catégorie' });
        setSaving(false);
        return;
      }
    }

    const competition = competitions.find((item) => item.id === competitionId);
    const competitionType = competition?.comp_type || 'Kyorugi';
    const registrationStatus = editingReg.registration_status || 'pending';
    const approvalStatus =
      registrationStatus === 'approved' ? 'approved' : registrationStatus === 'rejected' ? 'rejected' : 'pending';
    const dbPaymentStatus = toDbPaymentStatus(editingReg.payment_status || 'en_attente');
    const isNew = !editingReg.id;
    let result;
    if (editingReg.id) {
      const editableFields = {
        competition_id: competitionId,
        competition_name: competition?.name || editingReg.competition_name || '',
        competition_type: competitionType,
        discipline: competitionType,
        competition_date: competition?.date_start || '',
        location: competition?.location || '',
        category: categoryName,
        category_name: categoryName,
        weight_category: categoryName,
        medical_cert_url: certUrl,
        medical_cert_expiry: certExpiry,
        notes: editingReg.notes || '',
      };
      const staffFields = {
        ...editableFields,
        entry_status: registrationStatus,
        admin_approval_status: approvalStatus,
        medical_cert_valid: certValid,
        medical_cert_status: certUrl ? (certValid ? 'verified' : 'submitted') : 'not_required',
        payment_status: dbPaymentStatus,
        fee_amount: feeAmount,
        entry_fee: feeAmount,
      };
      result = await supabase.from('athlete_competition_entries')
        .update(canManageEntries ? staffFields : editableFields)
        .eq('id', editingReg.id);
    } else {
      // Non-staff submit only athlete documents and descriptive fields.
      // The database trigger owns submitter identity and all workflow/finance state.
      const insertPayload = {
        athlete_id: editingReg.athlete_id,
        competition_id: competitionId,
        competition_name: competition?.name || '',
        competition_type: competitionType,
        discipline: competitionType,
        competition_date: competition?.date_start || '',
        location: competition?.location || '',
        category: categoryName,
        category_name: categoryName,
        weight_category: categoryName,
        medical_cert_url: certUrl,
        medical_cert_expiry: certExpiry,
        notes: editingReg.notes || '',
        ...(canManageEntries ? {
          entry_status: registrationStatus,
          admin_approval_status: approvalStatus,
          medical_cert_valid: certValid,
          medical_cert_status: certUrl ? (certValid ? 'verified' : 'submitted') : 'not_required',
          payment_status: dbPaymentStatus,
          fee_amount: feeAmount,
          entry_fee: feeAmount,
        } : {}),
      };
      result = await supabase.from('athlete_competition_entries').insert(insertPayload);
    }
    const { error } = result;
    setSaving(false);
    if (error) {
      addToast({ type: 'error', message: error.message });
    } else {
      addToast({ type: 'success', message: 'Inscription sauvegardée' });
      if (isNew && editingReg.athlete_name && user?.email) {
        alertEventRegistrationConfirmation({
          registrantName: profile?.fullName || user.email,
          registrantEmail: user.email,
          eventName: competition?.name || 'Compétition TKD',
          eventType: competition?.comp_type || 'Compétition',
          eventDate: competition?.date_start ? new Date(competition.date_start).toLocaleDateString('fr-FR') : '—',
          eventLocation: competition?.location || '—',
          registrantType: 'club',
          licenseNumber: editingReg.license_no,
          clubName: editingReg.club_name,
        });
      }
      setShowModal(false);
      setEditingReg(null);
      setFormErrors({});
      setMedicalCertFile(null);
      fetchData();
    }
  };

  const updateStatus = async (id: string, status: RegistrationStatus) => {
    if (!canManageEntries) { addToast({ type: 'error', message: 'Action réservée au staff actif.' }); return; }
    const approvalStatus = status === 'approved' ? 'approved' : status === 'rejected' ? 'rejected' : 'pending';
    const { error } = await supabase
      .from('athlete_competition_entries')
      .update({
        entry_status: status,
        admin_approval_status: approvalStatus,
        reviewed_by: user?.id ?? null,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', id);
    if (error) addToast({ type: 'error', message: error.message });
    else { addToast({ type: 'success', message: 'Statut mis à jour' }); fetchData(); }
  };

  const deleteReg = async (id: string) => {
    const entry = registrations.find((item) => item.id === id);
    const canDelete = canManageEntries || (!!user?.id && !!entry && entry.submitted_by_user_id === user.id && entry.registration_status === 'pending' && (entry.admin_approval_status || 'pending') === 'pending');
    if (!canDelete) { addToast({ type: 'error', message: 'Seul le déposant peut supprimer une inscription encore en attente, ou le staff actif.' }); return; }
    const { error } = await supabase.from('athlete_competition_entries').delete().eq('id', id);
    if (error) addToast({ type: 'error', message: error.message });
    else { addToast({ type: 'success', message: 'Inscription supprimée' }); fetchData(); }
  };

  const filtered = registrations.filter(r => {
    const matchSearch = !search || r.athlete_name?.toLowerCase().includes(search.toLowerCase()) || r.license_no?.toLowerCase().includes(search.toLowerCase()) || r.club_name?.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === 'all' || r.registration_status === statusFilter;
    return matchSearch && matchStatus;
  });

  const stats = {
    total: registrations.length,
    pending: registrations.filter(r => r.registration_status === 'pending').length,
    approved: registrations.filter(r => r.registration_status === 'approved').length,
    paid: registrations.filter(r => r.payment_status === 'payé').length,
    unpaid: registrations.filter(r => r.payment_status === 'en_attente').length,
  };

  // Mobile-optimized input classes with min-h-[48px] for touch targets
  const inputClass = 'w-full px-4 py-3 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all bg-white min-h-[48px]';
  const inputErrorClass = 'w-full px-4 py-3 rounded-xl border border-red-400 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-red-300 focus:border-red-400 transition-all bg-white min-h-[48px]';

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-primary-200 border-t-primary-600 rounded-full animate-spin" />
      </div>
    );
  }

  if (!isAuthorized) return null;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Hero */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 left-1/4 w-96 h-96 bg-primary-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
          <div className="flex flex-col gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-primary-500/20 border border-primary-500/30">
                  <Users size={20} className="text-primary-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Portail d&apos;Inscription</h1>
              </div>
              <p className="text-navy-300 text-sm">Inscription des athlètes déjà enregistrés aux compétitions, avec suivi des validations et paiements</p>
            </div>
            {/* Mobile-stacked controls */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <select
                value={selectedComp}
                onChange={e => setSelectedComp(e.target.value)}
                className="w-full sm:w-auto px-4 py-3 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none focus:ring-2 focus:ring-white/30 min-h-[48px] sm:min-w-[200px]"
              >
                <option value="">Toutes les compétitions</option>
                {competitions.map(c => <option key={c.id} value={c.id} className="text-navy-800 bg-white">{c.name}</option>)}
              </select>
              <button
                onClick={() => { setEditingReg({}); setFormErrors({}); setMedicalCertFile(null); setShowModal(true); }}
                className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-primary-500 text-white text-sm font-600 hover:bg-primary-600 transition-all min-h-[48px]"
              >
                <Plus size={16} /> Nouvelle inscription
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6 space-y-6">
        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: 'Total', value: stats.total, color: 'text-navy-700', bg: 'bg-white' },
            { label: 'En attente', value: stats.pending, color: 'text-amber-700', bg: 'bg-amber-50' },
            { label: 'Approuvées', value: stats.approved, color: 'text-green-700', bg: 'bg-green-50' },
            { label: 'Payées', value: stats.paid, color: 'text-primary-700', bg: 'bg-primary-50' },
            { label: 'Impayées', value: stats.unpaid, color: 'text-red-700', bg: 'bg-red-50' },
          ].map(s => (
            <div key={s.label} className={`${s.bg} rounded-2xl border border-navy-100 p-4 text-center`}>
              <div className={`text-2xl font-800 ${s.color}`}>{s.value}</div>
              <div className="text-xs text-navy-500 mt-1">{s.label}</div>
            </div>
          ))}
        </div>

        {/* Filters — stacked on mobile */}
        <div className="bg-white rounded-2xl border border-navy-100 p-4 flex flex-col gap-3">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Rechercher par nom, licence, club..."
              className="w-full pl-9 pr-4 py-3 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 min-h-[48px]"
            />
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
              className="flex-1 px-4 py-3 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 min-h-[48px]"
            >
              <option value="all">Tous les statuts</option>
              <option value="pending">En attente</option>
              <option value="approved">Approuvées</option>
              <option value="rejected">Rejetées</option>
              <option value="waitlisted">Liste d&apos;attente</option>
            </select>
            <button
              onClick={fetchData}
              className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50 transition-all min-h-[48px]"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Actualiser
            </button>
          </div>
        </div>

        {/* Table — horizontal scroll on mobile */}
        <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
          <div className="overflow-x-auto -webkit-overflow-scrolling-touch">
            <table className="w-full text-sm min-w-[640px]">
              <thead className="bg-navy-50 border-b border-navy-100">
                <tr>
                  {['Athlète / Licence', 'Club', 'Catégorie', 'Cert. Médical', 'Paiement', 'Statut', 'Actions'].map(h => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-700 text-navy-600 uppercase tracking-wide whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-50">
                {loading ? (
                  <tr><td colSpan={7} className="px-4 py-12 text-center text-navy-400">Chargement...</td></tr>
                ) : filtered.length === 0 ? (
                  <tr><td colSpan={7} className="px-4 py-12 text-center">
                    <Users size={32} className="text-navy-200 mx-auto mb-2" />
                    <p className="text-navy-400 text-sm">Aucune inscription trouvée</p>
                  </td></tr>
                ) : filtered.map(reg => {
                  const sc = statusConfig[reg.registration_status];
                  const pc = paymentConfig[reg.payment_status];
                  const StatusIcon = sc.icon;
                  return (
                    <tr key={reg.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-600 text-navy-800">{reg.athlete_name || '—'}</div>
                        <div className="text-xs text-navy-400 flex items-center gap-1 mt-0.5">
                          <Hash size={10} />{reg.license_no || 'N/A'} · {reg.gender} · {reg.belt_grade}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-navy-700">{reg.club_name || '—'}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-1 rounded-lg bg-primary-50 text-primary-700 text-xs font-600">{reg.category_name || '—'}</span>
                        {reg.weight && <div className="text-xs text-navy-400 mt-0.5">{reg.weight} kg</div>}
                      </td>
                      <td className="px-4 py-3">
                        {reg.medical_cert_valid
                          ? <span className="flex items-center gap-1 text-green-700 text-xs"><CheckCircle2 size={12} />Valide</span>
                          : <span className="flex items-center gap-1 text-red-600 text-xs"><AlertCircle size={12} />Manquant</span>}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`text-xs font-600 ${pc.color}`}>{pc.label}</span>
                        {reg.fee_amount > 0 && <div className="text-xs text-navy-400">{formatCurrencyXOF(reg.fee_amount)}</div>}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-600 ${sc.bg} ${sc.color}`}>
                          <StatusIcon size={10} />{sc.label}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          {canManageEntries && reg.registration_status === 'pending' && (
                            <>
                              <button onClick={() => updateStatus(reg.id, 'approved')} title="Approuver" className="p-2 rounded-lg bg-green-50 text-green-600 hover:bg-green-100 transition-all min-w-[36px] min-h-[36px] flex items-center justify-center">
                                <CheckCircle2 size={14} />
                              </button>
                              <button onClick={() => updateStatus(reg.id, 'rejected')} title="Rejeter" className="p-2 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 transition-all min-w-[36px] min-h-[36px] flex items-center justify-center">
                                <X size={14} />
                              </button>
                            </>
                          )}
                          {(canManageEntries || (!!user?.id && reg.submitted_by_user_id === user.id && reg.registration_status === 'pending' && (reg.admin_approval_status || 'pending') === 'pending')) && (
                            <>
                              <button onClick={() => { setEditingReg(reg); setFormErrors({}); setMedicalCertFile(null); setShowModal(true); }} title="Modifier" className="p-2 rounded-lg bg-navy-50 text-navy-600 hover:bg-navy-100 transition-all min-w-[36px] min-h-[36px] flex items-center justify-center">
                                <Pencil size={14} />
                              </button>
                              <button onClick={() => deleteReg(reg.id)} title="Supprimer" className="p-2 rounded-lg bg-red-50 text-red-500 hover:bg-red-100 transition-all min-w-[36px] min-h-[36px] flex items-center justify-center">
                                <Trash2 size={14} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Modal — full-screen on mobile, max-w-2xl on desktop */}
      {showModal && editingReg !== null && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl w-full sm:max-w-2xl max-h-[95vh] sm:max-h-[90vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-navy-100 shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-primary-50">
                  <Users size={18} className="text-primary-600" />
                </div>
                <div>
                  <h2 className="text-base font-700 text-navy-800">{editingReg.id ? 'Modifier l\'inscription' : 'Nouvelle inscription'}</h2>
                  <p className="text-xs text-navy-400 mt-0.5">Remplissez tous les champs obligatoires</p>
                </div>
              </div>
              <button onClick={() => { setShowModal(false); setEditingReg(null); setFormErrors({}); setMedicalCertFile(null); }} className="p-2 rounded-lg hover:bg-navy-50 text-navy-400 transition-colors">
                <X size={18} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* Athlete Name */}
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Nom de l&apos;athlète</label>
                <input
                  type="text"
                  value={editingReg.athlete_name ?? ''}
                  readOnly
                  placeholder="Vérifiez d’abord le numéro de licence"
                  className={formErrors.athlete_name ? inputErrorClass : inputClass}
                />
                {formErrors.athlete_name && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{formErrors.athlete_name}</p>}
              </div>

              {/* License No */}
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Numéro de licence <span className="text-red-500">*</span></label>
                <input
                  type="text"
                  value={editingReg.license_no ?? ''}
                  readOnly={Boolean(editingReg.id)}
                  onChange={e => {
                    setEditingReg(r => ({
                      ...r!,
                      license_no: e.target.value,
                      athlete_id: undefined,
                      athlete_name: '',
                      club_name: '',
                      gender: '',
                      birth_date: '',
                      weight: null,
                      belt_grade: '',
                    }));
                    setFormErrors(fe => ({ ...fe, license_no: '' }));
                  }}
                  placeholder="Ex: TKD-12345"
                  className={formErrors.license_no ? inputErrorClass : inputClass}
                />
                {!editingReg.id && (
                  <button
                    type="button"
                    onClick={lookupAthlete}
                    disabled={lookingUpAthlete}
                    className="mt-2 px-3 py-2 rounded-lg border border-primary-200 text-primary-700 text-xs font-600 hover:bg-primary-50 disabled:opacity-60"
                  >
                    {lookingUpAthlete ? 'Vérification…' : 'Vérifier le dossier athlète'}
                  </button>
                )}
                {formErrors.license_no && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{formErrors.license_no}</p>}
              </div>

              {/* Club from athlete profile */}
              <div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Club</label>
                  <input
                    type="text"
                    value={editingReg.club_name ?? ''}
                    readOnly
                    placeholder="Associé au dossier athlète"
                    className={formErrors.club_name ? inputErrorClass : inputClass}
                  />
                  {formErrors.club_name && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{formErrors.club_name}</p>}
                </div>
              </div>

              {/* Gender & Birth Date */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Genre</label>
                  <select
                    value={editingReg.gender ?? ''}
                    disabled
                    className={formErrors.gender ? inputErrorClass : inputClass}
                  >
                    <option value="">Non renseigné</option>
                    {GENDER_OPTIONS.map(g => <option key={g.value} value={g.value}>{g.label}</option>)}
                  </select>
                  {formErrors.gender && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{formErrors.gender}</p>}
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Date de naissance</label>
                  <input
                    type="date"
                    value={editingReg.birth_date ?? ''}
                    readOnly
                    className={formErrors.birth_date ? inputErrorClass : inputClass}
                  />
                  {formErrors.birth_date && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{formErrors.birth_date}</p>}
                </div>
              </div>

              {/* Belt & Category */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Ceinture</label>
                  <input
                    type="text"
                    value={editingReg.belt_grade ?? ''}
                    readOnly
                    placeholder="Associée au dossier athlète"
                    className={formErrors.belt_grade ? inputErrorClass : inputClass}
                  />
                  {formErrors.belt_grade && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{formErrors.belt_grade}</p>}
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Catégorie <span className="text-red-500">*</span></label>
                  <input
                    type="text"
                    value={editingReg.category_name ?? ''}
                    onChange={e => { setEditingReg(r => ({ ...r!, category_name: e.target.value })); setFormErrors(fe => ({ ...fe, category_name: '' })); }}
                    placeholder="Ex: U18 -55kg"
                    className={formErrors.category_name ? inputErrorClass : inputClass}
                  />
                  {formErrors.category_name && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{formErrors.category_name}</p>}
                </div>
              </div>

              {/* Weight & Competition */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Poids (kg)</label>
                  <input
                    type="number"
                    min={20} max={200}
                    value={editingReg.weight ?? ''}
                    readOnly
                    placeholder="Ex: 68"
                    className={formErrors.weight ? inputErrorClass : inputClass}
                  />
                  {formErrors.weight && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{formErrors.weight}</p>}
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Compétition <span className="text-red-500">*</span></label>
                  <select
                    value={editingReg.competition_id ?? selectedComp}
                    onChange={e => { setEditingReg(r => ({ ...r!, competition_id: e.target.value })); setFormErrors(fe => ({ ...fe, competition_id: '' })); }}
                    className={formErrors.competition_id ? inputErrorClass : inputClass}
                  >
                    <option value="">Sélectionner...</option>
                    {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                  {formErrors.competition_id && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{formErrors.competition_id}</p>}
                </div>
              </div>

              {canManageEntries && (
                <>
              {/* Status & Payment */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Statut inscription</label>
                  <select
                    value={editingReg.registration_status ?? 'pending'}
                    onChange={e => setEditingReg(r => ({ ...r!, registration_status: e.target.value as RegistrationStatus }))}
                    className={inputClass}
                  >
                    <option value="pending">En attente</option>
                    <option value="approved">Approuvée</option>
                    <option value="rejected">Rejetée</option>
                    <option value="waitlisted">Liste d&apos;attente</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Statut paiement</label>
                  <select
                    value={editingReg.payment_status ?? 'en_attente'}
                    onChange={e => setEditingReg(r => ({ ...r!, payment_status: e.target.value as PaymentStatus }))}
                    className={inputClass}
                  >
                    <option value="en_attente">En attente</option>
                    <option value="payé">Payé</option>
                    <option value="exonéré">Exonéré</option>
                    <option value="annulé">Annulé</option>
                  </select>
                </div>
              </div>

              {/* Fee Amount */}
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Montant des frais (FCFA)</label>
                <input
                  type="number"
                  min={0}
                  value={editingReg.fee_amount ?? 0}
                  onChange={e => { setEditingReg(r => ({ ...r!, fee_amount: parseFloat(e.target.value) || 0 })); setFormErrors(fe => ({ ...fe, fee_amount: '' })); }}
                  className={formErrors.fee_amount ? inputErrorClass : inputClass}
                />
                {formErrors.fee_amount && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{formErrors.fee_amount}</p>}
              </div>

                </>
              )}

              {/* Medical Cert — replaced checkbox with file upload + expiry */}
              <div className="space-y-3 p-3 rounded-xl bg-navy-50 border border-navy-100">
                <div className="flex items-center gap-2">
                  <FileText size={14} className="text-primary-600 shrink-0" />
                  <span className="text-sm font-600 text-navy-700">Certificat médical</span>
                  {editingReg?.medical_cert_valid && (
                    <span className="ml-auto flex items-center gap-1 text-xs text-green-700 font-600">
                      <CheckCircle2 size={11} /> Valide
                    </span>
                  )}
                  {editingReg?.medical_cert_url && !editingReg?.medical_cert_valid && (
                    <span className="ml-auto flex items-center gap-1 text-xs text-red-600 font-600">
                      <AlertCircle size={11} /> Expiré
                    </span>
                  )}
                </div>

                {/* Existing cert info */}
                {editingReg?.medical_cert_url && (
                  <div className="flex items-center gap-2 p-2 bg-white rounded-lg border border-navy-200 text-xs text-navy-600">
                    <FileText size={11} className="text-navy-400 shrink-0" />
                    <span className="truncate flex-1">Certificat enregistré</span>
                    {editingReg.medical_cert_expiry && (
                      <span className={`font-600 shrink-0 ${editingReg.medical_cert_valid ? 'text-green-700' : 'text-red-600'}`}>
                        Exp. {new Date(editingReg.medical_cert_expiry).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                      </span>
                    )}
                    <a
                      href={editingReg.medical_cert_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary-600 hover:underline shrink-0"
                    >
                      Voir
                    </a>
                  </div>
                )}

                {/* File upload */}
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1">
                    {editingReg?.medical_cert_url ? 'Remplacer le fichier (optionnel)' : 'Téléverser le certificat (PDF, JPG, PNG)'}
                  </label>
                  <label className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-navy-200 bg-white cursor-pointer hover:border-primary-300 transition-colors text-sm text-navy-600">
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
                      className="mt-1 text-xs text-red-500 hover:underline flex items-center gap-1"
                    >
                      <X size={10} /> Annuler la sélection
                    </button>
                  )}
                </div>

                {/* Expiry date */}
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1">
                    <Calendar size={11} className="inline mr-1" />
                    Date d&apos;expiration du certificat
                  </label>
                  <input
                    type="date"
                    value={editingReg?.medical_cert_expiry ?? ''}
                    onChange={e => setEditingReg(r => ({ ...r!, medical_cert_expiry: e.target.value || null }))}
                    className={inputClass}
                  />
                  {editingReg?.medical_cert_expiry && (() => {
                    const today = new Date(); today.setHours(0,0,0,0);
                    const expired = new Date(editingReg.medical_cert_expiry) < today;
                    return expired ? (
                      <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={10} />Ce certificat est expiré</p>
                    ) : (
                      <p className="text-xs text-green-700 mt-1 flex items-center gap-1"><CheckCircle2 size={10} />Certificat valide jusqu&apos;au {new Date(editingReg.medical_cert_expiry).toLocaleDateString('fr-FR')}</p>
                    );
                  })()}
                </div>

                {uploadingCert && (
                  <p className="text-xs text-primary-600 flex items-center gap-1">
                    <RefreshCw size={10} className="animate-spin" /> Téléversement en cours…
                  </p>
                )}
              </div>

              {/* Notes */}
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Notes</label>
                <textarea
                  rows={2}
                  value={editingReg.notes ?? ''}
                  onChange={e => setEditingReg(r => ({ ...r!, notes: e.target.value }))}
                  placeholder="Notes supplémentaires..."
                  className="w-full px-4 py-3 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all bg-white resize-none"
                />
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex flex-col sm:flex-row justify-end gap-3 p-5 border-t border-navy-100 shrink-0 bg-white">
              <button
                onClick={() => { setShowModal(false); setEditingReg(null); setFormErrors({}); setMedicalCertFile(null); }}
                className="w-full sm:w-auto px-5 py-3 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50 transition-all min-h-[48px]"
              >
                Annuler
              </button>
              <button
                onClick={saveRegistration}
                disabled={saving}
                className="w-full sm:w-auto flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-primary-500 text-white text-sm font-600 hover:bg-primary-600 transition-all disabled:opacity-60 min-h-[48px]"
              >
                <Save size={16} />{saving ? 'Sauvegarde...' : 'Sauvegarder'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
