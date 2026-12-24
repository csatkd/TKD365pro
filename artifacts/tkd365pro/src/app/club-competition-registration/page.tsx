'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { formatCurrencyXOF } from '@/lib/countryProfile';
import TopBar from '@/components/TopBar';
import { Users, UserCheck, Tag, CreditCard, FileText, Plus, X, Search, RefreshCw, Shield, CheckCircle2, Clock, AlertCircle, XCircle, Save, Send, Trash2, Edit2, Award, Scale, Calendar, Mail, Stethoscope, Upload, Eye, Download, History, ChevronDown, ChevronRight, File, FilePlus, Sparkles, ScanLine, ChevronUp } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useChat } from '@/lib/hooks/useChat';
import { useClubGuard } from '@/hooks/useClubGuard';

// ─── Types ────────────────────────────────────────────────────────────────────

type DossierStatus = 'brouillon' | 'soumis' | 'validé' | 'rejeté' | 'annulé';
type PaymentStatus = 'en_attente' | 'payé' | 'exonéré' | 'annulé';
type RegistrantRole = 'compétiteur' | 'coach' | 'chef_équipe';
type ActiveTab = 'dossiers' | 'registrants' | 'categories' | 'fees' | 'documents';

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  date_start: string;
  date_end: string | null;
  location: string | null;
  registration_deadline: string | null;
}

interface CompetitionCategory {
  id: string;
  competition_id: string;
  name: string;
  comp_type: string;
  gender: string;
  age_group: string | null;
  weight_min: number | null;
  weight_max: number | null;
  weight_label: string | null;
  max_participants: number;
}

interface Dossier {
  id: string;
  club_id: string | null;
  competition_id: string | null;
  competition_name?: string;
  submitted_by: string | null;
  dossier_status: DossierStatus;
  payment_status: PaymentStatus;
  total_fee: number;
  amount_paid: number;
  payment_reference: string | null;
  payment_date: string | null;
  club_name: string | null;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  notes: string | null;
  submitted_at: string | null;
  created_at: string;
}

interface Registrant {
  id: string;
  dossier_id: string;
  competition_id: string | null;
  full_name: string;
  license_no: string | null;
  gender: string;
  birth_date: string | null;
  belt_grade: string | null;
  weight: number | null;
  category_id: string | null;
  category_name: string | null;
  age_group: string | null;
  registrant_role: RegistrantRole;
  medical_cert_valid: boolean;
  passport_no: string | null;
  nationality: string;
  reg_status: DossierStatus;
  fee_amount: number;
  notes: string | null;
  created_at: string;
}

interface RegistrationDocument {
  id: string;
  dossier_id: string;
  document_type: string;
  document_name: string;
  file_url: string | null;
  file_path: string | null;
  file_size: number | null;
  mime_type: string | null;
  version: number;
  parent_doc_id: string | null;
  is_latest: boolean;
  version_label: string | null;
  is_required: boolean;
  is_validated: boolean;
  notes: string | null;
  uploaded_by: string | null;
  created_at: string;
}

interface DossierFormData {
  competition_id: string;
  club_name: string;
  contact_name: string;
  contact_email: string;
  contact_phone: string;
  notes: string;
}

interface RegistrantFormData {
  full_name: string;
  license_no: string;
  gender: string;
  birth_date: string;
  belt_grade: string;
  weight: string;
  category_id: string;
  category_name: string;
  age_group: string;
  registrant_role: RegistrantRole;
  medical_cert_valid: boolean;
  passport_no: string;
  nationality: string;
  fee_amount: string;
  notes: string;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const dossierStatusConfig: Record<DossierStatus, { label: string; color: string; bg: string; dot: string; icon: React.ElementType }> = {
  brouillon: { label: 'Brouillon',  color: 'text-navy-600',  bg: 'bg-navy-100',  dot: 'bg-navy-400',  icon: Clock },
  soumis:    { label: 'Soumis',     color: 'text-blue-700',  bg: 'bg-blue-100',  dot: 'bg-blue-500',  icon: Send },
  validé:    { label: 'Validé',     color: 'text-green-700', bg: 'bg-green-100', dot: 'bg-green-500', icon: CheckCircle2 },
  rejeté:    { label: 'Rejeté',     color: 'text-red-700',   bg: 'bg-red-100',   dot: 'bg-red-500',   icon: XCircle },
  annulé:    { label: 'Annulé',     color: 'text-gray-600',  bg: 'bg-gray-100',  dot: 'bg-gray-400',  icon: XCircle },
};

const paymentStatusConfig: Record<PaymentStatus, { label: string; color: string; bg: string }> = {
  en_attente: { label: 'En attente', color: 'text-amber-700', bg: 'bg-amber-100' },
  payé:       { label: 'Payé',       color: 'text-green-700', bg: 'bg-green-100' },
  exonéré:    { label: 'Exonéré',    color: 'text-blue-700',  bg: 'bg-blue-100' },
  annulé:     { label: 'Annulé',     color: 'text-gray-600',  bg: 'bg-gray-100' },
};

const roleConfig: Record<RegistrantRole, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  'compétiteur': { label: 'Compétiteur', color: 'text-primary-700', bg: 'bg-primary-100', icon: Award },
  'coach':       { label: 'Coach',       color: 'text-blue-700',    bg: 'bg-blue-100',    icon: UserCheck },
  'chef_équipe': { label: "Chef d'équipe", color: 'text-purple-700', bg: 'bg-purple-100', icon: Shield },
};

const BELT_OPTIONS = ['Blanche','Jaune','Orange','Verte','Bleue','Rouge','1er Dan','2e Dan','3e Dan','4e Dan','5e Dan','6e Dan'];
const ALLOWED_ROLES = ['club', 'federation', 'ligue'];
const DOCUMENT_TYPES = [
  { value: 'liste_officielle', label: 'Liste officielle' },
  { value: 'certificats_medicaux', label: 'Certificats médicaux' },
  { value: 'licences', label: 'Licences sportives' },
  { value: 'autorisation', label: 'Autorisation parentale' },
  { value: 'autre', label: 'Autre document' },
];

const tabs: { key: ActiveTab; label: string; icon: React.ElementType }[] = [
  { key: 'dossiers',    label: 'Dossiers',       icon: FileText },
  { key: 'registrants', label: 'Participants',   icon: Users },
  { key: 'categories',  label: 'Catégories',     icon: Tag },
  { key: 'fees',        label: 'Frais',          icon: CreditCard },
  { key: 'documents',   label: 'Documents',      icon: Upload },
];

const defaultDossierForm: DossierFormData = {
  competition_id: '', club_name: '', contact_name: '', contact_email: '', contact_phone: '', notes: '',
};

