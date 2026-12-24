'use client';
import React, { useState, useEffect, useCallback } from 'react';
import { formatCurrencyXOF } from '@/lib/countryProfile';
import TopBar from '@/components/TopBar';
import { Users, Trophy, FileText, CreditCard, Search, RefreshCw, CheckCircle2, Clock, XCircle, AlertCircle, Shield, ChevronDown, ChevronRight, Calendar, DollarSign, Upload, Eye, Filter, User, Building2,  } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useCoachGuard } from '@/hooks/useCoachGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';

// ─── Types ────────────────────────────────────────────────────────────────────

type ActiveTab = 'athletes' | 'rosters' | 'fees' | 'documents';

interface AssignedAthlete {
  id: string;
  athleteId: string;
  name: string;
  licenseNo: string | null;
  club: string | null;
  belt: string | null;
  status: string | null;
  age: number | null;
  gender: string | null;
  category: string | null;
  weight: string | null;
  assignedAt: string;
}

interface CompetitionDossier {
  id: string;
  clubName: string | null;
  clubCity: string | null;
  competitionId: string | null;
  competitionTitle: string | null;
  competitionDate: string | null;
  dossierStatus: string;
  paymentStatus: string;
  totalFee: number;
  amountPaid: number;
  contactName: string | null;
  contactEmail: string | null;
  submittedAt: string | null;
  registrantsCount?: number;
}

interface Registrant {
  id: string;
  dossierId: string;
  fullName: string;
  licenseNo: string | null;
  registrantRole: string;
  categoryName: string | null;
  beltGrade: string | null;
  regStatus: string;
  feeAmount: number;
  medicalCertValid: boolean;
}

interface FeeRecord {
  id: string;
  label: string;
  athleteName: string | null;
  clubName: string | null;
  eventTitle: string | null;
  amountDue: number;
  amountPaid: number;
  paymentStatus: string;
  dueDate: string | null;
  feeType: string;
}

interface DocumentRecord {
  id: string;
  dossierId: string;
  documentType: string;
  documentName: string;
  fileUrl: string | null;
  isRequired: boolean;
  isValidated: boolean;
  clubName: string | null;
  competitionTitle: string | null;
  createdAt: string;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const ALLOWED_ROLES = ['coach', 'federation', 'maitre', 'club', 'ligue'];

const dossierStatusConfig: Record<string, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  brouillon:  { label: 'Brouillon',  color: 'text-gray-600',   bg: 'bg-gray-100',   icon: Clock },
  soumis:     { label: 'Soumis',     color: 'text-blue-700',   bg: 'bg-blue-100',   icon: Upload },
  validé:     { label: 'Validé',     color: 'text-green-700',  bg: 'bg-green-100',  icon: CheckCircle2 },
  rejeté:     { label: 'Rejeté',     color: 'text-red-700',    bg: 'bg-red-100',    icon: XCircle },
  annulé:     { label: 'Annulé',     color: 'text-orange-700', bg: 'bg-orange-100', icon: AlertCircle },
};

const paymentStatusConfig: Record<string, { label: string; color: string; bg: string }> = {
  en_attente: { label: 'En attente', color: 'text-amber-700',  bg: 'bg-amber-100' },
  payé:       { label: 'Payé',       color: 'text-green-700',  bg: 'bg-green-100' },
  exonéré:    { label: 'Exonéré',    color: 'text-blue-700',   bg: 'bg-blue-100' },
  annulé:     { label: 'Annulé',     color: 'text-red-700',    bg: 'bg-red-100' },
};

const beltStyles: Record<string, string> = {
  blanche: 'bg-gray-100 text-gray-700',
  jaune:   'bg-yellow-100 text-yellow-700',
  orange:  'bg-orange-100 text-orange-700',
  verte:   'bg-green-100 text-green-700',
  bleue:   'bg-blue-100 text-blue-700',
  rouge:   'bg-red-100 text-red-700',
  '1dan':  'bg-gray-900 text-white',
  '2dan':  'bg-gray-900 text-white',
  '3dan':  'bg-gray-900 text-white',
  '4dan':  'bg-gray-900 text-white',
  '5dan':  'bg-gray-900 text-white',
  '6dan':  'bg-gray-900 text-white',
};

const docTypeLabels: Record<string, string> = {
  liste_officielle:    'Liste Officielle',
  certificats_medicaux:'Certificats Médicaux',
  licences:            'Licences',
  autorisation:        'Autorisation',
  autre:               'Autre',
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function CoachTeamDashboardPage() {
  const { user, profile, role, loading: authLoading, isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useCoachGuard();
  const supabase = createClient();
  const { toasts, removeToast, error: toastError } = useToast();

  const [activeTab, setActiveTab] = useState<ActiveTab>('athletes');
  const [athletes, setAthletes] = useState<AssignedAthlete[]>([]);
  const [dossiers, setDossiers] = useState<CompetitionDossier[]>([]);
  const [registrants, setRegistrants] = useState<Registrant[]>([]);
  const [fees, setFees] = useState<FeeRecord[]>([]);
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedDossier, setExpandedDossier] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const isAllowed = !authLoading && (isSuperAdmin || (profile && ALLOWED_ROLES.includes(profile.role)));

  // ─── Data Fetching ──────────────────────────────────────────────────────────

  const fetchAthletes = useCallback(async () => {
    if (!user) return;
    const { data, error } = await supabase
      .from('coach_athlete_roster')
      .select(`
        id,
        athlete_id,
        assigned_at,
        athlete:athletes(id, name, license_no, club, belt, status, age, gender, category, weight)`)
      .eq('is_active', true)
      .order('assigned_at', { ascending: false });
    if (error) { toastError('Erreur chargement athlètes'); return; }
    setAthletes((data || []).map((r: any) => ({
      id: r.id,
      athleteId: r.athlete_id,
      name: r.athlete?.name ?? '—',
      licenseNo: r.athlete?.license_no ?? null,
      club: r.athlete?.club ?? null,
      belt: r.athlete?.belt ?? null,
      status: r.athlete?.status ?? null,
      age: r.athlete?.age ?? null,
      gender: r.athlete?.gender ?? null,
      category: r.athlete?.category ?? null,
      weight: r.athlete?.weight ?? null,
      assignedAt: r.assigned_at,
    })));
  }, [user]);

  const fetchDossiers = useCallback(async () => {
    const { data, error } = await supabase
      .from('club_competition_dossiers')
      .select(`
        id, club_name, club_city, competition_id, dossier_status, payment_status,
        total_fee, amount_paid, contact_name, contact_email, submitted_at,
        competition:competitions(id, title:name, date_start)`)
      .order('created_at', { ascending: false });
    if (error) { toastError('Erreur chargement dossiers'); return; }
    setDossiers((data || []).map((d: any) => ({
      id: d.id,
      clubName: d.club_name,
      clubCity: d.club_city,
      competitionId: d.competition_id,
      competitionTitle: d.competition?.title ?? null,
      competitionDate: d.competition?.date_start ?? null,
      dossierStatus: d.dossier_status,
      paymentStatus: d.payment_status,
      totalFee: Number(d.total_fee) || 0,
      amountPaid: Number(d.amount_paid) || 0,
      contactName: d.contact_name,
      contactEmail: d.contact_email,
      submittedAt: d.submitted_at,
    })));
  }, []);

  const fetchRegistrants = useCallback(async () => {
    const { data, error } = await supabase
      .from('club_competition_registrants')
      .select('id, dossier_id, full_name, license_no, registrant_role, category_name, belt_grade, reg_status, fee_amount, medical_cert_valid')
      .order('created_at', { ascending: false });
    if (error) { toastError('Erreur chargement inscrits'); return; }
    setRegistrants((data || []).map((r: any) => ({
      id: r.id,
      dossierId: r.dossier_id,
      fullName: r.full_name,
      licenseNo: r.license_no,
      registrantRole: r.registrant_role,
      categoryName: r.category_name,
      beltGrade: r.belt_grade,
      regStatus: r.reg_status,
      feeAmount: Number(r.fee_amount) || 0,
      medicalCertValid: r.medical_cert_valid ?? false,
    })));
  }, []);

  const fetchFees = useCallback(async () => {
    const { data, error } = await supabase
      .from('participation_fees')
      .select(`
        id, label, amount_due, amount_paid, payment_status, due_date, fee_type,
        athlete:athletes!participation_fees_athlete_id_fkey(name),
        event:tkd_events!participation_fees_event_id_fkey(title)`)
      .order('created_at', { ascending: false });
    if (error) { toastError('Erreur chargement frais'); return; }
    setFees((data || []).map((f: any) => ({
      id: f.id,
      label: f.label,
      athleteName: f.athlete?.name ?? null,
      clubName: null,
      eventTitle: f.event?.title ?? null,
      amountDue: Number(f.amount_due) || 0,
      amountPaid: Number(f.amount_paid) || 0,
      paymentStatus: f.payment_status,
      dueDate: f.due_date,
      feeType: f.fee_type,
    })));
  }, []);

  const fetchDocuments = useCallback(async () => {
    const { data, error } = await supabase
      .from('club_registration_documents')
      .select(`
        id, dossier_id, document_type, document_name, file_url, is_required, is_validated, created_at,
        dossier:club_competition_dossiers(club_name, competition:competitions(title:name))`)
      .order('created_at', { ascending: false });
    if (error) { toastError('Erreur chargement documents'); return; }
    setDocuments((data || []).map((d: any) => ({
      id: d.id,
      dossierId: d.dossier_id,
      documentType: d.document_type,
      documentName: d.document_name,
      fileUrl: d.file_url,
      isRequired: d.is_required,
      isValidated: d.is_validated,
      clubName: d.dossier?.club_name ?? null,
      competitionTitle: d.dossier?.competition?.title ?? null,
      createdAt: d.created_at,
    })));
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    await Promise.all([fetchAthletes(), fetchDossiers(), fetchRegistrants(), fetchFees(), fetchDocuments()]);
    setLoading(false);
  }, [fetchAthletes, fetchDossiers, fetchRegistrants, fetchFees, fetchDocuments]);

  useEffect(() => {
    if (!user || authLoading) return;
    loadAll();
  }, [user, authLoading]);

  // ─── Computed KPIs ──────────────────────────────────────────────────────────

  const totalAthletes = athletes.length;
  const totalDossiers = dossiers.length;
  const pendingFees = fees.filter(f => f.paymentStatus === 'en_attente').reduce((s, f) => s + (f.amountDue - f.amountPaid), 0);
  const missingDocs = documents.filter(d => d.isRequired && !d.isValidated).length;

  // ─── Filtered Data ──────────────────────────────────────────────────────────

  const filteredAthletes = athletes.filter(a =>
    a.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (a.club ?? '').toLowerCase().includes(searchQuery.toLowerCase()) ||
    (a.category ?? '').toLowerCase().includes(searchQuery.toLowerCase())
  );

  const filteredDossiers = dossiers.filter(d => {
    const matchSearch =
      (d.clubName ?? '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (d.competitionTitle ?? '').toLowerCase().includes(searchQuery.toLowerCase());
    const matchStatus = statusFilter === 'all' || d.dossierStatus === statusFilter;
    return matchSearch && matchStatus;
  });

  const filteredFees = fees.filter(f => {
    const matchSearch =
      f.label.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (f.athleteName ?? '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (f.eventTitle ?? '').toLowerCase().includes(searchQuery.toLowerCase());
    const matchStatus = statusFilter === 'all' || f.paymentStatus === statusFilter;
    return matchSearch && matchStatus;
  });

  const filteredDocuments = documents.filter(d => {
    const matchSearch =
      d.documentName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (d.clubName ?? '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (d.competitionTitle ?? '').toLowerCase().includes(searchQuery.toLowerCase());
    const matchStatus = statusFilter === 'all'
      ? true
      : statusFilter === 'validated' ? d.isValidated
      : statusFilter === 'pending' ? (!d.isValidated && d.isRequired)
      : true;
    return matchSearch && matchStatus;
  });

  // ─── Access Guard ───────────────────────────────────────────────────────────

  if (authLoading || loading) {
    return (
      <div className="min-h-screen bg-navy-50">
        <TopBar />
        <div className="flex items-center justify-center h-[calc(100vh-64px)]">
          <div className="text-center">
            <div className="w-10 h-10 border-4 border-primary-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
            <p className="text-navy-500 text-sm">Chargement du tableau de bord...</p>
          </div>
        </div>
      </div>
    );
  }

  if (!user || !isAllowed) {
    return (
      <div className="min-h-screen bg-navy-50">
        <TopBar />
        <div className="flex items-center justify-center h-[calc(100vh-64px)]">
          <div className="text-center max-w-sm">
            <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <Shield size={28} className="text-red-500" />
            </div>
            <h2 className="text-xl font-700 text-navy-800 mb-2">Accès Restreint</h2>
            <p className="text-navy-500 text-sm">
              Cette page est réservée aux coachs et administrateurs.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <ToastContainer toasts={toasts} onRemove={removeToast} />

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-800 text-navy-900">Tableau de Bord Coach — Équipe</h1>
            <p className="text-navy-500 text-sm mt-1">
              Athlètes assignés, dossiers de compétition, frais et documents par équipe
            </p>
          </div>
          <button
            onClick={loadAll}
            className="flex items-center gap-2 px-4 py-2 rounded-lg border border-navy-200 text-navy-600 text-sm font-600 hover:bg-navy-100 transition-colors"
          >
            <RefreshCw size={15} />
            Actualiser
          </button>
        </div>

        {/* ── KPI Cards ── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {[
            {
              label: 'Athlètes Assignés',
              value: totalAthletes,
              icon: Users,
              color: 'text-purple-600',
              bg: 'bg-purple-100',
              sub: `${athletes.filter(a => a.status === 'actif').length} actifs`,
            },
            {
              label: 'Dossiers Compétition',
              value: totalDossiers,
              icon: Trophy,
              color: 'text-blue-600',
              bg: 'bg-blue-100',
              sub: `${dossiers.filter(d => d.dossierStatus === 'validé').length} validés`,
            },
            {
              label: 'Frais en Attente',
              value: formatCurrencyXOF(pendingFees),
              icon: CreditCard,
              color: pendingFees > 0 ? 'text-amber-600' : 'text-green-600',
              bg: pendingFees > 0 ? 'bg-amber-100' : 'bg-green-100',
              sub: `${fees.filter(f => f.paymentStatus === 'en_attente').length} impayés`,
            },
            {
              label: 'Documents Manquants',
              value: missingDocs,
              icon: FileText,
              color: missingDocs > 0 ? 'text-red-600' : 'text-green-600',
              bg: missingDocs > 0 ? 'bg-red-100' : 'bg-green-100',
              sub: `${documents.filter(d => d.isValidated).length} validés`,
            },
          ].map((kpi, i) => (
            <div key={`kpi-${i}`} className="bg-white rounded-xl border border-navy-200 p-5 card-shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <div className={`w-10 h-10 rounded-lg ${kpi.bg} flex items-center justify-center`}>
                  <kpi.icon size={20} className={kpi.color} />
                </div>
              </div>
              <p className="text-2xl font-800 text-navy-900">{kpi.value}</p>
              <p className="text-xs text-navy-500 mt-0.5">{kpi.label}</p>
              <p className="text-xs text-navy-400 mt-1">{kpi.sub}</p>
            </div>
          ))}
        </div>

        {/* ── Tabs ── */}
        <div className="flex gap-1 bg-navy-100 rounded-xl p-1 mb-6 w-fit overflow-x-auto">
          {([
            { key: 'athletes',  label: 'Athlètes',    icon: Users },
            { key: 'rosters',   label: 'Dossiers',    icon: Trophy },
            { key: 'fees',      label: 'Frais',       icon: CreditCard },
            { key: 'documents', label: 'Documents',   icon: FileText },
          ] as { key: ActiveTab; label: string; icon: React.ElementType }[]).map(tab => (
            <button
              key={tab.key}
              onClick={() => { setActiveTab(tab.key); setSearchQuery(''); setStatusFilter('all'); }}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-600 transition-all whitespace-nowrap ${
                activeTab === tab.key
                  ? 'bg-white text-primary-600 card-shadow-sm'
                  : 'text-navy-500 hover:text-navy-700'
              }`}
            >
              <tab.icon size={15} />
              {tab.label}
            </button>
          ))}
        </div>

        {/* ── Search + Filter Bar ── */}
        <div className="flex flex-col sm:flex-row gap-3 mb-6">
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
            <input
              type="text"
              placeholder="Rechercher..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
            />
          </div>
          {activeTab !== 'athletes' && (
            <div className="relative">
              <Filter size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value)}
                className="pl-8 pr-8 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-700 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300 appearance-none"
              >
                <option value="all">Tous les statuts</option>
                {activeTab === 'rosters' && (
                  <>
                    <option value="brouillon">Brouillon</option>
                    <option value="soumis">Soumis</option>
                    <option value="validé">Validé</option>
                    <option value="rejeté">Rejeté</option>
                  </>
                )}
                {activeTab === 'fees' && (
                  <>
                    <option value="en_attente">En attente</option>
                    <option value="payé">Payé</option>
                    <option value="exonéré">Exonéré</option>
                  </>
                )}
                {activeTab === 'documents' && (
                  <>
                    <option value="validated">Validés</option>
                    <option value="pending">En attente</option>
                  </>
                )}
              </select>
            </div>
          )}
        </div>

        {/* ══════════════════════════════════════════════════════════════════════
            TAB: ATHLETES
        ══════════════════════════════════════════════════════════════════════ */}
        {activeTab === 'athletes' && (
          <div className="bg-white rounded-xl border border-navy-200 card-shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-navy-100 flex items-center justify-between">
              <h2 className="text-base font-700 text-navy-800">
                Athlètes Assignés
                <span className="ml-2 text-xs font-500 text-navy-400 bg-navy-100 px-2 py-0.5 rounded-full">
                  {filteredAthletes.length}
                </span>
              </h2>
            </div>

            {filteredAthletes.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <div className="w-14 h-14 bg-navy-100 rounded-full flex items-center justify-center mb-4">
                  <Users size={24} className="text-navy-400" />
                </div>
                <p className="text-navy-600 font-600 mb-1">Aucun athlète assigné</p>
                <p className="text-navy-400 text-sm">Les athlètes de votre roster apparaîtront ici.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-navy-50 border-b border-navy-100">
                      <th className="text-left px-6 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Athlète</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Club</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Catégorie</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Ceinture</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Statut</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Assigné le</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-50">
                    {filteredAthletes.map(a => (
                      <tr key={a.id} className="hover:bg-navy-50/50 transition-colors">
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full bg-purple-100 flex items-center justify-center flex-shrink-0">
                              <User size={14} className="text-purple-600" />
                            </div>
                            <div>
                              <p className="font-600 text-navy-800">{a.name}</p>
                              {a.licenseNo && <p className="text-xs text-navy-400">{a.licenseNo}</p>}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-4">
                          <div className="flex items-center gap-1.5 text-navy-600">
                            <Building2 size={13} className="text-navy-400" />
                            {a.club ?? '—'}
                          </div>
                        </td>
                        <td className="px-4 py-4 text-navy-600">{a.category ?? '—'}</td>
                        <td className="px-4 py-4">
                          {a.belt ? (
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-600 ${beltStyles[a.belt] ?? 'bg-navy-100 text-navy-600'}`}>
                              {a.belt}
                            </span>
                          ) : '—'}
                        </td>
                        <td className="px-4 py-4">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 ${
                            a.status === 'actif' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'
                          }`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${a.status === 'actif' ? 'bg-green-500' : 'bg-gray-400'}`} />
                            {a.status ?? '—'}
                          </span>
                        </td>
                        <td className="px-4 py-4 text-navy-500 text-xs">
                          {a.assignedAt ? new Date(a.assignedAt).toLocaleDateString('fr-FR') : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════════
            TAB: COMPETITION ROSTERS (DOSSIERS)
        ══════════════════════════════════════════════════════════════════════ */}
        {activeTab === 'rosters' && (
          <div className="space-y-4">
            {filteredDossiers.length === 0 ? (
              <div className="bg-white rounded-xl border border-navy-200 card-shadow-sm flex flex-col items-center justify-center py-16 text-center">
                <div className="w-14 h-14 bg-navy-100 rounded-full flex items-center justify-center mb-4">
                  <Trophy size={24} className="text-navy-400" />
                </div>
                <p className="text-navy-600 font-600 mb-1">Aucun dossier de compétition</p>
                <p className="text-navy-400 text-sm">Les dossiers d'inscription aux compétitions apparaîtront ici.</p>
              </div>
            ) : (
              filteredDossiers.map(dossier => {
                const dossierRegs = registrants.filter(r => r.dossierId === dossier.id);
                const isExpanded = expandedDossier === dossier.id;
                const statusCfg = dossierStatusConfig[dossier.dossierStatus] ?? dossierStatusConfig['brouillon'];
                const payCfg = paymentStatusConfig[dossier.paymentStatus] ?? paymentStatusConfig['en_attente'];
                const balance = dossier.totalFee - dossier.amountPaid;

                return (
                  <div key={dossier.id} className="bg-white rounded-xl border border-navy-200 card-shadow-sm overflow-hidden">
                    {/* Dossier Header */}
                    <button
                      onClick={() => setExpandedDossier(isExpanded ? null : dossier.id)}
                      className="w-full px-6 py-4 flex items-center justify-between hover:bg-navy-50/50 transition-colors text-left"
                    >
                      <div className="flex items-center gap-4 flex-1 min-w-0">
                        <div className="w-10 h-10 rounded-lg bg-blue-100 flex items-center justify-center flex-shrink-0">
                          <Trophy size={18} className="text-blue-600" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-700 text-navy-800 truncate">
                            {dossier.competitionTitle ?? 'Compétition'}
                          </p>
                          <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                            {dossier.clubName && (
                              <span className="flex items-center gap-1 text-xs text-navy-500">
                                <Building2 size={11} />
                                {dossier.clubName}
                              </span>
                            )}
                            {dossier.competitionDate && (
                              <span className="flex items-center gap-1 text-xs text-navy-500">
                                <Calendar size={11} />
                                {new Date(dossier.competitionDate).toLocaleDateString('fr-FR')}
                              </span>
                            )}
                            <span className="text-xs text-navy-400">
                              {dossierRegs.length} inscrit{dossierRegs.length !== 1 ? 's' : ''}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 flex-shrink-0 ml-4">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-600 ${statusCfg.bg} ${statusCfg.color}`}>
                          <statusCfg.icon size={11} />
                          {statusCfg.label}
                        </span>
                        <span className={`hidden sm:inline-flex items-center px-2.5 py-1 rounded-full text-xs font-600 ${payCfg.bg} ${payCfg.color}`}>
                          {payCfg.label}
                        </span>
                        {balance > 0 && (
                          <span className="hidden sm:inline-flex items-center gap-1 text-xs font-700 text-amber-700 bg-amber-100 px-2.5 py-1 rounded-full">
                            <DollarSign size={11} />
                            {formatCurrencyXOF(balance)}
                          </span>
                        )}
                        {isExpanded ? <ChevronDown size={16} className="text-navy-400" /> : <ChevronRight size={16} className="text-navy-400" />}
                      </div>
                    </button>

                    {/* Expanded Registrants */}
                    {isExpanded && (
                      <div className="border-t border-navy-100">
                        {/* Fee Summary Row */}
                        <div className="px-6 py-3 bg-navy-50/60 flex flex-wrap gap-6 text-sm">
                          <div>
                            <span className="text-navy-400 text-xs">Total frais</span>
                            <p className="font-700 text-navy-800">{formatCurrencyXOF(dossier.totalFee)}</p>
                          </div>
                          <div>
                            <span className="text-navy-400 text-xs">Payé</span>
                            <p className="font-700 text-green-700">{formatCurrencyXOF(dossier.amountPaid)}</p>
                          </div>
                          <div>
                            <span className="text-navy-400 text-xs">Solde</span>
                            <p className={`font-700 ${balance > 0 ? 'text-amber-700' : 'text-green-700'}`}>
                              {formatCurrencyXOF(balance)}
                            </p>
                          </div>
                          {dossier.contactName && (
                            <div>
                              <span className="text-navy-400 text-xs">Contact</span>
                              <p className="font-600 text-navy-700">{dossier.contactName}</p>
                            </div>
                          )}
                        </div>

                        {dossierRegs.length === 0 ? (
                          <div className="px-6 py-8 text-center text-navy-400 text-sm">
                            Aucun inscrit dans ce dossier.
                          </div>
                        ) : (
                          <div className="overflow-x-auto">
                            <table className="w-full text-sm">
                              <thead>
                                <tr className="border-b border-navy-100">
                                  <th className="text-left px-6 py-2.5 text-xs font-700 text-navy-500 uppercase tracking-wide">Nom</th>
                                  <th className="text-left px-4 py-2.5 text-xs font-700 text-navy-500 uppercase tracking-wide">Rôle</th>
                                  <th className="text-left px-4 py-2.5 text-xs font-700 text-navy-500 uppercase tracking-wide">Catégorie</th>
                                  <th className="text-left px-4 py-2.5 text-xs font-700 text-navy-500 uppercase tracking-wide">Cert. Médical</th>
                                  <th className="text-left px-4 py-2.5 text-xs font-700 text-navy-500 uppercase tracking-wide">Frais</th>
                                  <th className="text-left px-4 py-2.5 text-xs font-700 text-navy-500 uppercase tracking-wide">Statut</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-navy-50">
                                {dossierRegs.map(reg => (
                                  <tr key={reg.id} className="hover:bg-navy-50/40 transition-colors">
                                    <td className="px-6 py-3">
                                      <p className="font-600 text-navy-800">{reg.fullName}</p>
                                      {reg.licenseNo && <p className="text-xs text-navy-400">{reg.licenseNo}</p>}
                                    </td>
                                    <td className="px-4 py-3">
                                      <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-600 ${
                                        reg.registrantRole === 'coach' ?'bg-purple-100 text-purple-700'
                                          : reg.registrantRole === 'chef_équipe' ?'bg-blue-100 text-blue-700' :'bg-navy-100 text-navy-700'
                                      }`}>
                                        {reg.registrantRole === 'compétiteur' ? 'Compétiteur'
                                          : reg.registrantRole === 'coach'? 'Coach' :'Chef d\'équipe'}
                                      </span>
                                    </td>
                                    <td className="px-4 py-3 text-navy-600 text-xs">{reg.categoryName ?? '—'}</td>
                                    <td className="px-4 py-3">
                                      {reg.medicalCertValid ? (
                                        <span className="flex items-center gap-1 text-green-700 text-xs font-600">
                                          <CheckCircle2 size={13} /> Valide
                                        </span>
                                      ) : (
                                        <span className="flex items-center gap-1 text-red-600 text-xs font-600">
                                          <XCircle size={13} /> Manquant
                                        </span>
                                      )}
                                    </td>
                                    <td className="px-4 py-3 font-600 text-navy-700 text-xs">
                                      {formatCurrencyXOF(reg.feeAmount)}
                                    </td>
                                    <td className="px-4 py-3">
                                      <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-600 ${
                                        dossierStatusConfig[reg.regStatus]?.bg ?? 'bg-navy-100'
                                      } ${dossierStatusConfig[reg.regStatus]?.color ?? 'text-navy-600'}`}>
                                        {dossierStatusConfig[reg.regStatus]?.label ?? reg.regStatus}
                                      </span>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════════
            TAB: FEES
        ══════════════════════════════════════════════════════════════════════ */}
        {activeTab === 'fees' && (
          <div className="bg-white rounded-xl border border-navy-200 card-shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-navy-100 flex items-center justify-between flex-wrap gap-3">
              <h2 className="text-base font-700 text-navy-800">
                Frais de Participation
                <span className="ml-2 text-xs font-500 text-navy-400 bg-navy-100 px-2 py-0.5 rounded-full">
                  {filteredFees.length}
                </span>
              </h2>
              <div className="flex items-center gap-4 text-sm">
                <span className="text-navy-500">
                  Total dû:{' '}
                  <span className="font-700 text-navy-800">
                    {formatCurrencyXOF(filteredFees.reduce((s, f) => s + f.amountDue, 0))}
                  </span>
                </span>
                <span className="text-navy-500">
                  Payé:{' '}
                  <span className="font-700 text-green-700">
                    {formatCurrencyXOF(filteredFees.reduce((s, f) => s + f.amountPaid, 0))}
                  </span>
                </span>
              </div>
            </div>

            {filteredFees.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <div className="w-14 h-14 bg-navy-100 rounded-full flex items-center justify-center mb-4">
                  <CreditCard size={24} className="text-navy-400" />
                </div>
                <p className="text-navy-600 font-600 mb-1">Aucun frais enregistré</p>
                <p className="text-navy-400 text-sm">Les frais de participation apparaîtront ici.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-navy-50 border-b border-navy-100">
                      <th className="text-left px-6 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Libellé</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Athlète / Club</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Événement</th>
                      <th className="text-right px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Montant dû</th>
                      <th className="text-right px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Payé</th>
                      <th className="text-right px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Solde</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Échéance</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Statut</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-50">
                    {filteredFees.map(fee => {
                      const balance = fee.amountDue - fee.amountPaid;
                      const payCfg = paymentStatusConfig[fee.paymentStatus] ?? paymentStatusConfig['en_attente'];
                      return (
                        <tr key={fee.id} className="hover:bg-navy-50/50 transition-colors">
                          <td className="px-6 py-4">
                            <p className="font-600 text-navy-800">{fee.label}</p>
                            <p className="text-xs text-navy-400 capitalize">{fee.feeType?.replace(/_/g, ' ')}</p>
                          </td>
                          <td className="px-4 py-4 text-navy-600">
                            {fee.athleteName ?? fee.clubName ?? '—'}
                          </td>
                          <td className="px-4 py-4 text-navy-500 text-xs">{fee.eventTitle ?? '—'}</td>
                          <td className="px-4 py-4 text-right font-600 text-navy-800">{formatCurrencyXOF(fee.amountDue)}</td>
                          <td className="px-4 py-4 text-right font-600 text-green-700">{formatCurrencyXOF(fee.amountPaid)}</td>
                          <td className={`px-4 py-4 text-right font-700 ${balance > 0 ? 'text-amber-700' : 'text-green-700'}`}>
                            {formatCurrencyXOF(balance)}
                          </td>
                          <td className="px-4 py-4 text-navy-500 text-xs">
                            {fee.dueDate ? new Date(fee.dueDate).toLocaleDateString('fr-FR') : '—'}
                          </td>
                          <td className="px-4 py-4">
                            <span className={`inline-flex px-2.5 py-1 rounded-full text-xs font-600 ${payCfg.bg} ${payCfg.color}`}>
                              {payCfg.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════════
            TAB: DOCUMENTS
        ══════════════════════════════════════════════════════════════════════ */}
        {activeTab === 'documents' && (
          <div className="bg-white rounded-xl border border-navy-200 card-shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-navy-100 flex items-center justify-between flex-wrap gap-3">
              <h2 className="text-base font-700 text-navy-800">
                Documents Soumis
                <span className="ml-2 text-xs font-500 text-navy-400 bg-navy-100 px-2 py-0.5 rounded-full">
                  {filteredDocuments.length}
                </span>
              </h2>
              <div className="flex items-center gap-4 text-sm">
                <span className="flex items-center gap-1.5 text-green-700">
                  <CheckCircle2 size={13} />
                  {documents.filter(d => d.isValidated).length} validés
                </span>
                <span className="flex items-center gap-1.5 text-red-600">
                  <AlertCircle size={13} />
                  {documents.filter(d => d.isRequired && !d.isValidated).length} requis manquants
                </span>
              </div>
            </div>

            {filteredDocuments.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <div className="w-14 h-14 bg-navy-100 rounded-full flex items-center justify-center mb-4">
                  <FileText size={24} className="text-navy-400" />
                </div>
                <p className="text-navy-600 font-600 mb-1">Aucun document trouvé</p>
                <p className="text-navy-400 text-sm">Les documents soumis par les équipes apparaîtront ici.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-navy-50 border-b border-navy-100">
                      <th className="text-left px-6 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Document</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Type</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Club</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Compétition</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Requis</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Statut</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Fichier</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-50">
                    {filteredDocuments.map(doc => (
                      <tr key={doc.id} className="hover:bg-navy-50/50 transition-colors">
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-lg bg-navy-100 flex items-center justify-center flex-shrink-0">
                              <FileText size={14} className="text-navy-500" />
                            </div>
                            <p className="font-600 text-navy-800 text-sm">{doc.documentName}</p>
                          </div>
                        </td>
                        <td className="px-4 py-4">
                          <span className="text-xs text-navy-600 bg-navy-100 px-2 py-0.5 rounded-full font-500">
                            {docTypeLabels[doc.documentType] ?? doc.documentType}
                          </span>
                        </td>
                        <td className="px-4 py-4 text-navy-600 text-xs">{doc.clubName ?? '—'}</td>
                        <td className="px-4 py-4 text-navy-500 text-xs">{doc.competitionTitle ?? '—'}</td>
                        <td className="px-4 py-4">
                          {doc.isRequired ? (
                            <span className="flex items-center gap-1 text-xs font-600 text-red-600">
                              <AlertCircle size={12} /> Requis
                            </span>
                          ) : (
                            <span className="text-xs text-navy-400">Optionnel</span>
                          )}
                        </td>
                        <td className="px-4 py-4">
                          {doc.isValidated ? (
                            <span className="flex items-center gap-1.5 text-xs font-600 text-green-700 bg-green-100 px-2.5 py-1 rounded-full">
                              <CheckCircle2 size={12} /> Validé
                            </span>
                          ) : (
                            <span className="flex items-center gap-1.5 text-xs font-600 text-amber-700 bg-amber-100 px-2.5 py-1 rounded-full">
                              <Clock size={12} /> En attente
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-4">
                          {doc.fileUrl ? (
                            <a
                              href={doc.fileUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center gap-1.5 text-xs font-600 text-primary-600 hover:text-primary-700 transition-colors"
                            >
                              <Eye size={13} /> Voir
                            </a>
                          ) : (
                            <span className="text-xs text-navy-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

      </div>
    </div>
  );
}