const defaultRegistrantForm: RegistrantFormData = {
  full_name: '', license_no: '', gender: 'H', birth_date: '', belt_grade: 'Blanche',
  weight: '', category_id: '', category_name: '', age_group: '', registrant_role: 'compétiteur',
  medical_cert_valid: false, passport_no: '', nationality: 'CIV', fee_amount: '0', notes: '',
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function ClubCompetitionRegistrationPage() {
  const { user, profile, loading: authLoading, isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useClubGuard();
  const supabase = createClient();
  const { toasts, removeToast, success: toastSuccess, error: toastError } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pdfScanInputRef = useRef<HTMLInputElement>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('dossiers');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [categories, setCategories] = useState<CompetitionCategory[]>([]);
  const [dossiers, setDossiers] = useState<Dossier[]>([]);
  const [registrants, setRegistrants] = useState<Registrant[]>([]);
  const [documents, setDocuments] = useState<RegistrationDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [expandedDocTypes, setExpandedDocTypes] = useState<Record<string, boolean>>({});
  const [versionHistoryDoc, setVersionHistoryDoc] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDossier, setSelectedDossier] = useState<string>('');
  const [selectedCompetition, setSelectedCompetition] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<DossierStatus | 'all'>('all');

  // Modals
  const [showDossierModal, setShowDossierModal] = useState(false);
  const [showRegistrantModal, setShowRegistrantModal] = useState(false);
  const [showDocModal, setShowDocModal] = useState(false);
  const [editingDossier, setEditingDossier] = useState<Dossier | null>(null);
  const [editingRegistrant, setEditingRegistrant] = useState<Registrant | null>(null);
  const [dossierForm, setDossierForm] = useState<DossierFormData>(defaultDossierForm);
  const [registrantForm, setRegistrantForm] = useState<RegistrantFormData>(defaultRegistrantForm);
  const [docForm, setDocForm] = useState({ dossier_id: '', document_type: 'liste_officielle', document_name: '', notes: '', version_label: 'v1', parent_doc_id: '' });
  const [docFile, setDocFile] = useState<File | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // AI extraction hook
  const { response: aiResponse, isLoading: aiLoading, error: aiError, sendMessage: aiSendMessage } = useChat(
    'ANTHROPIC',
    'claude-sonnet-4-5-20250929',
    false
  );

  // PDF scan state
  const [showPdfScanPanel, setShowPdfScanPanel] = useState(false);
  const [pdfScanFile, setPdfScanFile] = useState<File | null>(null);
  const [extractedData, setExtractedData] = useState<Partial<RegistrantFormData> | null>(null);
  const [extractionDone, setExtractionDone] = useState(false);

  const isAllowed = !authLoading && (isSuperAdmin || (profile && ALLOWED_ROLES.includes(profile.role)));

  // ─── Data Fetching ──────────────────────────────────────────────────────────

  const fetchCompetitions = useCallback(async () => {
    const { data } = await supabase
      .from('competitions')
      .select('id, name, comp_type, date_start, date_end, location, registration_deadline')
      .order('date_start', { ascending: false });
    if (data) setCompetitions(data as Competition[]);
  }, []);

  const fetchCategories = useCallback(async () => {
    let q = supabase
      .from('competition_categories')
      .select('id, competition_id, name, comp_type, gender, age_group, weight_min, weight_max, weight_label, max_participants')
      .order('sort_order', { ascending: true });
    if (selectedCompetition) q = q.eq('competition_id', selectedCompetition);
    const { data } = await q;
    if (data) setCategories(data as CompetitionCategory[]);
  }, [selectedCompetition]);

  const fetchDossiers = useCallback(async () => {
    const { data, error } = await supabase
      .from('club_competition_dossiers')
      .select('*, competitions(name)')
      .order('created_at', { ascending: false });
    if (error) { toastError('Erreur chargement dossiers'); return; }
    setDossiers((data || []).map((d: any) => ({
      id: d.id,
      club_id: d.club_id,
      competition_id: d.competition_id,
      competition_name: d.competitions?.name,
      submitted_by: d.submitted_by,
      dossier_status: d.dossier_status as DossierStatus,
      payment_status: d.payment_status as PaymentStatus,
      total_fee: d.total_fee || 0,
      amount_paid: d.amount_paid || 0,
      payment_reference: d.payment_reference,
      payment_date: d.payment_date,
      club_name: d.club_name,
      contact_name: d.contact_name,
      contact_email: d.contact_email,
      contact_phone: d.contact_phone,
      notes: d.notes,
      submitted_at: d.submitted_at,
      created_at: d.created_at,
    })));
  }, []);

  const fetchRegistrants = useCallback(async () => {
    let q = supabase
      .from('club_competition_registrants')
      .select('*')
      .order('created_at', { ascending: false });
    if (selectedDossier) q = q.eq('dossier_id', selectedDossier);
    else if (selectedCompetition) q = q.eq('competition_id', selectedCompetition);
    const { data, error } = await q;
    if (error) { toastError('Erreur chargement participants'); return; }
    setRegistrants((data || []).map((r: any) => ({
      id: r.id,
      dossier_id: r.dossier_id,
      competition_id: r.competition_id,
      full_name: r.full_name,
      license_no: r.license_no,
      gender: r.gender,
      birth_date: r.birth_date,
      belt_grade: r.belt_grade,
      weight: r.weight,
      category_id: r.category_id,
      category_name: r.category_name,
      age_group: r.age_group,
      registrant_role: r.registrant_role as RegistrantRole,
      medical_cert_valid: r.medical_cert_valid,
      passport_no: r.passport_no,
      nationality: r.nationality || 'CIV',
      reg_status: r.reg_status as DossierStatus,
      fee_amount: r.fee_amount || 0,
      notes: r.notes,
      created_at: r.created_at,
    })));
  }, [selectedDossier, selectedCompetition]);

  const fetchDocuments = useCallback(async () => {
    let q = supabase
      .from('club_registration_documents')
      .select('*')
      .order('created_at', { ascending: false });
    if (selectedDossier) q = q.eq('dossier_id', selectedDossier);
    const { data, error } = await q;
    if (error) { toastError('Erreur chargement documents'); return; }
    setDocuments((data || []).map((d: any) => ({
      id: d.id,
      dossier_id: d.dossier_id,
      document_type: d.document_type,
      document_name: d.document_name,
      file_url: d.file_url,
      file_path: d.file_path,
      file_size: d.file_size,
      mime_type: d.mime_type,
      version: d.version || 1,
      parent_doc_id: d.parent_doc_id,
      is_latest: d.is_latest !== false,
      version_label: d.version_label,
      is_required: d.is_required,
      is_validated: d.is_validated,
      notes: d.notes,
      uploaded_by: d.uploaded_by,
      created_at: d.created_at,
    })));
  }, [selectedDossier]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    await Promise.all([fetchCompetitions(), fetchDossiers(), fetchRegistrants(), fetchCategories(), fetchDocuments()]);
    setLoading(false);
  }, [fetchCompetitions, fetchDossiers, fetchRegistrants, fetchCategories, fetchDocuments]);

  useEffect(() => {
    if (!authLoading && user) loadAll();
    else if (!authLoading && !user) setLoading(false);
  }, [authLoading, user, loadAll]);

  useEffect(() => {
    if (user) { fetchRegistrants(); fetchCategories(); fetchDocuments(); }
  }, [selectedDossier, selectedCompetition]);

  // ─── Dossier CRUD ─────────────────────────────────────────────────────────────

  const validateDossierForm = () => {
    const errors: Record<string, string> = {};
    if (!dossierForm.competition_id) errors.competition_id = 'La compétition est requise';
    if (!dossierForm.club_name.trim()) errors.club_name = 'Le nom du club est requis';
    if (!dossierForm.contact_name.trim()) errors.contact_name = 'Le nom du contact est requis';
    if (dossierForm.contact_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dossierForm.contact_email)) {
      errors.contact_email = 'Email invalide';
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const saveDossier = async () => {
    if (!validateDossierForm()) return;
    setSaving(true);
    const payload = {
      competition_id: dossierForm.competition_id,
      club_name: dossierForm.club_name,
      contact_name: dossierForm.contact_name,
      contact_email: dossierForm.contact_email || null,
      contact_phone: dossierForm.contact_phone || null,
      notes: dossierForm.notes || null,
      submitted_by: user?.id,
    };
    if (editingDossier) {
      const { error } = await supabase.from('club_competition_dossiers').update(payload).eq('id', editingDossier.id);
      if (error) toastError('Erreur mise à jour dossier');
      else { toastSuccess('Dossier mis à jour'); setShowDossierModal(false); await fetchDossiers(); }
    } else {
      const { error } = await supabase.from('club_competition_dossiers').insert(payload);
      if (error) toastError('Erreur création dossier');
      else { toastSuccess('Dossier créé'); setShowDossierModal(false); await fetchDossiers(); }
    }
    setSaving(false);
  };

  const submitDossier = async (id: string) => {
    const { error } = await supabase
      .from('club_competition_dossiers')
      .update({ dossier_status: 'soumis', submitted_at: new Date().toISOString() })
      .eq('id', id);
    if (error) toastError('Erreur soumission');
    else { toastSuccess('Dossier soumis'); await fetchDossiers(); }
  };

  const deleteDossier = async (id: string) => {
    setDeletingId(id);
    const { error } = await supabase.from('club_competition_dossiers').delete().eq('id', id);
    if (error) toastError('Erreur suppression');
    else { toastSuccess('Dossier supprimé'); await fetchDossiers(); }
    setDeletingId(null);
  };

  // ─── Registrant CRUD ──────────────────────────────────────────────────────────

  const validateRegistrantForm = () => {
    const errors: Record<string, string> = {};
    if (!registrantForm.full_name.trim()) errors.full_name = 'Le nom complet est requis';
    if (!selectedDossier) errors.dossier = 'Sélectionnez un dossier';
    if (registrantForm.registrant_role === 'compétiteur' && !registrantForm.category_id) {
      errors.category_id = 'La catégorie est requise pour un compétiteur';
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const saveRegistrant = async () => {
    if (!validateRegistrantForm()) return;
    setSaving(true);
    const dossier = dossiers.find(d => d.id === selectedDossier);
    const category = categories.find(c => c.id === registrantForm.category_id);
    const payload = {
      dossier_id: selectedDossier,
      competition_id: dossier?.competition_id || null,
      full_name: registrantForm.full_name,
      license_no: registrantForm.license_no || null,
      gender: registrantForm.gender,
      birth_date: registrantForm.birth_date || null,
      belt_grade: registrantForm.belt_grade || null,
      weight: registrantForm.weight ? parseFloat(registrantForm.weight) : null,
      category_id: registrantForm.category_id || null,
      category_name: category?.name || registrantForm.category_name || null,
      age_group: registrantForm.age_group || null,
      registrant_role: registrantForm.registrant_role,
      medical_cert_valid: registrantForm.medical_cert_valid,
      passport_no: registrantForm.passport_no || null,
      nationality: registrantForm.nationality || 'CIV',
      fee_amount: parseFloat(registrantForm.fee_amount) || 0,
      notes: registrantForm.notes || null,
    };
    if (editingRegistrant) {
      const { error } = await supabase.from('club_competition_registrants').update(payload).eq('id', editingRegistrant.id);
      if (error) toastError('Erreur mise à jour participant');
      else { toastSuccess('Participant mis à jour'); setShowRegistrantModal(false); await fetchRegistrants(); }
    } else {
      const { error } = await supabase.from('club_competition_registrants').insert(payload);
      if (error) toastError('Erreur ajout participant');
      else { toastSuccess('Participant ajouté'); setShowRegistrantModal(false); await fetchRegistrants(); }
    }
    setSaving(false);
  };

  const deleteRegistrant = async (id: string) => {
    setDeletingId(id);
    const { error } = await supabase.from('club_competition_registrants').delete().eq('id', id);
    if (error) toastError('Erreur suppression');
    else { toastSuccess('Participant supprimé'); await fetchRegistrants(); }
    setDeletingId(null);
  };

  // ─── Document Upload & Versioning ─────────────────────────────────────────────

  const getSignedUrl = async (filePath: string): Promise<string | null> => {
    const { data, error } = await supabase.storage
      .from('club-registration-docs')
      .createSignedUrl(filePath, 3600);
    if (error) return null;
    return data?.signedUrl || null;
  };

  const downloadDocument = async (doc: RegistrationDocument) => {
    if (!doc.file_path) {
      toastError('Aucun fichier associé à ce document');
      return;
    }
    const url = await getSignedUrl(doc.file_path);
    if (!url) { toastError('Impossible de générer le lien de téléchargement'); return; }
    const a = document.createElement('a');
    a.href = url;
    a.download = doc.document_name;
    a.target = '_blank';
    a.click();
  };

  const saveDocument = async () => {
    if (!docForm.dossier_id || !docForm.document_name.trim()) {
      toastError('Dossier et nom du document requis');
      return;
    }
    setSaving(true);
    setUploading(!!docFile);

    let filePath: string | null = null;
    let fileSize: number | null = null;
    let mimeType: string | null = null;

    // Upload file to storage if provided
    if (docFile) {
      const ext = docFile.name.split('.').pop() || 'bin';
      const safeDocName = docForm.document_name.replace(/[^a-zA-Z0-9_-]/g, '_');
      const timestamp = Date.now();
      filePath = `${docForm.dossier_id}/${docForm.document_type}/${safeDocName}_v${timestamp}.${ext}`;
      fileSize = docFile.size;
      mimeType = docFile.type;

      const { error: uploadError } = await supabase.storage
        .from('club-registration-docs')
        .upload(filePath, docFile, { upsert: false });

      if (uploadError) {
        toastError(`Erreur upload: ${uploadError.message}`);
        setSaving(false);
        setUploading(false);
        return;
      }
    }

    // Determine version number
    let version = 1;
    if (docForm.parent_doc_id) {
      const parentDoc = documents.find(d => d.id === docForm.parent_doc_id);
      version = (parentDoc?.version || 1) + 1;
    }

    const { error } = await supabase.from('club_registration_documents').insert({
      dossier_id: docForm.dossier_id,
      document_type: docForm.document_type,
      document_name: docForm.document_name,
      file_path: filePath,
      file_size: fileSize,
      mime_type: mimeType,
      version,
      parent_doc_id: docForm.parent_doc_id || null,
      is_latest: true,
      version_label: docForm.version_label || `v${version}`,
      notes: docForm.notes || null,
      uploaded_by: user?.id,
    });

    if (error) toastError('Erreur ajout document');
    else {
      toastSuccess(docForm.parent_doc_id ? `Nouvelle version v${version} ajoutée` : 'Document ajouté');
      setShowDocModal(false);
      setDocFile(null);
      await fetchDocuments();
    }
    setSaving(false);
    setUploading(false);
  };

  const deleteDocument = async (doc: RegistrationDocument) => {
    setDeletingId(doc.id);
    // Delete file from storage if exists
    if (doc.file_path) {
      await supabase.storage.from('club-registration-docs').remove([doc.file_path]);
    }
    const { error } = await supabase.from('club_registration_documents').delete().eq('id', doc.id);
    if (error) toastError('Erreur suppression document');
    else { toastSuccess('Document supprimé'); await fetchDocuments(); }
    setDeletingId(null);
  };

  const openNewVersionModal = (parentDoc: RegistrationDocument) => {
    setDocForm({
      dossier_id: parentDoc.dossier_id,
      document_type: parentDoc.document_type,
      document_name: parentDoc.document_name,
      notes: '',
      version_label: `v${(parentDoc.version || 1) + 1}`,
      parent_doc_id: parentDoc.id,
    });
    setDocFile(null);
    setShowDocModal(true);
  };

  const formatFileSize = (bytes: number | null): string => {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} o`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
  };

  // ─── Helpers ──────────────────────────────────────────────────────────────────

  const formatDate = (d: string | null) => {
    if (!d) return '—';
    return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  const inputClass = (field?: string) =>
    `w-full px-3 py-2.5 rounded-lg border text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all bg-white ${
      field && fieldErrors[field] ? 'border-red-400 focus:ring-red-300' : 'border-navy-200'
    }`;

  const filteredDossiers = dossiers.filter(d => {
    const matchSearch = !searchQuery ||
      d.club_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      d.competition_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      d.contact_name?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchStatus = statusFilter === 'all' || d.dossier_status === statusFilter;
    return matchSearch && matchStatus;
  });

  const filteredRegistrants = registrants.filter(r =>
    !searchQuery ||
    r.full_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    r.license_no?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    r.category_name?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const totalFees = registrants.reduce((sum, r) => sum + (r.fee_amount || 0), 0);
  const competitorCount = registrants.filter(r => r.registrant_role === 'compétiteur').length;
  const coachCount = registrants.filter(r => r.registrant_role === 'coach').length;

  // Group documents by type, showing only latest versions in main view
  const latestDocsByType = DOCUMENT_TYPES.map(dt => {
    const typeDocs = documents.filter(d => d.document_type === dt.value);
    const latestDocs = typeDocs.filter(d => d.is_latest !== false);
    const allVersions = typeDocs;
    return { ...dt, latestDocs, allVersions };
  });

  // ─── AI PDF Extraction ────────────────────────────────────────────────────────

  const fileToBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve((reader.result as string).split(',')[1]);
      reader.onerror = reject;
    });

  const extractFromPdf = async () => {
    if (!pdfScanFile) return;
    setExtractionDone(false);
    setExtractedData(null);
    try {
      const base64Data = await fileToBase64(pdfScanFile);
      await aiSendMessage([
        {
          role: 'system',
          content: `You are an expert at extracting athlete and coach registration data from sports documents (PDFs, scans, forms). 
Extract all available fields and return ONLY a valid JSON object with these exact keys (use null for missing fields):
{
  "full_name": string | null,
  "license_no": string | null,
  "gender": "H" | "F" | null,
  "birth_date": "YYYY-MM-DD" | null,
  "belt_grade": string | null,
  "weight": number | null,
  "passport_no": string | null,
  "nationality": string | null,
  "registrant_role": "compétiteur" | "coach" | "chef_équipe" | null,
  "medical_cert_valid": boolean | null,
  "notes": string | null
}
Return ONLY the JSON object, no explanation, no markdown.`,
        },
        {
          role: 'user',
          content: [
            { type: 'text', text: 'Extract the athlete or coach registration data from this document.' },
            {
              type: 'file',
              file: {
                file_data: base64Data,
                filename: pdfScanFile.name,
                format: pdfScanFile.type || 'application/pdf',
              },
            },
          ] as any,
        },
      ], { max_tokens: 1024, temperature: 0 });
    } catch {
      toastError('Erreur lors de l\'extraction PDF');
    }
  };

  const applyExtractedData = () => {
    if (!extractedData) return;
    setRegistrantForm(prev => ({
      ...prev,
      full_name: extractedData.full_name ?? prev.full_name,
      license_no: extractedData.license_no ?? prev.license_no,
      gender: (extractedData.gender as string) ?? prev.gender,
      birth_date: extractedData.birth_date ?? prev.birth_date,
      belt_grade: extractedData.belt_grade ?? prev.belt_grade,
      weight: extractedData.weight != null ? String(extractedData.weight) : prev.weight,
      passport_no: extractedData.passport_no ?? prev.passport_no,
      nationality: extractedData.nationality ?? prev.nationality,
      registrant_role: (extractedData.registrant_role as RegistrantRole) ?? prev.registrant_role,
      medical_cert_valid: extractedData.medical_cert_valid ?? prev.medical_cert_valid,
      notes: extractedData.notes ?? prev.notes,
    }));
    toastSuccess('Données pré-remplies depuis le PDF');
    setShowPdfScanPanel(false);
    setPdfScanFile(null);
    setExtractedData(null);
    setExtractionDone(false);
  };

  // Parse AI response when it arrives
  useEffect(() => {
    if (aiError) {
      toastError('Erreur IA: ' + aiError.message);
    }
  }, [aiError]);

  useEffect(() => {
    if (aiResponse && !aiLoading) {
      try {
        // Strip markdown code fences if present
        const cleaned = aiResponse.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
        const parsed = JSON.parse(cleaned);
        setExtractedData(parsed);
        setExtractionDone(true);
      } catch {
        toastError('Impossible de parser les données extraites');
      }
    }
  }, [aiResponse, aiLoading]);

  // ─── Access Guard ─────────────────────────────────────────────────────────────

  if (authLoading || loading) {
    return (
      <div className="min-h-screen bg-navy-50">
        <TopBar />
        <div className="flex items-center justify-center h-[calc(100vh-64px)]">
          <div className="flex flex-col items-center gap-3">
            <div className="w-10 h-10 border-3 border-primary-500 border-t-transparent rounded-full animate-spin" />
            <p className="text-sm text-navy-500">Chargement...</p>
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
            <div className="w-16 h-16 rounded-2xl bg-amber-100 flex items-center justify-center mx-auto mb-4">
              <Shield size={28} className="text-amber-600" />
            </div>
            <h2 className="text-xl font-700 text-navy-800 mb-2">Accès restreint</h2>
            <p className="text-sm text-navy-500">Cette section est réservée aux responsables de club et administrateurs fédéraux.</p>
          </div>
        </div>
      </div>
    );
  }

  // ─── Render ───────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Hero */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 right-1/4 w-96 h-96 bg-primary-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-xl mx-auto px-4 lg:px-8 py-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-1">
                <div className="p-2 rounded-xl bg-primary-500/20 border border-primary-500/30">
                  <FileText size={20} className="text-primary-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Inscriptions Compétition — Club</h1>
              </div>
              <p className="text-navy-300 text-sm">Gérez vos dossiers d&apos;inscription, compétiteurs, coachs, catégories et paiements</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={loadAll}
                className="flex items-center gap-2 px-3 py-2 rounded-lg border border-white/20 text-white/80 text-sm hover:bg-white/10 transition-all"
              >
                <RefreshCw size={14} />
                Actualiser
              </button>
              <button
                onClick={() => { setEditingDossier(null); setDossierForm(defaultDossierForm); setFieldErrors({}); setShowDossierModal(true); }}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-500 text-white text-sm font-600 hover:bg-primary-600 transition-all"
              >
                <Plus size={15} />
                Nouveau dossier
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-screen-xl mx-auto px-4 lg:px-8 py-6 space-y-6">

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Dossiers actifs', value: dossiers.filter(d => d.dossier_status !== 'annulé').length, icon: FileText, color: 'text-primary-600', bg: 'bg-primary-100' },
            { label: 'Compétiteurs', value: competitorCount, icon: Award, color: 'text-blue-600', bg: 'bg-blue-100' },
            { label: 'Coachs inscrits', value: coachCount, icon: UserCheck, color: 'text-green-600', bg: 'bg-green-100' },
            { label: 'Total frais', value: formatCurrencyXOF(totalFees), icon: CreditCard, color: 'text-amber-600', bg: 'bg-amber-100' },
          ].map((kpi, i) => (
            <div key={`kpi-${i}`} className="bg-white rounded-xl border border-navy-100 p-4 card-shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <div className={`w-9 h-9 rounded-lg ${kpi.bg} flex items-center justify-center`}>
                  <kpi.icon size={18} className={kpi.color} />
                </div>
              </div>
              <p className="text-2xl font-800 text-navy-900">{kpi.value}</p>
              <p className="text-xs text-navy-500 mt-0.5">{kpi.label}</p>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
            <input
              type="text"
              placeholder="Rechercher..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
            />
          </div>
          <select
            value={selectedCompetition}
            onChange={e => setSelectedCompetition(e.target.value)}
            className="px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
          >
            <option value="">Toutes les compétitions</option>
            {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value as DossierStatus | 'all')}
            className="px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
          >
            <option value="all">Tous les statuts</option>
            {(Object.entries(dossierStatusConfig) as [DossierStatus, typeof dossierStatusConfig[DossierStatus]][]).map(([k, v]) => (
              <option key={k} value={k}>{v.label}</option>
            ))}
          </select>
        </div>

        {/* Tabs */}
        <div className="bg-white rounded-xl border border-navy-100 card-shadow-sm overflow-hidden">
          <div className="flex border-b border-navy-100 overflow-x-auto">
            {tabs.map(tab => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 px-5 py-3.5 text-sm font-600 whitespace-nowrap transition-all border-b-2 ${
                  activeTab === tab.key
                    ? 'border-primary-500 text-primary-600 bg-primary-50/50' :'border-transparent text-navy-500 hover:text-navy-700 hover:bg-navy-50'
                }`}
              >
                <tab.icon size={15} />
                {tab.label}
              </button>
            ))}
          </div>

          <div className="p-5">

            {/* ── Dossiers Tab ── */}
            {activeTab === 'dossiers' && (
              <div className="space-y-3">
                {filteredDossiers.length === 0 ? (
                  <div className="text-center py-12">
                    <FileText size={40} className="text-navy-300 mx-auto mb-3" />
                    <p className="text-sm text-navy-400">Aucun dossier trouvé</p>
                    <button
                      onClick={() => { setEditingDossier(null); setDossierForm(defaultDossierForm); setFieldErrors({}); setShowDossierModal(true); }}
                      className="mt-3 text-sm text-primary-600 hover:underline"
                    >
                      Créer un premier dossier
                    </button>
                  </div>
                ) : filteredDossiers.map(d => {
                  const sc = dossierStatusConfig[d.dossier_status];
                  const pc = paymentStatusConfig[d.payment_status];
                  const StatusIcon = sc.icon;
                  return (
                    <div key={d.id} className="border border-navy-100 rounded-xl p-4 hover:bg-navy-50/50 transition-colors">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <div className="w-10 h-10 rounded-lg bg-primary-100 flex items-center justify-center shrink-0">
                            <FileText size={18} className="text-primary-600" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="text-sm font-700 text-navy-800">{d.club_name || '—'}</p>
                              <span className={`inline-flex items-center gap-1 text-xs font-600 px-2 py-0.5 rounded-full ${sc.bg} ${sc.color}`}>
                                <StatusIcon size={11} />
                                {sc.label}
                              </span>
                              <span className={`text-xs font-600 px-2 py-0.5 rounded-full ${pc.bg} ${pc.color}`}>
                                {pc.label}
                              </span>
                            </div>
                            <p className="text-xs text-navy-500 mt-0.5">{d.competition_name || '—'}</p>
                            <div className="flex items-center gap-4 mt-1.5 flex-wrap">
                              {d.contact_name && (
                                <span className="flex items-center gap-1 text-xs text-navy-400">
                                  <UserCheck size={11} /> {d.contact_name}
                                </span>
                              )}
                              {d.contact_email && (
                                <span className="flex items-center gap-1 text-xs text-navy-400">
                                  <Mail size={11} /> {d.contact_email}
                                </span>
                              )}
                              <span className="flex items-center gap-1 text-xs text-navy-400">
                                <CreditCard size={11} /> {formatCurrencyXOF(d.total_fee)}
                              </span>
                              <span className="text-xs text-navy-400">{formatDate(d.created_at)}</span>
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {d.dossier_status === 'brouillon' && (
                            <button
                              onClick={() => submitDossier(d.id)}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-500 text-white text-xs font-600 hover:bg-blue-600 transition-all"
                            >
                              <Send size={12} /> Soumettre
                            </button>
                          )}
                          <button
                            onClick={() => {
                              setEditingDossier(d);
                              setDossierForm({
                                competition_id: d.competition_id || '',
                                club_name: d.club_name || '',
                                contact_name: d.contact_name || '',
                                contact_email: d.contact_email || '',
                                contact_phone: d.contact_phone || '',
                                notes: d.notes || '',
                              });
                              setFieldErrors({});
                              setShowDossierModal(true);
                            }}
                            className="p-1.5 rounded-lg border border-navy-200 text-navy-500 hover:bg-navy-100 transition-all"
                          >
                            <Edit2 size={14} />
                          </button>
                          <button
                            onClick={() => deleteDossier(d.id)}
                            disabled={deletingId === d.id}
                            className="p-1.5 rounded-lg border border-red-200 text-red-500 hover:bg-red-50 transition-all disabled:opacity-50"
                          >
                            <Trash2 size={14} />
                          </button>
                          <button
                            onClick={() => { setSelectedDossier(d.id); setActiveTab('registrants'); }}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-navy-200 text-navy-600 text-xs font-600 hover:bg-navy-100 transition-all"
                          >
                            <Eye size={12} /> Participants
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* ── Registrants Tab ── */}
            {activeTab === 'registrants' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <select
                      value={selectedDossier}
                      onChange={e => setSelectedDossier(e.target.value)}
                      className="px-3 py-2 rounded-lg border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                    >
                      <option value="">Tous les dossiers</option>
                      {dossiers.map(d => <option key={d.id} value={d.id}>{d.club_name} — {d.competition_name}</option>)}
                    </select>
                  </div>
                  <button
                    onClick={() => {
                      if (!selectedDossier) { toastError('Sélectionnez un dossier d\'abord'); return; }
                      setEditingRegistrant(null);
                      setRegistrantForm(defaultRegistrantForm);
                      setFieldErrors({});
                      setShowRegistrantModal(true);
                    }}
                    className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-500 text-white text-sm font-600 hover:bg-primary-600 transition-all"
                  >
                    <Plus size={15} /> Ajouter participant
                  </button>
                </div>

                {/* Stats row */}
                <div className="grid grid-cols-3 gap-3">
                  {[
                    { label: 'Compétiteurs', value: filteredRegistrants.filter(r => r.registrant_role === 'compétiteur').length, color: 'text-primary-600', bg: 'bg-primary-50' },
                    { label: 'Coachs', value: filteredRegistrants.filter(r => r.registrant_role === 'coach').length, color: 'text-blue-600', bg: 'bg-blue-50' },
                    { label: 'Cert. médicaux OK', value: filteredRegistrants.filter(r => r.medical_cert_valid).length, color: 'text-green-600', bg: 'bg-green-50' },
                  ].map((s, i) => (
                    <div key={i} className={`${s.bg} rounded-lg p-3 text-center`}>
                      <p className={`text-xl font-800 ${s.color}`}>{s.value}</p>
                      <p className="text-xs text-navy-500">{s.label}</p>
                    </div>
                  ))}
                </div>

                {filteredRegistrants.length === 0 ? (
                  <div className="text-center py-10">
                    <Users size={36} className="text-navy-300 mx-auto mb-3" />
                    <p className="text-sm text-navy-400">Aucun participant inscrit</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-navy-100">
                          <th className="text-left py-2.5 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Nom</th>
                          <th className="text-left py-2.5 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Rôle</th>
                          <th className="text-left py-2.5 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Catégorie</th>
                          <th className="text-left py-2.5 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Ceinture</th>
                          <th className="text-left py-2.5 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Poids</th>
                          <th className="text-left py-2.5 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Cert.</th>
                          <th className="text-left py-2.5 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Frais</th>
                          <th className="text-right py-2.5 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-navy-50">
                        {filteredRegistrants.map(r => {
                          const rc = roleConfig[r.registrant_role];
                          const RoleIcon = rc.icon;
                          return (
                            <tr key={r.id} className="hover:bg-navy-50/50 transition-colors">
                              <td className="py-2.5 px-3">
                                <div>
                                  <p className="font-600 text-navy-800">{r.full_name}</p>
                                  {r.license_no && <p className="text-xs text-navy-400">{r.license_no}</p>}
                                </div>
                              </td>
                              <td className="py-2.5 px-3">
                                <span className={`inline-flex items-center gap-1 text-xs font-600 px-2 py-0.5 rounded-full ${rc.bg} ${rc.color}`}>
                                  <RoleIcon size={10} /> {rc.label}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-xs text-navy-600">{r.category_name || '—'}</td>
                              <td className="py-2.5 px-3 text-xs text-navy-600">{r.belt_grade || '—'}</td>
                              <td className="py-2.5 px-3 text-xs text-navy-600">{r.weight ? `${r.weight} kg` : '—'}</td>
                              <td className="py-2.5 px-3">
                                {r.medical_cert_valid
                                  ? <CheckCircle2 size={15} className="text-green-500" />
                                  : <XCircle size={15} className="text-red-400" />
                                }
                              </td>
                              <td className="py-2.5 px-3 text-xs font-600 text-navy-700">{formatCurrencyXOF(r.fee_amount)}</td>
                              <td className="py-2.5 px-3">
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    onClick={() => {
                                      setEditingRegistrant(r);
                                      setRegistrantForm({
                                        full_name: r.full_name,
                                        license_no: r.license_no || '',
                                        gender: r.gender,
                                        birth_date: r.birth_date || '',
                                        belt_grade: r.belt_grade || 'Blanche',
                                        weight: r.weight?.toString() || '',
                                        category_id: r.category_id || '',
                                        category_name: r.category_name || '',
                                        age_group: r.age_group || '',
                                        registrant_role: r.registrant_role,
                                        medical_cert_valid: r.medical_cert_valid,
                                        passport_no: r.passport_no || '',
                                        nationality: r.nationality || 'CIV',
                                        fee_amount: r.fee_amount.toString(),
                                        notes: r.notes || '',
                                      });
                                      setFieldErrors({});
                                      setShowRegistrantModal(true);
                                    }}
                                    className="p-1.5 rounded-lg border border-navy-200 text-navy-500 hover:bg-navy-100 transition-all"
                                  >
                                    <Edit2 size={13} />
                                  </button>
                                  <button
                                    onClick={() => deleteRegistrant(r.id)}
                                    disabled={deletingId === r.id}
                                    className="p-1.5 rounded-lg border border-red-200 text-red-500 hover:bg-red-50 transition-all disabled:opacity-50"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>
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

            {/* ── Categories Tab ── */}
            {activeTab === 'categories' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <p className="text-sm text-navy-500">Catégories disponibles pour la compétition sélectionnée</p>
                  <select
                    value={selectedCompetition}
                    onChange={e => setSelectedCompetition(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                  >
                    <option value="">Toutes les compétitions</option>
                    {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                {categories.length === 0 ? (
                  <div className="text-center py-10">
                    <Tag size={36} className="text-navy-300 mx-auto mb-3" />
                    <p className="text-sm text-navy-400">Aucune catégorie disponible</p>
                    <p className="text-xs text-navy-400 mt-1">Sélectionnez une compétition pour voir ses catégories</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {categories.map(cat => (
                      <div key={cat.id} className="border border-navy-100 rounded-xl p-4 hover:bg-navy-50/50 transition-colors">
                        <div className="flex items-start justify-between mb-2">
                          <div className="w-8 h-8 rounded-lg bg-primary-100 flex items-center justify-center">
                            <Tag size={14} className="text-primary-600" />
                          </div>
                          <span className={`text-xs font-600 px-2 py-0.5 rounded-full ${cat.gender === 'H' ? 'bg-blue-100 text-blue-700' : cat.gender === 'F' ? 'bg-pink-100 text-pink-700' : 'bg-purple-100 text-purple-700'}`}>
                            {cat.gender === 'H' ? 'Homme' : cat.gender === 'F' ? 'Femme' : 'Mixte'}
                          </span>
                        </div>
                        <p className="text-sm font-700 text-navy-800">{cat.name}</p>
                        <p className="text-xs text-navy-500 mt-0.5">{cat.comp_type}</p>
                        <div className="flex items-center gap-3 mt-2 flex-wrap">
                          {cat.age_group && (
                            <span className="flex items-center gap-1 text-xs text-navy-400">
                              <Calendar size={10} /> {cat.age_group}
                            </span>
                          )}
                          {cat.weight_label && (
                            <span className="flex items-center gap-1 text-xs text-navy-400">
                              <Scale size={10} /> {cat.weight_label}
                            </span>
                          )}
                          <span className="flex items-center gap-1 text-xs text-navy-400">
                            <Users size={10} /> Max {cat.max_participants}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ── Fees Tab ── */}
            {activeTab === 'fees' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="bg-primary-50 border border-primary-200 rounded-xl p-4">
                    <p className="text-xs text-primary-600 font-600 mb-1">Total frais calculés</p>
                    <p className="text-2xl font-800 text-primary-700">{formatCurrencyXOF(totalFees)}</p>
                    <p className="text-xs text-primary-500 mt-0.5">{registrants.length} participant(s)</p>
                  </div>
                  <div className="bg-green-50 border border-green-200 rounded-xl p-4">
                    <p className="text-xs text-green-600 font-600 mb-1">Dossiers payés</p>
                    <p className="text-2xl font-800 text-green-700">{dossiers.filter(d => d.payment_status === 'payé').length}</p>
                    <p className="text-xs text-green-500 mt-0.5">sur {dossiers.length} dossiers</p>
                  </div>
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
                    <p className="text-xs text-amber-600 font-600 mb-1">En attente de paiement</p>
                    <p className="text-2xl font-800 text-amber-700">{dossiers.filter(d => d.payment_status === 'en_attente').length}</p>
                    <p className="text-xs text-amber-500 mt-0.5">dossier(s)</p>
                  </div>
                </div>

                <div className="border border-navy-100 rounded-xl overflow-hidden">
                  <div className="bg-navy-50 px-4 py-3 border-b border-navy-100">
                    <p className="text-sm font-700 text-navy-700">Récapitulatif des frais par dossier</p>
                  </div>
                  {dossiers.length === 0 ? (
                    <div className="text-center py-8">
                      <CreditCard size={32} className="text-navy-300 mx-auto mb-2" />
                      <p className="text-sm text-navy-400">Aucun dossier créé</p>
                    </div>
                  ) : (
                    <div className="divide-y divide-navy-50">
                      {dossiers.map(d => {
                        const pc = paymentStatusConfig[d.payment_status];
                        const dossierRegistrants = registrants.filter(r => r.dossier_id === d.id);
                        const dossierFees = dossierRegistrants.reduce((sum, r) => sum + (r.fee_amount || 0), 0);
                        return (
                          <div key={d.id} className="px-4 py-3 flex items-center justify-between hover:bg-navy-50/50 transition-colors">
                            <div>
                              <p className="text-sm font-600 text-navy-800">{d.club_name || '—'}</p>
                              <p className="text-xs text-navy-400">{d.competition_name || '—'} · {dossierRegistrants.length} participant(s)</p>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className={`text-xs font-600 px-2 py-0.5 rounded-full ${pc.bg} ${pc.color}`}>{pc.label}</span>
                              <p className="text-sm font-700 text-navy-800">{formatCurrencyXOF(dossierFees)}</p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Fee breakdown by role */}
                <div className="border border-navy-100 rounded-xl overflow-hidden">
                  <div className="bg-navy-50 px-4 py-3 border-b border-navy-100">
                    <p className="text-sm font-700 text-navy-700">Détail des frais par rôle</p>
                  </div>
                  <div className="p-4 space-y-3">
                    {(['compétiteur', 'coach', 'chef_équipe'] as RegistrantRole[]).map(role => {
                      const rc = roleConfig[role];
                      const RoleIcon = rc.icon;
                      const roleRegs = registrants.filter(r => r.registrant_role === role);
                      const roleFees = roleRegs.reduce((sum, r) => sum + (r.fee_amount || 0), 0);
                      return (
                        <div key={role} className="flex items-center justify-between p-3 rounded-lg bg-navy-50">
                          <div className="flex items-center gap-2">
                            <span className={`inline-flex items-center gap-1 text-xs font-600 px-2 py-0.5 rounded-full ${rc.bg} ${rc.color}`}>
                              <RoleIcon size={11} /> {rc.label}
                            </span>
                            <span className="text-xs text-navy-500">{roleRegs.length} personne(s)</span>
                          </div>
                          <p className="text-sm font-700 text-navy-800">{formatCurrencyXOF(roleFees)}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* ── Documents Tab ── */}
            {activeTab === 'documents' && (
              <div className="space-y-5">
                {/* Header row */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <select
                      value={selectedDossier}
                      onChange={e => setSelectedDossier(e.target.value)}
                      className="px-3 py-2 rounded-lg border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                    >
                      <option value="">Tous les dossiers</option>
                      {dossiers.map(d => <option key={d.id} value={d.id}>{d.club_name} — {d.competition_name}</option>)}
                    </select>
                  </div>
                  <button
                    onClick={() => {
                      setDocForm({ dossier_id: selectedDossier, document_type: 'liste_officielle', document_name: '', notes: '', version_label: 'v1', parent_doc_id: '' });
                      setDocFile(null);
                      setShowDocModal(true);
                    }}
                    className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-500 text-white text-sm font-600 hover:bg-primary-600 transition-all"
                  >
                    <Upload size={15} /> Téléverser un document
                  </button>
                </div>

                {/* Summary stats */}
                <div className="grid grid-cols-3 gap-3">
                  {[
                    { label: 'Documents soumis', value: documents.filter(d => d.is_latest !== false).length, color: 'text-primary-600', bg: 'bg-primary-50' },
                    { label: 'Validés', value: documents.filter(d => d.is_validated && d.is_latest !== false).length, color: 'text-green-600', bg: 'bg-green-50' },
                    { label: 'En attente', value: documents.filter(d => !d.is_validated && d.is_latest !== false).length, color: 'text-amber-600', bg: 'bg-amber-50' },
                  ].map((s, i) => (
                    <div key={i} className={`${s.bg} rounded-lg p-3 text-center`}>
                      <p className={`text-xl font-800 ${s.color}`}>{s.value}</p>
                      <p className="text-xs text-navy-500">{s.label}</p>
                    </div>
                  ))}
                </div>

                {/* Document type sections */}
                <div className="space-y-3">
                  {latestDocsByType.map(dt => {
                    const isExpanded = expandedDocTypes[dt.value] !== false;
                    const hasFiles = dt.latestDocs.length > 0;
                    const hasVersions = dt.allVersions.length > dt.latestDocs.length;

                    return (
                      <div key={dt.value} className="border border-navy-100 rounded-xl overflow-hidden">
                        {/* Section header */}
                        <button
                          onClick={() => setExpandedDocTypes(prev => ({ ...prev, [dt.value]: !isExpanded }))}
                          className="w-full flex items-center justify-between px-4 py-3 bg-navy-50 hover:bg-navy-100 transition-colors"
                        >
                          <div className="flex items-center gap-3">
                            <div className={`w-7 h-7 rounded-lg flex items-center justify-center ${hasFiles ? 'bg-green-100' : 'bg-navy-200'}`}>
                              {hasFiles
                                ? <CheckCircle2 size={14} className="text-green-600" />
                                : <FileText size={14} className="text-navy-400" />
                              }
                            </div>
                            <div className="text-left">
                              <p className="text-sm font-700 text-navy-700">{dt.label}</p>
                              <p className="text-xs text-navy-400">
                                {hasFiles ? `${dt.latestDocs.length} fichier(s) actif(s)` : 'Aucun fichier soumis'}
                                {hasVersions && ` · ${dt.allVersions.length - dt.latestDocs.length} version(s) archivée(s)`}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            {hasFiles && (
                              <span className="text-xs font-600 text-green-600 bg-green-100 px-2 py-0.5 rounded-full">Soumis</span>
                            )}
                            {isExpanded ? <ChevronDown size={15} className="text-navy-400" /> : <ChevronRight size={15} className="text-navy-400" />}
                          </div>
                        </button>

                        {/* Expanded content */}
                        {isExpanded && (
                          <div className="divide-y divide-navy-50">
                            {dt.latestDocs.length === 0 ? (
                              <div className="px-4 py-4 flex items-center justify-between">
                                <p className="text-xs text-navy-400 italic">Aucun fichier pour ce type de document</p>
                                <button
                                  onClick={() => {
                                    setDocForm({ dossier_id: selectedDossier, document_type: dt.value, document_name: dt.label, notes: '', version_label: 'v1', parent_doc_id: '' });
                                    setDocFile(null);
                                    setShowDocModal(true);
                                  }}
                                  className="flex items-center gap-1.5 text-xs text-primary-600 hover:text-primary-700 font-600"
                                >
                                  <FilePlus size={13} /> Ajouter
                                </button>
                              </div>
                            ) : (
                              dt.latestDocs.map(doc => {
                                const showHistory = versionHistoryDoc === doc.id;
                                const docVersions = dt.allVersions
                                  .filter(v => v.id === doc.id || v.parent_doc_id === doc.id || (doc.parent_doc_id && (v.id === doc.parent_doc_id || v.parent_doc_id === doc.parent_doc_id)))
                                  .sort((a, b) => (b.version || 1) - (a.version || 1));

                                return (
                                  <div key={doc.id}>
                                    {/* Latest version row */}
                                    <div className="px-4 py-3 flex items-center justify-between hover:bg-navy-50/30 transition-colors">
                                      <div className="flex items-center gap-3 min-w-0">
                                        <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center shrink-0">
                                          <File size={14} className="text-blue-600" />
                                        </div>
                                        <div className="min-w-0">
                                          <div className="flex items-center gap-2 flex-wrap">
                                            <p className="text-sm font-600 text-navy-800 truncate">{doc.document_name}</p>
                                            <span className="text-xs font-600 text-blue-600 bg-blue-100 px-1.5 py-0.5 rounded">
                                              {doc.version_label || `v${doc.version || 1}`}
                                            </span>
                                            {doc.is_validated
                                              ? <span className="text-xs font-600 text-green-600 bg-green-100 px-1.5 py-0.5 rounded-full">Validé</span>
                                              : <span className="text-xs font-600 text-amber-600 bg-amber-100 px-1.5 py-0.5 rounded-full">En attente</span>
                                            }
                                          </div>
                                          <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                                            <span className="text-xs text-navy-400">{formatDate(doc.created_at)}</span>
                                            {doc.file_size && <span className="text-xs text-navy-400">{formatFileSize(doc.file_size)}</span>}
                                            {doc.mime_type && <span className="text-xs text-navy-400">{doc.mime_type.split('/')[1]?.toUpperCase()}</span>}
                                            {doc.notes && <span className="text-xs text-navy-400 italic truncate max-w-xs">{doc.notes}</span>}
                                          </div>
                                        </div>
                                      </div>
                                      <div className="flex items-center gap-1.5 shrink-0 ml-3">
                                        {docVersions.length > 1 && (
                                          <button
                                            onClick={() => setVersionHistoryDoc(showHistory ? null : doc.id)}
                                            className={`flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-700 transition-all border ${showHistory ? 'bg-purple-100 border-purple-200 text-purple-700' : 'border-navy-200 text-navy-500 hover:bg-navy-100'}`}
                                            title="Historique des versions"
                                          >
                                            <History size={12} />
                                            {docVersions.length}
                                          </button>
                                        )}
                                        <button
                                          onClick={() => openNewVersionModal(doc)}
                                          className="flex items-center gap-1 px-2 py-1.5 rounded-lg border border-navy-200 text-navy-500 hover:bg-navy-100 transition-all text-xs font-600"
                                          title="Nouvelle version"
                                        >
                                          <FilePlus size={12} /> Nouvelle version
                                        </button>
                                        {doc.file_path && (
                                          <button
                                            onClick={() => downloadDocument(doc)}
                                            className="p-1.5 rounded-lg border border-navy-200 text-navy-500 hover:bg-navy-100 transition-all"
                                            title="Télécharger"
                                          >
                                            <Download size={13} />
                                          </button>
                                        )}
                                        <button
                                          onClick={() => deleteDocument(doc)}
                                          disabled={deletingId === doc.id}
                                          className="p-1.5 rounded-lg border border-red-200 text-red-500 hover:bg-red-50 transition-all disabled:opacity-50"
                                          title="Supprimer"
                                        >
                                          <Trash2 size={13} />
                                        </button>
                                      </div>
                                    </div>

                                    {/* Version history panel */}
                                    {showHistory && docVersions.length > 1 && (
                                      <div className="bg-purple-50/50 border-t border-purple-100 px-4 py-3">
                                        <p className="text-xs font-700 text-purple-700 mb-2 flex items-center gap-1.5">
                                          <History size={12} /> Historique des versions ({docVersions.length})
                                        </p>
                                        <div className="space-y-2">
                                          {docVersions.map((v, idx) => (
                                            <div key={v.id} className={`flex items-center justify-between p-2 rounded-lg ${idx === 0 ? 'bg-blue-50 border border-blue-200' : 'bg-white border border-navy-100'}`}>
                                              <div className="flex items-center gap-2">
                                                <span className={`text-xs font-700 px-1.5 py-0.5 rounded ${idx === 0 ? 'bg-blue-200 text-blue-800' : 'bg-navy-100 text-navy-500'}`}>
                                                  {v.version_label || `v${v.version || 1}`}
                                                </span>
                                                {idx === 0 && <span className="text-xs text-blue-600 font-600">Actuelle</span>}
                                                <span className="text-xs text-navy-400">{formatDate(v.created_at)}</span>
                                                {v.file_size && <span className="text-xs text-navy-400">{formatFileSize(v.file_size)}</span>}
                                              </div>
                                              <div className="flex items-center gap-1.5">
                                                {v.file_path && (
                                                  <button
                                                    onClick={() => downloadDocument(v)}
                                                    className="p-1 rounded border border-navy-200 text-navy-500 hover:bg-navy-100 transition-all"
                                                    title="Télécharger cette version"
                                                  >
                                                    <Download size={12} />
                                                  </button>
                                                )}
                                                {idx !== 0 && (
                                                  <button
                                                    onClick={() => deleteDocument(v)}
                                                    disabled={deletingId === v.id}
                                                    className="p-1 rounded border border-red-200 text-red-400 hover:bg-red-50 transition-all disabled:opacity-50"
                                                    title="Supprimer cette version"
                                                  >
                                                    <Trash2 size={12} />
                                                  </button>
                                                )}
                                              </div>
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                );
                              })
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {documents.length === 0 && (
                  <div className="text-center py-10">
                    <Upload size={36} className="text-navy-300 mx-auto mb-3" />
                    <p className="text-sm text-navy-400">Aucun document soumis</p>
                    <p className="text-xs text-navy-400 mt-1">Téléversez des PDFs ou scans pour constituer le dossier administratif</p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Dossier Modal ── */}
      {showDossierModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-navy-100">
              <h3 className="text-base font-700 text-navy-800">
                {editingDossier ? 'Modifier le dossier' : 'Nouveau dossier d\'inscription'}
              </h3>
              <button onClick={() => setShowDossierModal(false)} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-500 transition-all">
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Compétition *</label>
                <select
                  value={dossierForm.competition_id}
                  onChange={e => { setDossierForm(f => ({ ...f, competition_id: e.target.value })); setFieldErrors(fe => ({ ...fe, competition_id: '' })); }}
                  className={inputClass('competition_id')}
                >
                  <option value="">Sélectionner une compétition</option>
                  {competitions.map(c => <option key={c.id} value={c.id}>{c.name} — {formatDate(c.date_start)}</option>)}
                </select>
                {fieldErrors.competition_id && <p className="text-xs text-red-500 mt-1">{fieldErrors.competition_id}</p>}
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Nom du club *</label>
                <input
                  type="text"
                  placeholder="Club Taekwondo..."
                  value={dossierForm.club_name}
                  onChange={e => { setDossierForm(f => ({ ...f, club_name: e.target.value })); setFieldErrors(fe => ({ ...fe, club_name: '' })); }}
                  className={inputClass('club_name')}
                />
                {fieldErrors.club_name && <p className="text-xs text-red-500 mt-1">{fieldErrors.club_name}</p>}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Nom du contact *</label>
                  <input
                    type="text"
                    placeholder="Responsable..."
                    value={dossierForm.contact_name}
                    onChange={e => { setDossierForm(f => ({ ...f, contact_name: e.target.value })); setFieldErrors(fe => ({ ...fe, contact_name: '' })); }}
                    className={inputClass('contact_name')}
                  />
                  {fieldErrors.contact_name && <p className="text-xs text-red-500 mt-1">{fieldErrors.contact_name}</p>}
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Téléphone</label>
                  <input
                    type="tel"
                    placeholder="+225 XX XX XX XX XX"
                    value={dossierForm.contact_phone}
                    onChange={e => setDossierForm(f => ({ ...f, contact_phone: e.target.value }))}
                    className={inputClass()}
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Email de contact</label>
                <input
                  type="email"
                  placeholder="contact@club.ci"
                  value={dossierForm.contact_email}
                  onChange={e => { setDossierForm(f => ({ ...f, contact_email: e.target.value })); setFieldErrors(fe => ({ ...fe, contact_email: '' })); }}
                  className={inputClass('contact_email')}
                />
                {fieldErrors.contact_email && <p className="text-xs text-red-500 mt-1">{fieldErrors.contact_email}</p>}
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Notes</label>
                <textarea
                  rows={3}
                  placeholder="Remarques, informations complémentaires..."
                  value={dossierForm.notes}
                  onChange={e => setDossierForm(f => ({ ...f, notes: e.target.value }))}
                  className={inputClass()}
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 p-5 border-t border-navy-100">
              <button onClick={() => setShowDossierModal(false)} className="px-4 py-2 rounded-lg border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-all">
                Annuler
              </button>
              <button
                onClick={saveDossier}
                disabled={saving}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-500 text-white text-sm font-600 hover:bg-primary-600 transition-all disabled:opacity-50"
              >
                <Save size={14} />
                {saving ? 'Enregistrement...' : editingDossier ? 'Mettre à jour' : 'Créer le dossier'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Registrant Modal ── */}
      {showRegistrantModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-2xl shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-navy-100">
              <h3 className="text-base font-700 text-navy-800">
                {editingRegistrant ? 'Modifier le participant' : 'Ajouter un participant'}
              </h3>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => { setShowPdfScanPanel(v => !v); setPdfScanFile(null); setExtractedData(null); setExtractionDone(false); }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-600 transition-all border ${showPdfScanPanel ? 'bg-violet-100 border-violet-300 text-violet-700' : 'border-navy-200 text-navy-600 hover:bg-navy-50'}`}
                  title="Extraire les données depuis un PDF avec Claude AI"
                >
                  <Sparkles size={13} className={aiLoading ? 'animate-pulse' : ''} />
                  Scan PDF (IA)
                  {showPdfScanPanel ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                </button>
                <button onClick={() => { setShowRegistrantModal(false); setShowPdfScanPanel(false); }} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-500 transition-all">
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* PDF Scan Panel */}
            {showPdfScanPanel && (
              <div className="mx-5 mt-4 rounded-xl border border-violet-200 bg-violet-50/60 overflow-hidden">
                <div className="flex items-center gap-2 px-4 py-2.5 bg-violet-100/70 border-b border-violet-200">
                  <Sparkles size={14} className="text-violet-600" />
                  <p className="text-xs font-700 text-violet-700">Extraction automatique via Claude AI</p>
                  <span className="ml-auto text-xs text-violet-500">Téléversez un PDF ou image pour pré-remplir le formulaire</span>
                </div>
                <div className="p-4 space-y-3">
                  <input
                    ref={pdfScanInputRef}
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png,.webp"
                    className="hidden"
                    onChange={e => { setPdfScanFile(e.target.files?.[0] || null); setExtractedData(null); setExtractionDone(false); }}
                  />
                  {pdfScanFile ? (
                    <div className="flex items-center justify-between p-3 rounded-lg border border-violet-200 bg-white">
                      <div className="flex items-center gap-2 min-w-0">
                        <ScanLine size={15} className="text-violet-600 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-600 text-navy-800 truncate">{pdfScanFile.name}</p>
                          <p className="text-xs text-navy-400">{(pdfScanFile.size / 1024).toFixed(1)} Ko</p>
                        </div>
                      </div>
                      <button onClick={() => { setPdfScanFile(null); setExtractedData(null); setExtractionDone(false); if (pdfScanInputRef.current) pdfScanInputRef.current.value = ''; }} className="p-1 rounded text-navy-400 hover:bg-navy-100 transition-all shrink-0">
                        <X size={13} />
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => pdfScanInputRef.current?.click()}
                      className="w-full flex items-center justify-center gap-2 p-4 rounded-lg border-2 border-dashed border-violet-300 hover:border-violet-500 hover:bg-violet-50 transition-all text-violet-500 hover:text-violet-700"
                    >
                      <Upload size={18} />
                      <span className="text-sm font-600">Sélectionner un PDF ou image</span>
                    </button>
                  )}

                  {/* Extracted data preview */}
                  {extractionDone && extractedData && (
                    <div className="rounded-lg border border-green-200 bg-green-50 p-3 space-y-2">
                      <p className="text-xs font-700 text-green-700 flex items-center gap-1.5">
                        <CheckCircle2 size={13} /> Données extraites
                      </p>
                      <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                        {extractedData.full_name && <p className="text-xs text-navy-700"><span className="font-600">Nom:</span> {extractedData.full_name}</p>}
                        {extractedData.license_no && <p className="text-xs text-navy-700"><span className="font-600">Licence:</span> {extractedData.license_no}</p>}
                        {extractedData.gender && <p className="text-xs text-navy-700"><span className="font-600">Genre:</span> {extractedData.gender === 'H' ? 'Homme' : 'Femme'}</p>}
                        {extractedData.birth_date && <p className="text-xs text-navy-700"><span className="font-600">Naissance:</span> {extractedData.birth_date}</p>}
                        {extractedData.belt_grade && <p className="text-xs text-navy-700"><span className="font-600">Ceinture:</span> {extractedData.belt_grade}</p>}
                        {extractedData.weight != null && <p className="text-xs text-navy-700"><span className="font-600">Poids:</span> {extractedData.weight} kg</p>}
                        {extractedData.nationality && <p className="text-xs text-navy-700"><span className="font-600">Nationalité:</span> {extractedData.nationality}</p>}
                        {extractedData.passport_no && <p className="text-xs text-navy-700"><span className="font-600">Passeport:</span> {extractedData.passport_no}</p>}
                        {extractedData.registrant_role && <p className="text-xs text-navy-700"><span className="font-600">Rôle:</span> {extractedData.registrant_role}</p>}
                      </div>
                    </div>
                  )}

                  <div className="flex items-center gap-2 justify-end">
                    {extractionDone && extractedData && (
                      <button
                        onClick={applyExtractedData}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-500 text-white text-xs font-600 hover:bg-green-600 transition-all"
                      >
                        <CheckCircle2 size={13} /> Appliquer au formulaire
                      </button>
                    )}
                    <button
                      onClick={extractFromPdf}
                      disabled={!pdfScanFile || aiLoading}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 text-white text-xs font-600 hover:bg-violet-700 transition-all disabled:opacity-50"
                    >
                      {aiLoading ? (
                        <>
                          <div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
                          Extraction en cours...
                        </>
                      ) : (
                        <>
                          <Sparkles size={13} />
                          Extraire les données
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="p-5 space-y-4">
              {fieldErrors.dossier && (
                <div className="flex items-center gap-2 p-3 rounded-lg bg-red-50 border border-red-200">
                  <AlertCircle size={14} className="text-red-500" />
                  <p className="text-xs text-red-600">{fieldErrors.dossier}</p>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Nom complet *</label>
                  <input
                    type="text"
                    placeholder="Prénom Nom"
                    value={registrantForm.full_name}
                    onChange={e => { setRegistrantForm(f => ({ ...f, full_name: e.target.value })); setFieldErrors(fe => ({ ...fe, full_name: '' })); }}
                    className={inputClass('full_name')}
                  />
                  {fieldErrors.full_name && <p className="text-xs text-red-500 mt-1">{fieldErrors.full_name}</p>}
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Rôle</label>
                  <select
                    value={registrantForm.registrant_role}
                    onChange={e => setRegistrantForm(f => ({ ...f, registrant_role: e.target.value as RegistrantRole }))}
                    className={inputClass()}
                  >
                    <option value="compétiteur">Compétiteur</option>
                    <option value="coach">Coach</option>
                    <option value="chef_équipe">Chef d&apos;équipe</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Genre</label>
                  <select
                    value={registrantForm.gender}
                    onChange={e => setRegistrantForm(f => ({ ...f, gender: e.target.value }))}
                    className={inputClass()}
                  >
                    <option value="H">Homme</option>
                    <option value="F">Femme</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">N° Licence</label>
                  <input
                    type="text"
                    placeholder="LIC-XXXX"
                    value={registrantForm.license_no}
                    onChange={e => setRegistrantForm(f => ({ ...f, license_no: e.target.value }))}
                    className={inputClass()}
                  />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Date de naissance</label>
                  <input
                    type="date"
                    value={registrantForm.birth_date}
                    onChange={e => setRegistrantForm(f => ({ ...f, birth_date: e.target.value }))}
                    className={inputClass()}
                  />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Ceinture</label>
                  <select
                    value={registrantForm.belt_grade}
                    onChange={e => setRegistrantForm(f => ({ ...f, belt_grade: e.target.value }))}
                    className={inputClass()}
                  >
                    {BELT_OPTIONS.map(b => <option key={b} value={b}>{b}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Poids (kg)</label>
                  <input
                    type="number"
                    step="0.1"
                    placeholder="68.5"
                    value={registrantForm.weight}
                    onChange={e => setRegistrantForm(f => ({ ...f, weight: e.target.value }))}
                    className={inputClass()}
                  />
                </div>
                {registrantForm.registrant_role === 'compétiteur' && (
                  <div className="col-span-2">
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Catégorie *</label>
                    <select
                      value={registrantForm.category_id}
                      onChange={e => { setRegistrantForm(f => ({ ...f, category_id: e.target.value })); setFieldErrors(fe => ({ ...fe, category_id: '' })); }}
                      className={inputClass()}
                    >
                      <option value="">Sélectionner une catégorie</option>
                      {categories.map(c => (
                        <option key={c.id} value={c.id}>
                          {c.name} — {c.gender === 'H' ? 'Homme' : c.gender === 'F' ? 'Femme' : 'Mixte'} {c.weight_label ? `· ${c.weight_label}` : ''}
                        </option>
                      ))}
                    </select>
                    {fieldErrors.category_id && <p className="text-xs text-red-500 mt-1">{fieldErrors.category_id}</p>}
                  </div>
                )}
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">N° Passeport</label>
                  <input
                    type="text"
                    placeholder="AB123456"
                    value={registrantForm.passport_no}
                    onChange={e => setRegistrantForm(f => ({ ...f, passport_no: e.target.value }))}
                    className={inputClass()}
                  />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Nationalité</label>
                  <input
                    type="text"
                    placeholder="CIV"
                    value={registrantForm.nationality}
                    onChange={e => setRegistrantForm(f => ({ ...f, nationality: e.target.value }))}
                    className={inputClass()}
                  />
                </div>
                <div>
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Frais (FCFA)</label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="0.00"
                    value={registrantForm.fee_amount}
                    onChange={e => setRegistrantForm(f => ({ ...f, fee_amount: e.target.value }))}
                    className={inputClass()}
                  />
                </div>
                <div className="flex items-center gap-3 pt-2">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={registrantForm.medical_cert_valid}
                      onChange={e => setRegistrantForm(f => ({ ...f, medical_cert_valid: e.target.checked }))}
                      className="w-4 h-4 rounded border-navy-300 text-primary-500 focus:ring-primary-300"
                    />
                    <span className="text-xs font-600 text-navy-600 flex items-center gap-1">
                      <Stethoscope size={12} /> Certificat médical valide
                    </span>
                  </label>
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-600 text-navy-600 mb-1.5">Notes</label>
                  <textarea
                    rows={2}
                    placeholder="Remarques..."
                    value={registrantForm.notes}
                    onChange={e => setRegistrantForm(f => ({ ...f, notes: e.target.value }))}
                    className={`${inputClass()} resize-none`}
                  />
                </div>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 p-5 border-t border-navy-100">
              <button onClick={() => { setShowRegistrantModal(false); setShowPdfScanPanel(false); }} className="px-4 py-2 rounded-lg border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-all">
                Annuler
              </button>
              <button
                onClick={saveRegistrant}
                disabled={saving}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-500 text-white text-sm font-600 hover:bg-primary-600 transition-all disabled:opacity-50"
              >
                <Save size={14} />
                {saving ? 'Enregistrement...' : editingRegistrant ? 'Mettre à jour' : 'Ajouter'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Document Upload Modal ── */}
      {showDocModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-navy-100">
              <div>
                <h3 className="text-base font-700 text-navy-800">
                  {docForm.parent_doc_id ? 'Nouvelle version du document' : 'Téléverser un document'}
                </h3>
                {docForm.parent_doc_id && (
                  <p className="text-xs text-navy-500 mt-0.5">Remplace la version précédente · {docForm.version_label}</p>
                )}
              </div>
              <button onClick={() => { setShowDocModal(false); setDocFile(null); }} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-500 transition-all">
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Dossier *</label>
                <select
                  value={docForm.dossier_id}
                  onChange={e => setDocForm(f => ({ ...f, dossier_id: e.target.value }))}
                  className={inputClass()}
                >
                  <option value="">Sélectionner un dossier</option>
                  {dossiers.map(d => <option key={d.id} value={d.id}>{d.club_name} — {d.competition_name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Type de document</label>
                <select
                  value={docForm.document_type}
                  onChange={e => setDocForm(f => ({ ...f, document_type: e.target.value }))}
                  className={inputClass()}
                  disabled={!!docForm.parent_doc_id}
                >
                  {DOCUMENT_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Nom du document *</label>
                <input
                  type="text"
                  placeholder="Ex: Liste officielle du club"
                  value={docForm.document_name}
                  onChange={e => setDocForm(f => ({ ...f, document_name: e.target.value }))}
                  className={inputClass()}
                />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Étiquette de version</label>
                <input
                  type="text"
                  placeholder="v1, v2, révision-1..."
                  value={docForm.version_label}
                  onChange={e => setDocForm(f => ({ ...f, version_label: e.target.value }))}
                  className={inputClass()}
                />
              </div>

              {/* File upload area */}
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Fichier (PDF, image, scan)</label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.webp,.tiff,.doc,.docx"
                  className="hidden"
                  onChange={e => setDocFile(e.target.files?.[0] || null)}
                />
                {docFile ? (
                  <div className="flex items-center justify-between p-3 rounded-lg border border-green-200 bg-green-50">
                    <div className="flex items-center gap-2 min-w-0">
                      <File size={16} className="text-green-600 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-600 text-green-800 truncate">{docFile.name}</p>
                        <p className="text-xs text-green-600">{formatFileSize(docFile.size)}</p>
                      </div>
                    </div>
                    <button
                      onClick={() => { setDocFile(null); if (fileInputRef.current) fileInputRef.current.value = ''; }}
                      className="p-1 rounded text-green-600 hover:bg-green-100 transition-all shrink-0"
                    >
                      <X size={14} />
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full flex flex-col items-center justify-center gap-2 p-6 rounded-lg border-2 border-dashed border-navy-200 hover:border-primary-400 hover:bg-primary-50/30 transition-all text-navy-400 hover:text-primary-600"
                  >
                    <Upload size={22} />
                    <span className="text-sm font-600">Cliquer pour sélectionner un fichier</span>
                    <span className="text-xs">PDF, JPG, PNG, TIFF, DOC — max 50 Mo</span>
                  </button>
                )}
              </div>

              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Notes</label>
                <textarea
                  rows={2}
                  placeholder="Remarques sur cette version..."
                  value={docForm.notes}
                  onChange={e => setDocForm(f => ({ ...f, notes: e.target.value }))}
                  className={`${inputClass()} resize-none`}
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 p-5 border-t border-navy-100">
              <button onClick={() => { setShowDocModal(false); setDocFile(null); }} className="px-4 py-2 rounded-lg border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-all">
                Annuler
              </button>
              <button
                onClick={saveDocument}
                disabled={saving || uploading}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-500 text-white text-sm font-600 hover:bg-primary-600 transition-all disabled:opacity-50"
              >
                {uploading ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    Téléversement...
                  </>
                ) : saving ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    Enregistrement...
                  </>
                ) : (
                  <>
                    <Upload size={14} />
                    {docForm.parent_doc_id ? 'Ajouter la version' : 'Téléverser'}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
