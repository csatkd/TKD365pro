'use client';
import PrivateDocumentButton from '@/components/PrivateDocumentButton';
import { documentLocator } from '@/lib/privateDocuments';
import { validateDocumentFile } from '@/lib/privateDocumentReference';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';

import { User, Phone, Mail, MapPin, Shield, Award, Building2, Search, Save, Plus, Trash2, ChevronDown, ChevronUp, Calendar, AlertCircle, CheckCircle2, Edit2, X, ArrowLeftRight, Trophy, Target, BarChart2, Clock, Medal, TrendingUp, Camera, FileText, Upload, Download } from 'lucide-react';
import EntityVisual from '@/components/EntityVisual';







// ─── Types ────────────────────────────────────────────────────────────────────

type BeltId = 'blanche' | 'jaune' | 'orange' | 'verte' | 'bleue' | 'rouge' | '1dan' | '2dan' | '3dan' | '4dan' | '5dan' | '6dan';
type AthleteStatus = 'actif' | 'inactif' | 'suspendu';

interface AthleteProfile {
  id: string;
  name: string;
  license_no: string;
  club: string;
  ligue: string;
  belt: BeltId;
  status: AthleteStatus;
  age: number;
  gender: string;
  coach: string;
  phone: string;
  email: string;
  address: string;
  date_of_birth: string | null;
  join_date: string;
  weight: string;
  category: string;
  emergency_contact_name: string;
  emergency_contact_phone: string;
  emergency_contact_relation: string;
  profile_photo_url?: string | null;
  profile_photo_path?: string | null;
  certificate_urls?: CertificateEntry[];
}

interface CertificateEntry {
  name: string;
  path: string;
  url: string;
  uploaded_at: string;
}

interface BeltHistoryEntry {
  id: string;
  athlete_id: string;
  belt: string;
  exam_date: string | null;
  certified_by: string | null;
  notes: string | null;
  created_at: string;
}

interface ClubTransfer {
  id: string;
  athlete_id: string;
  from_club: string | null;
  to_club: string;
  transfer_date: string;
  reason: string | null;
  created_at: string;
}

interface CompetitionEntry {
  id: string;
  athlete_id: string;
  competition_name: string;
  competition_type: string;
  competition_date: string | null;
  category: string | null;
  result: string | null;
  rank: number | null;
  notes: string | null;
  created_at: string;
}

interface EventRegistration {
  id: string;
  competition_id: string;
  athlete_name: string;
  category_name: string;
  registration_status: string;
  payment_status: string;
  created_at: string;
  competition?: {
    name: string;
    comp_type: string;
    date_start: string;
  };
}

interface BeltFormData {
  belt: BeltId;
  exam_date: string;
  certified_by: string;
  notes: string;
}

// ─── Belt Config ──────────────────────────────────────────────────────────────

const BELT_OPTIONS: { value: BeltId; label: string; color: string }[] = [
  { value: 'blanche', label: 'Blanche', color: 'bg-white border border-navy-300 text-navy-700' },
  { value: 'jaune', label: 'Jaune', color: 'bg-yellow-100 text-yellow-800' },
  { value: 'orange', label: 'Orange', color: 'bg-orange-100 text-orange-800' },
  { value: 'verte', label: 'Verte', color: 'bg-green-100 text-green-800' },
  { value: 'bleue', label: 'Bleue', color: 'bg-blue-100 text-blue-800' },
  { value: 'rouge', label: 'Rouge', color: 'bg-red-100 text-red-800' },
  { value: '1dan', label: '1er Dan', color: 'bg-navy-800 text-white' },
  { value: '2dan', label: '2e Dan', color: 'bg-navy-800 text-white' },
  { value: '3dan', label: '3e Dan', color: 'bg-navy-800 text-white' },
  { value: '4dan', label: '4e Dan', color: 'bg-navy-800 text-white' },
  { value: '5dan', label: '5e Dan', color: 'bg-navy-900 text-yellow-300' },
  { value: '6dan', label: '6e Dan', color: 'bg-navy-900 text-yellow-300' },
];

const STATUS_CONFIG: Record<AthleteStatus, { label: string; color: string }> = {
  actif: { label: 'Actif', color: 'bg-green-100 text-green-700 border border-green-200' },
  inactif: { label: 'Inactif', color: 'bg-navy-100 text-navy-500 border border-navy-200' },
  suspendu: { label: 'Suspendu', color: 'bg-red-100 text-red-600 border border-red-200' },
};

const REGISTRATION_STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  pending: { label: 'En attente', color: 'bg-amber-100 text-amber-700' },
  approved: { label: 'Approuvée', color: 'bg-green-100 text-green-700' },
  rejected: { label: 'Rejetée', color: 'bg-red-100 text-red-700' },
  waitlisted: { label: "Liste d'attente", color: 'bg-blue-100 text-blue-700' },
};

const PAYMENT_STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  en_attente: { label: 'En attente', color: 'text-amber-600' },
  payé: { label: 'Payé', color: 'text-green-600' },
  exonéré: { label: 'Exonéré', color: 'text-blue-600' },
  annulé: { label: 'Annulé', color: 'text-red-600' },
};

const EMPTY_BELT_FORM: BeltFormData = {
  belt: 'blanche',
  exam_date: '',
  certified_by: '',
  notes: '',
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function AthleteProfilePage() {
  const supabase = createClient();
  const { toasts, removeToast, success: toastSuccess, error: toastError } = useToast();
  const { role, isSuperAdmin } = useAuth();

  // Search & selection
  const [searchQuery, setSearchQuery] = useState('');
  const [athletes, setAthletes] = useState<AthleteProfile[]>([]);
  const [selectedAthlete, setSelectedAthlete] = useState<AthleteProfile | null>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [saving, setSaving] = useState(false);

  // Profile form
  const [form, setForm] = useState<Partial<AthleteProfile>>({});
  const [editMode, setEditMode] = useState(false);

  // Belt history
  const [beltHistory, setBeltHistory] = useState<BeltHistoryEntry[]>([]);
  const [showBeltForm, setShowBeltForm] = useState(false);
  const [beltForm, setBeltForm] = useState<BeltFormData>(EMPTY_BELT_FORM);
  const [savingBelt, setSavingBelt] = useState(false);

  // Club transfers
  const [clubTransfers, setClubTransfers] = useState<ClubTransfer[]>([]);
  const [showTransferForm, setShowTransferForm] = useState(false);
  const [transferForm, setTransferForm] = useState({ to_club: '', transfer_date: '', reason: '' });
  const [savingTransfer, setSavingTransfer] = useState(false);

  // Competition history & registrations
  const [competitionEntries, setCompetitionEntries] = useState<CompetitionEntry[]>([]);
  const [eventRegistrations, setEventRegistrations] = useState<EventRegistration[]>([]);
  const [loadingCompHistory, setLoadingCompHistory] = useState(false);

  // File storage
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingCert, setUploadingCert] = useState(false);
  const [certFile, setCertFile] = useState<File | null>(null);
  const [certName, setCertName] = useState('');
  const [showCertForm, setShowCertForm] = useState(false);
  const photoInputRef = React.useRef<HTMLInputElement>(null);
  const certInputRef = React.useRef<HTMLInputElement>(null);

  // Expanded sections
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    contact: true,
    emergency: true,
    belt: true,
    club: true,
    competitions: true,
    registrations: true,
    files: true,
  });

  const canEdit = isSuperAdmin || role === 'federation' || role === 'ligue' || role === 'club' || role === 'coach';

  // ─── Fetch athletes list ─────────────────────────────────────────────────────

  const fetchAthletes = useCallback(async (query: string) => {
    setLoadingList(true);
    try {
      let q = supabase
        .from('athletes')
        .select('id, name, license_no, club, ligue, belt, status, age, gender, coach, phone, email, address, date_of_birth, join_date, weight, category, emergency_contact_name, emergency_contact_phone, emergency_contact_relation')
        .order('name');

      if (query.trim()) {
        q = q.or(`name.ilike.%${query}%,license_no.ilike.%${query}%,club.ilike.%${query}%`);
      }

      const { data, error } = await q.limit(50);
      if (error) throw error;
      setAthletes((data as AthleteProfile[]) || []);
    } catch (err: any) {
      toastError(err.message || 'Erreur lors du chargement des athlètes');
    } finally {
      setLoadingList(false);
    }
  }, [supabase, toastError]);

  useEffect(() => {
    fetchAthletes('');
  }, [fetchAthletes]);

  // ─── Select athlete ──────────────────────────────────────────────────────────

  const selectAthlete = async (athlete: AthleteProfile) => {
    setSelectedAthlete(athlete);
    setForm(athlete);
    setEditMode(false);
    setLoadingProfile(true);
    setLoadingCompHistory(true);
    try {
      const [beltRes, transferRes] = await Promise.all([
        supabase
          .from('athlete_belt_history')
          .select('*')
          .eq('athlete_id', athlete.id)
          .order('exam_date', { ascending: false }),
        supabase
          .from('athlete_club_transfers')
          .select('*')
          .eq('athlete_id', athlete.id)
          .order('transfer_date', { ascending: false }),
      ]);
      if (beltRes.error) throw beltRes.error;
      if (transferRes.error) throw transferRes.error;
      setBeltHistory((beltRes.data as BeltHistoryEntry[]) || []);
      setClubTransfers((transferRes.data as ClubTransfer[]) || []);
    } catch (err: any) {
      toastError(err.message || 'Erreur lors du chargement du profil');
    } finally {
      setLoadingProfile(false);
    }

    // Load competition history from athlete_competition_entries
    try {
      const { data: compData } = await supabase
        .from('athlete_competition_entries')
        .select('*')
        .eq('athlete_id', athlete.id)
        .order('competition_date', { ascending: false });
      setCompetitionEntries((compData as CompetitionEntry[]) || []);
    } catch {
      setCompetitionEntries([]);
    }

    // Load event registrations by athlete name
    try {
      const { data: regData } = await supabase
        .from('event_registrations')
        .select('id, competition_id:event_id, athlete_name:full_name, category_name:weight_category, registration_status, created_at')
        .ilike('full_name', `%${athlete.name}%`)
        .order('created_at', { ascending: false })
        .limit(20);
      setEventRegistrations((regData as EventRegistration[]) || []);
    } catch {
      setEventRegistrations([]);
    }

    setLoadingCompHistory(false);
  };

  // ─── Save profile ────────────────────────────────────────────────────────────

  const saveProfile = async () => {
    if (!selectedAthlete) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from('athletes')
        .update({
          name: form.name,
          phone: form.phone,
          email: form.email,
          address: form.address,
          date_of_birth: form.date_of_birth || null,
          coach: form.coach,
          club: form.club,
          ligue: form.ligue,
          weight: form.weight,
          category: form.category,
          status: form.status,
          emergency_contact_name: form.emergency_contact_name,
          emergency_contact_phone: form.emergency_contact_phone,
          emergency_contact_relation: form.emergency_contact_relation,
          updated_at: new Date().toISOString(),
        })
        .eq('id', selectedAthlete.id);
      if (error) throw error;
      const updated = { ...selectedAthlete, ...form } as AthleteProfile;
      setSelectedAthlete(updated);
      setAthletes((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setEditMode(false);
      toastSuccess('Profil mis à jour avec succès');
    } catch (err: any) {
      toastError(err.message || 'Erreur lors de la sauvegarde');
    } finally {
      setSaving(false);
    }
  };

  // ─── Add belt history ────────────────────────────────────────────────────────

  const addBeltEntry = async () => {
    if (!selectedAthlete || !beltForm.belt) return;
    setSavingBelt(true);
    try {
      const { data, error } = await supabase
        .from('athlete_belt_history')
        .insert({
          athlete_id: selectedAthlete.id,
          belt: beltForm.belt,
          exam_date: beltForm.exam_date || null,
          certified_by: beltForm.certified_by || null,
          notes: beltForm.notes || null,
        })
        .select()
        .single();
      if (error) throw error;
      setBeltHistory((prev) => [data as BeltHistoryEntry, ...prev]);
      setBeltForm(EMPTY_BELT_FORM);
      setShowBeltForm(false);
      toastSuccess('Entrée de ceinture ajoutée');
    } catch (err: any) {
      toastError(err.message || "Erreur lors de l'ajout");
    } finally {
      setSavingBelt(false);
    }
  };

  const deleteBeltEntry = async (id: string) => {
    try {
      const { error } = await supabase.from('athlete_belt_history').delete().eq('id', id);
      if (error) throw error;
      setBeltHistory((prev) => prev.filter((b) => b.id !== id));
      toastSuccess('Entrée supprimée');
    } catch (err: any) {
      toastError(err.message || 'Erreur lors de la suppression');
    }
  };

  // ─── Add club transfer ───────────────────────────────────────────────────────

  const addTransfer = async () => {
    if (!selectedAthlete || !transferForm.to_club || !transferForm.transfer_date) return;
    setSavingTransfer(true);
    try {
      const { data, error } = await supabase
        .from('athlete_club_transfers')
        .insert({
          athlete_id: selectedAthlete.id,
          from_club: selectedAthlete.club || null,
          to_club: transferForm.to_club,
          transfer_date: transferForm.transfer_date,
          reason: transferForm.reason || null,
        })
        .select()
        .single();
      if (error) throw error;
      setClubTransfers((prev) => [data as ClubTransfer, ...prev]);
      await supabase.from('athletes').update({ club: transferForm.to_club }).eq('id', selectedAthlete.id);
      setSelectedAthlete((prev) => prev ? { ...prev, club: transferForm.to_club } : prev);
      setForm((prev) => ({ ...prev, club: transferForm.to_club }));
      setTransferForm({ to_club: '', transfer_date: '', reason: '' });
      setShowTransferForm(false);
      toastSuccess('Transfert enregistré');
    } catch (err: any) {
      toastError(err.message || 'Erreur lors du transfert');
    } finally {
      setSavingTransfer(false);
    }
  };

  const toggleSection = (key: string) =>
    setExpandedSections((prev) => ({ ...prev, [key]: !prev[key] }));

  const getBeltConfig = (belt: string) =>
    BELT_OPTIONS.find((b) => b.value === belt) ?? BELT_OPTIONS[0];

  const uploadProfilePhoto = async (file: File) => {
    if (!selectedAthlete) return;
    setUploadingPhoto(true);
    try {
      if (!navigator.onLine) throw new Error('Connexion Internet requise pour le dépôt.');
      const ext = await validateDocumentFile(file, 'photo');
      const path = `athletes/${selectedAthlete.id}/profile.${ext}`;
      const { error: uploadError } = await supabase.storage.from('athlete-files').upload(path, file, { upsert: true, cacheControl: '0' });
      if (uploadError) throw uploadError;
      const url = documentLocator('athlete-files', path);
      const { error: updateError } = await supabase.from('athletes').update({ profile_photo_url: url, profile_photo_path: path }).eq('id', selectedAthlete.id);
      if (updateError) throw updateError;
      setSelectedAthlete((prev) => prev ? { ...prev, profile_photo_url: url, profile_photo_path: path } : prev);
      setAthletes((prev) => prev.map((a) => a.id === selectedAthlete.id ? { ...a, profile_photo_url: url, profile_photo_path: path } : a));
      toastSuccess('Photo de profil mise à jour');
    } catch (err: any) {
      toastError(err.message || 'Erreur lors du téléversement');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const deleteProfilePhoto = async () => {
    if (!selectedAthlete || !selectedAthlete.profile_photo_path) return;
    try {
      await supabase.storage.from('athlete-files').remove([selectedAthlete.profile_photo_path]);
      await supabase.from('athletes').update({ profile_photo_url: null, profile_photo_path: null }).eq('id', selectedAthlete.id);
      setSelectedAthlete((prev) => prev ? { ...prev, profile_photo_url: null, profile_photo_path: null } : prev);
      setAthletes((prev) => prev.map((a) => a.id === selectedAthlete.id ? { ...a, profile_photo_url: null, profile_photo_path: null } : a));
      toastSuccess('Photo supprimée');
    } catch (err: any) {
      toastError(err.message || 'Erreur lors de la suppression');
    }
  };

  const uploadCertificate = async () => {
    if (!selectedAthlete || !certFile || !certName.trim()) return;
    setUploadingCert(true);
    try {
      if (!navigator.onLine) throw new Error('Connexion Internet requise pour le dépôt.');
      const ext = await validateDocumentFile(certFile, 'certificate');
      const path = `athletes/${selectedAthlete.id}/certs/${Date.now()}.${ext}`;
      const { error: uploadError } = await supabase.storage.from('athlete-files').upload(path, certFile, { upsert: false, cacheControl: '0' });
      if (uploadError) throw uploadError;
      const url = documentLocator('athlete-files', path);
      const newEntry: CertificateEntry = { name: certName.trim(), path, url, uploaded_at: new Date().toISOString() };
      const updatedCerts = [...(selectedAthlete.certificate_urls || []), newEntry];
      const { error: updateError } = await supabase.from('athletes').update({ certificate_urls: updatedCerts }).eq('id', selectedAthlete.id);
      if (updateError) throw updateError;
      setSelectedAthlete((prev) => prev ? { ...prev, certificate_urls: updatedCerts } : prev);
      setAthletes((prev) => prev.map((a) => a.id === selectedAthlete.id ? { ...a, certificate_urls: updatedCerts } : a));
      setShowCertForm(false);
      setCertFile(null);
      setCertName('');
      toastSuccess('Certificat ajouté');
    } catch (err: any) {
      toastError(err.message || 'Erreur lors du téléversement');
    } finally {
      setUploadingCert(false);
    }
  };

  const deleteCertificate = async (cert: CertificateEntry) => {
    if (!selectedAthlete) return;
    try {
      await supabase.storage.from('athlete-files').remove([cert.path]);
      const updatedCerts = (selectedAthlete.certificate_urls || []).filter((c) => c.path !== cert.path);
      await supabase.from('athletes').update({ certificate_urls: updatedCerts }).eq('id', selectedAthlete.id);
      setSelectedAthlete((prev) => prev ? { ...prev, certificate_urls: updatedCerts } : prev);
      setAthletes((prev) => prev.map((a) => a.id === selectedAthlete.id ? { ...a, certificate_urls: updatedCerts } : a));
      toastSuccess('Certificat supprimé');
    } catch (err: any) {
      toastError(err.message || 'Erreur lors de la suppression');
    }
  };

  // ─── Compute stats from competition entries ──────────────────────────────────

  const compStats = {
    total: competitionEntries.length,
    gold: competitionEntries.filter(e => e.rank === 1).length,
    silver: competitionEntries.filter(e => e.rank === 2).length,
    bronze: competitionEntries.filter(e => e.rank === 3).length,
    byCategory: competitionEntries.reduce((acc, e) => {
      const cat = e.competition_type || 'Autre';
      if (!acc[cat]) acc[cat] = { total: 0, podium: 0 };
      acc[cat].total++;
      if (e.rank && e.rank <= 3) acc[cat].podium++;
      return acc;
    }, {} as Record<string, { total: number; podium: number }>),
  };

  // ─── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-navy-50">
      {/* Schema markup */}
      <script
        type="application/ld+json"
        id="athlete-profile-schema"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'WebPage',
            name: 'Profils Athlètes Taekwondo',
            description: 'Profils détaillés des athlètes avec statistiques de compétition, historique de ceintures et affiliations',
            url: `${import.meta.env.VITE_SITE_URL || window.location.origin}/athlete-profile`,
            publisher: {
              '@type': 'Organization',
              name: 'Fédération Nationale de Taekwondo',
              logo: `${import.meta.env.VITE_SITE_URL || window.location.origin}/assets/images/tkd365-pro_logo-1787957938428.jpg`,
            },
          }),
        }}
      />
      <script
        type="application/ld+json"
        id="breadcrumb-athlete"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              {
                '@type': 'ListItem',
                position: 1,
                name: 'Accueil',
                item: import.meta.env.VITE_SITE_URL || window.location.origin,
              },
              {
                '@type': 'ListItem',
                position: 2,
                name: 'Profils Athlètes',
                item: `${import.meta.env.VITE_SITE_URL || window.location.origin}/athlete-profile`,
              },
            ],
          }),
        }}
      />
      <TopBar />
      <ToastContainer toasts={toasts} onRemove={removeToast} />

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-2xl font-800 text-navy-900 flex items-center gap-2">
            <User size={24} className="text-primary-600" />
            Profils Athlètes
          </h1>
          <p className="text-navy-500 mt-1 text-sm">
            Gérez les informations de contact, historique de ceintures, compétitions et affiliations des athlètes.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* ── Left: Athlete List ── */}
          <div className="lg:col-span-1">
            <div className="bg-white rounded-xl border border-navy-200 card-shadow overflow-hidden">
              <div className="p-4 border-b border-navy-100">
                <div className="relative">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input
                    type="text"
                    placeholder="Rechercher un athlète..."
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      fetchAthletes(e.target.value);
                    }}
                    className="w-full pl-9 pr-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                </div>
              </div>
              <div className="overflow-y-auto max-h-[600px]">
                {loadingList ? (
                  <div className="p-6 text-center text-navy-400 text-sm">Chargement...</div>
                ) : athletes.length === 0 ? (
                  <div className="p-6 text-center text-navy-400 text-sm">Aucun athlète trouvé</div>
                ) : (
                  athletes.map((athlete) => {
                    const belt = getBeltConfig(athlete.belt);
                    const status = STATUS_CONFIG[athlete.status] ?? STATUS_CONFIG.actif;
                    return (
                      <button
                        key={athlete.id}
                        onClick={() => selectAthlete(athlete)}
                        className={`w-full text-left px-4 py-3 border-b border-navy-50 hover:bg-primary-50 transition-colors ${
                          selectedAthlete?.id === athlete.id ? 'bg-primary-50 border-l-2 border-l-primary-500' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-600 text-navy-800 truncate">{athlete.name}</p>
                            <p className="text-xs text-navy-400 truncate">{athlete.license_no} · {athlete.club}</p>
                          </div>
                          <div className="flex flex-col items-end gap-1 shrink-0">
                            <span className={`text-[10px] font-600 px-1.5 py-0.5 rounded ${belt.color}`}>
                              {belt.label}
                            </span>
                            <span className={`text-[10px] font-600 px-1.5 py-0.5 rounded ${status.color}`}>
                              {status.label}
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* ── Right: Profile Detail ── */}
          <div className="lg:col-span-2 space-y-4">
            {!selectedAthlete ? (
              <div className="bg-white rounded-xl border border-navy-200 card-shadow p-12 text-center">
                <User size={40} className="mx-auto text-navy-300 mb-3" />
                <p className="text-navy-500 font-500">Sélectionnez un athlète pour voir son profil</p>
              </div>
            ) : loadingProfile ? (
              <div className="bg-white rounded-xl border border-navy-200 card-shadow p-12 text-center">
                <p className="text-navy-400 text-sm">Chargement du profil...</p>
              </div>
            ) : (
              <>
                {/* Profile Header */}
                <div className="bg-white rounded-xl border border-navy-200 card-shadow p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-center gap-4">
                      <div className="w-14 h-14 rounded-full gradient-orange flex items-center justify-center shrink-0">
                        <User size={24} className="text-white" />
                      </div>
                      <div>
                        <h2 className="text-lg font-700 text-navy-900">{selectedAthlete.name}</h2>
                        <p className="text-sm text-navy-500">{selectedAthlete.license_no}</p>
                        <div className="flex items-center gap-2 mt-1">
                          <span className={`text-xs font-600 px-2 py-0.5 rounded ${getBeltConfig(selectedAthlete.belt).color}`}>
                            {getBeltConfig(selectedAthlete.belt).label}
                          </span>
                          <span className={`text-xs font-600 px-2 py-0.5 rounded ${STATUS_CONFIG[selectedAthlete.status]?.color}`}>
                            {STATUS_CONFIG[selectedAthlete.status]?.label}
                          </span>
                        </div>
                      </div>
                    </div>
                    {canEdit && (
                      <div className="flex items-center gap-2">
                        {editMode ? (
                          <>
                            <button
                              onClick={() => { setEditMode(false); setForm(selectedAthlete); }}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-navy-200 text-sm text-navy-600 hover:bg-navy-50 transition-colors"
                            >
                              <X size={14} /> Annuler
                            </button>
                            <button
                              onClick={saveProfile}
                              disabled={saving}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-opacity disabled:opacity-60"
                            >
                              <Save size={14} /> {saving ? 'Sauvegarde...' : 'Sauvegarder'}
                            </button>
                          </>
                        ) : (
                          <button
                            onClick={() => setEditMode(true)}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-primary-300 text-primary-600 text-sm font-600 hover:bg-primary-50 transition-colors"
                          >
                            <Edit2 size={14} /> Modifier
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* ── Competition Summary Stats ── */}
                {competitionEntries.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[
                      { label: 'Compétitions', value: compStats.total, icon: Trophy, color: 'text-primary-600', bg: 'bg-primary-50' },
                      { label: 'Or', value: compStats.gold, icon: Medal, color: 'text-yellow-600', bg: 'bg-yellow-50' },
                      { label: 'Argent', value: compStats.silver, icon: Medal, color: 'text-slate-500', bg: 'bg-slate-50' },
                      { label: 'Bronze', value: compStats.bronze, icon: Medal, color: 'text-amber-700', bg: 'bg-amber-50' },
                    ].map(({ label, value, icon: IconComp, color, bg }) => (
                      <div key={label} className={`${bg} rounded-xl border border-navy-100 p-3 text-center`}>
                        {React.createElement(IconComp, { size: 18, className: `${color} mx-auto mb-1` })}
                        <div className={`text-xl font-800 ${color}`}>{value}</div>
                        <div className="text-xs text-navy-500">{label}</div>
                      </div>
                    ))}
                  </div>
                )}

                {/* ── Contact Info ── */}
                <div className="bg-white rounded-xl border border-navy-200 card-shadow overflow-hidden">
                  <button
                    onClick={() => toggleSection('contact')}
                    className="w-full flex items-center justify-between px-5 py-4 hover:bg-navy-50 transition-colors"
                  >
                    <div className="flex items-center gap-2 text-navy-800 font-600">
                      <Phone size={16} className="text-primary-500" />
                      Informations de contact
                    </div>
                    {expandedSections.contact ? <ChevronUp size={16} className="text-navy-400" /> : <ChevronDown size={16} className="text-navy-400" />}
                  </button>
                  {expandedSections.contact && (
                    <div className="px-5 pb-5 grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-navy-100">
                      {[
                        { label: 'Nom complet', key: 'name', icon: User },
                        { label: 'Téléphone', key: 'phone', icon: Phone },
                        { label: 'Email', key: 'email', icon: Mail },
                        { label: 'Adresse', key: 'address', icon: MapPin },
                        { label: 'Date de naissance', key: 'date_of_birth', icon: Calendar, type: 'date' },
                        { label: 'Coach', key: 'coach', icon: User },
                        { label: 'Club', key: 'club', icon: Building2 },
                        { label: 'Ligue', key: 'ligue', icon: Shield },
                        { label: 'Catégorie', key: 'category', icon: Award },
                        { label: 'Poids', key: 'weight', icon: Award },
                      ].map(({ label, key, icon: IconComponent, type }) => (
                        <div key={key} className="mt-4">
                          <label className="block text-xs font-600 text-navy-500 mb-1 flex items-center gap-1">
                            {React.createElement(IconComponent, { size: 12 })} {label}
                          </label>
                          {editMode ? (
                            key === 'status' ? (
                              <select
                                value={(form as any)[key] ?? ''}
                                onChange={(e) => setForm((prev) => ({ ...prev, status: e.target.value as AthleteProfile['status'] }))}
                                className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                              >
                                {Object.entries(STATUS_CONFIG).map(([val, cfg]) => (
                                  <option key={val} value={val}>{cfg.label}</option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type={type ?? 'text'}
                                value={(form as any)[key] ?? ''}
                                onChange={(e) => setForm((prev) => ({ ...prev, [key]: e.target.value }))}
                                className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                              />
                            )
                          ) : (
                            <p className="text-sm text-navy-800 py-2 px-3 bg-navy-50 rounded-lg">
                              {(selectedAthlete as any)[key] || <span className="text-navy-400 italic">Non renseigné</span>}
                            </p>
                          )}
                        </div>
                      ))}
                      {/* Status field */}
                      <div className="mt-4">
                        <label className="block text-xs font-600 text-navy-500 mb-1 flex items-center gap-1">
                          <CheckCircle2 size={12} /> Statut
                        </label>
                        {editMode ? (
                          <select
                            value={(form.status) ?? 'actif'}
                            onChange={(e) => setForm((prev) => ({ ...prev, status: e.target.value as AthleteStatus }))}
                            className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                          >
                            {Object.entries(STATUS_CONFIG).map(([val, cfg]) => (
                              <option key={val} value={val}>{cfg.label}</option>
                            ))}
                          </select>
                        ) : (
                          <span className={`inline-block text-xs font-600 px-2 py-1 rounded ${STATUS_CONFIG[selectedAthlete.status]?.color}`}>
                            {STATUS_CONFIG[selectedAthlete.status]?.label}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* ── Emergency Contact ── */}
                <div className="bg-white rounded-xl border border-navy-200 card-shadow overflow-hidden">
                  <button
                    onClick={() => toggleSection('emergency')}
                    className="w-full flex items-center justify-between px-5 py-4 hover:bg-navy-50 transition-colors"
                  >
                    <div className="flex items-center gap-2 text-navy-800 font-600">
                      <AlertCircle size={16} className="text-red-500" />
                      Contact d&apos;urgence
                    </div>
                    {expandedSections.emergency ? <ChevronUp size={16} className="text-navy-400" /> : <ChevronDown size={16} className="text-navy-400" />}
                  </button>
                  {expandedSections.emergency && (
                    <div className="px-5 pb-5 grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-navy-100">
                      {[
                        { label: 'Nom', key: 'emergency_contact_name' },
                        { label: 'Téléphone', key: 'emergency_contact_phone' },
                        { label: 'Relation', key: 'emergency_contact_relation' },
                      ].map(({ label, key }) => (
                        <div key={key} className="mt-4">
                          <label className="block text-xs font-600 text-navy-500 mb-1">{label}</label>
                          {editMode ? (
                            <input
                              type="text"
                              value={(form as any)[key] ?? ''}
                              onChange={(e) => setForm((prev) => ({ ...prev, [key]: e.target.value }))}
                              className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                            />
                          ) : (
                            <p className="text-sm text-navy-800 py-2 px-3 bg-navy-50 rounded-lg">
                              {(selectedAthlete as any)[key] || <span className="text-navy-400 italic">Non renseigné</span>}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* ── Belt History ── */}
                <div className="bg-white rounded-xl border border-navy-200 card-shadow overflow-hidden">
                  <button
                    onClick={() => toggleSection('belt')}
                    className="w-full flex items-center justify-between px-5 py-4 hover:bg-navy-50 transition-colors"
                  >
                    <div className="flex items-center gap-2 text-navy-800 font-600">
                      <Award size={16} className="text-yellow-500" />
                      Progression des ceintures
                    </div>
                    {expandedSections.belt ? <ChevronUp size={16} className="text-navy-400" /> : <ChevronDown size={16} className="text-navy-400" />}
                  </button>
                  {expandedSections.belt && (
                    <div className="border-t border-navy-100">
                      {/* Belt progression visual */}
                      {beltHistory.length > 0 && (
                        <div className="px-5 py-4 border-b border-navy-50">
                          <p className="text-xs font-600 text-navy-500 mb-3">Progression</p>
                          <div className="flex items-center gap-1 flex-wrap">
                            {[...beltHistory].reverse().map((entry, idx) => {
                              const bc = getBeltConfig(entry.belt);
                              return (
                                <React.Fragment key={entry.id}>
                                  <span className={`text-[10px] font-600 px-2 py-1 rounded ${bc.color}`}>
                                    {bc.label}
                                  </span>
                                  {idx < beltHistory.length - 1 && (
                                    <TrendingUp size={10} className="text-navy-300" />
                                  )}
                                </React.Fragment>
                              );
                            })}
                          </div>
                        </div>
                      )}
                      {canEdit && (
                        <div className="px-5 py-3 border-b border-navy-50">
                          {!showBeltForm ? (
                            <button
                              onClick={() => setShowBeltForm(true)}
                              className="flex items-center gap-1.5 text-sm text-primary-600 font-600 hover:text-primary-700 transition-colors"
                            >
                              <Plus size={14} /> Ajouter une entrée
                            </button>
                          ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label className="block text-xs font-600 text-navy-500 mb-1">Ceinture</label>
                                <select
                                  value={beltForm.belt}
                                  onChange={(e) => setBeltForm((p) => ({ ...p, belt: e.target.value as BeltId }))}
                                  className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                                >
                                  {BELT_OPTIONS.map((b) => (
                                    <option key={b.value} value={b.value}>{b.label}</option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="block text-xs font-600 text-navy-500 mb-1">Date d&apos;examen</label>
                                <input
                                  type="date"
                                  value={beltForm.exam_date}
                                  onChange={(e) => setBeltForm((p) => ({ ...p, exam_date: e.target.value }))}
                                  className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-600 text-navy-500 mb-1">Certifié par</label>
                                <input
                                  type="text"
                                  value={beltForm.certified_by}
                                  onChange={(e) => setBeltForm((p) => ({ ...p, certified_by: e.target.value }))}
                                  placeholder="Nom du certificateur"
                                  className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-600 text-navy-500 mb-1">Notes</label>
                                <input
                                  type="text"
                                  value={beltForm.notes}
                                  onChange={(e) => setBeltForm((p) => ({ ...p, notes: e.target.value }))}
                                  placeholder="Notes optionnelles"
                                  className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                                />
                              </div>
                              <div className="sm:col-span-2 flex gap-2 justify-end">
                                <button
                                  onClick={() => { setShowBeltForm(false); setBeltForm(EMPTY_BELT_FORM); }}
                                  className="px-3 py-1.5 text-sm border border-navy-200 rounded-lg text-navy-600 hover:bg-navy-50 transition-colors"
                                >
                                  Annuler
                                </button>
                                <button
                                  onClick={addBeltEntry}
                                  disabled={savingBelt}
                                  className="px-3 py-1.5 text-sm gradient-orange text-white rounded-lg font-600 hover:opacity-90 transition-opacity disabled:opacity-60"
                                >
                                  {savingBelt ? 'Ajout...' : 'Ajouter'}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                      {beltHistory.length === 0 ? (
                        <p className="px-5 py-4 text-sm text-navy-400 italic">Aucun historique de ceinture</p>
                      ) : (
                        <div className="divide-y divide-navy-50">
                          {beltHistory.map((entry) => {
                            const belt = getBeltConfig(entry.belt);
                            return (
                              <div key={entry.id} className="px-5 py-3 flex items-center justify-between gap-3">
                                <div className="flex items-center gap-3">
                                  <span className={`text-xs font-600 px-2 py-0.5 rounded ${belt.color}`}>
                                    {belt.label}
                                  </span>
                                  <div>
                                    {entry.exam_date && (
                                      <p className="text-xs text-navy-600">
                                        <span className="font-500">Examen:</span> {entry.exam_date}
                                      </p>
                                    )}
                                    {entry.certified_by && (
                                      <p className="text-xs text-navy-500">Certifié par: {entry.certified_by}</p>
                                    )}
                                    {entry.notes && (
                                      <p className="text-xs text-navy-400 italic">{entry.notes}</p>
                                    )}
                                  </div>
                                </div>
                                {canEdit && (
                                  <button
                                    onClick={() => deleteBeltEntry(entry.id)}
                                    className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* ── Club Affiliation / Transfers ── */}
                <div className="bg-white rounded-xl border border-navy-200 card-shadow overflow-hidden">
                  <button
                    onClick={() => toggleSection('club')}
                    className="w-full flex items-center justify-between px-5 py-4 hover:bg-navy-50 transition-colors"
                  >
                    <div className="flex items-center gap-2 text-navy-800 font-600">
                      <Building2 size={16} className="text-secondary-500" />
                      Affiliation & Transferts de club
                    </div>
                    {expandedSections.club ? <ChevronUp size={16} className="text-navy-400" /> : <ChevronDown size={16} className="text-navy-400" />}
                  </button>
                  {expandedSections.club && (
                    <div className="border-t border-navy-100">
                      <div className="px-5 py-3 bg-navy-50 border-b border-navy-100">
                        <p className="text-xs text-navy-500 font-500">Club actuel</p>
                        <p className="text-sm font-700 text-navy-800 mt-0.5">{selectedAthlete.club || 'Non affilié'}</p>
                        {selectedAthlete.ligue && (
                          <p className="text-xs text-navy-500 mt-0.5">Ligue: {selectedAthlete.ligue}</p>
                        )}
                      </div>
                      {canEdit && (
                        <div className="px-5 py-3 border-b border-navy-50">
                          {!showTransferForm ? (
                            <button
                              onClick={() => setShowTransferForm(true)}
                              className="flex items-center gap-1.5 text-sm text-secondary-600 font-600 hover:text-secondary-700 transition-colors"
                            >
                              <ArrowLeftRight size={14} /> Enregistrer un transfert
                            </button>
                          ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                              <div>
                                <label className="block text-xs font-600 text-navy-500 mb-1">Nouveau club</label>
                                <input
                                  type="text"
                                  value={transferForm.to_club}
                                  onChange={(e) => setTransferForm((p) => ({ ...p, to_club: e.target.value }))}
                                  placeholder="Nom du club"
                                  className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-600 text-navy-500 mb-1">Date de transfert</label>
                                <input
                                  type="date"
                                  value={transferForm.transfer_date}
                                  onChange={(e) => setTransferForm((p) => ({ ...p, transfer_date: e.target.value }))}
                                  className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-600 text-navy-500 mb-1">Motif</label>
                                <input
                                  type="text"
                                  value={transferForm.reason}
                                  onChange={(e) => setTransferForm((p) => ({ ...p, reason: e.target.value }))}
                                  placeholder="Motif optionnel"
                                  className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300"
                                />
                              </div>
                              <div className="sm:col-span-3 flex gap-2 justify-end">
                                <button
                                  onClick={() => { setShowTransferForm(false); setTransferForm({ to_club: '', transfer_date: '', reason: '' }); }}
                                  className="px-3 py-1.5 text-sm border border-navy-200 rounded-lg text-navy-600 hover:bg-navy-50 transition-colors"
                                >
                                  Annuler
                                </button>
                                <button
                                  onClick={addTransfer}
                                  disabled={savingTransfer || !transferForm.to_club || !transferForm.transfer_date}
                                  className="px-3 py-1.5 text-sm bg-secondary-500 text-white rounded-lg font-600 hover:bg-secondary-600 transition-colors disabled:opacity-60"
                                >
                                  {savingTransfer ? 'Enregistrement...' : 'Enregistrer'}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                      {clubTransfers.length === 0 ? (
                        <p className="px-5 py-4 text-sm text-navy-400 italic">Aucun transfert enregistré</p>
                      ) : (
                        <div className="divide-y divide-navy-50">
                          {clubTransfers.map((transfer) => (
                            <div key={transfer.id} className="px-5 py-3 flex items-center gap-3">
                              <ArrowLeftRight size={14} className="text-secondary-400 shrink-0" />
                              <div>
                                <p className="text-sm text-navy-700">
                                  <span className="text-navy-400">{transfer.from_club || 'N/A'}</span>
                                  {' → '}
                                  <span className="font-600 text-navy-800">{transfer.to_club}</span>
                                </p>
                                <p className="text-xs text-navy-400">
                                  {transfer.transfer_date}
                                  {transfer.reason && ` · ${transfer.reason}`}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* ── Competition History ── */}
                <div className="bg-white rounded-xl border border-navy-200 card-shadow overflow-hidden">
                  <button
                    onClick={() => toggleSection('competitions')}
                    className="w-full flex items-center justify-between px-5 py-4 hover:bg-navy-50 transition-colors"
                  >
                    <div className="flex items-center gap-2 text-navy-800 font-600">
                      <Trophy size={16} className="text-primary-500" />
                      Historique des compétitions
                      {competitionEntries.length > 0 && (
                        <span className="text-xs font-600 px-2 py-0.5 rounded-full bg-primary-100 text-primary-700">
                          {competitionEntries.length}
                        </span>
                      )}
                    </div>
                    {expandedSections.competitions ? <ChevronUp size={16} className="text-navy-400" /> : <ChevronDown size={16} className="text-navy-400" />}
                  </button>
                  {expandedSections.competitions && (
                    <div className="border-t border-navy-100">
                      {loadingCompHistory ? (
                        <p className="px-5 py-4 text-sm text-navy-400">Chargement...</p>
                      ) : competitionEntries.length === 0 ? (
                        <p className="px-5 py-4 text-sm text-navy-400 italic">Aucune compétition enregistrée</p>
                      ) : (
                        <>
                          {/* Results by category */}
                          {Object.keys(compStats.byCategory).length > 0 && (
                            <div className="px-5 py-3 border-b border-navy-50">
                              <p className="text-xs font-600 text-navy-500 mb-2 flex items-center gap-1">
                                <BarChart2 size={12} />
                                Résultats par discipline
                              </p>
                              <div className="flex flex-wrap gap-2">
                                {Object.entries(compStats.byCategory).map(([cat, data]) => (
                                  <div key={cat} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy-50 border border-navy-100">
                                    <span className="text-xs font-700 text-navy-700">{cat}</span>
                                    <span className="text-xs text-navy-500">{data.total} compét.</span>
                                    {data.podium > 0 && (
                                      <span className="text-xs text-amber-600 font-600">{data.podium} podium</span>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                          <div className="divide-y divide-navy-50">
                            {competitionEntries.map((entry) => (
                              <div key={entry.id} className="px-5 py-3 flex items-start justify-between gap-3">
                                <div className="flex items-start gap-3 min-w-0">
                                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                    entry.rank === 1 ? 'bg-yellow-100' :
                                    entry.rank === 2 ? 'bg-slate-100' :
                                    entry.rank === 3 ? 'bg-amber-100' : 'bg-navy-50'
                                  }`}>
                                    {entry.rank && entry.rank <= 3 ? (
                                      <Medal size={14} className={
                                        entry.rank === 1 ? 'text-yellow-600' :
                                        entry.rank === 2 ? 'text-slate-500' :
                                        entry.rank === 3 ? 'text-amber-700' : 'text-navy-600'
                                      } />
                                    ) : (
                                      <Target size={14} className="text-navy-400" />
                                    )}
                                  </div>
                                  <div className="min-w-0">
                                    <p className="text-sm font-600 text-navy-800 truncate">{entry.competition_name}</p>
                                    <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                                      {entry.competition_type && (
                                        <span className="text-xs px-1.5 py-0.5 rounded bg-primary-50 text-primary-700 font-500">
                                          {entry.competition_type}
                                        </span>
                                      )}
                                      {entry.category && (
                                        <span className="text-xs text-navy-500">{entry.category}</span>
                                      )}
                                      {entry.competition_date && (
                                        <span className="text-xs text-navy-400 flex items-center gap-1">
                                          <Clock size={10} />
                                          {new Date(entry.competition_date).toLocaleDateString('fr-FR')}
                                        </span>
                                      )}
                                    </div>
                                    {entry.notes && (
                                      <p className="text-xs text-navy-400 italic mt-0.5">{entry.notes}</p>
                                    )}
                                  </div>
                                </div>
                                <div className="text-right shrink-0">
                                  {entry.rank && (
                                    <span className={`text-sm font-800 ${
                                      entry.rank === 1 ? 'text-yellow-600' :
                                      entry.rank === 2 ? 'text-slate-500' :
                                      entry.rank === 3 ? 'text-amber-700' : 'text-navy-600'
                                    }`}>
                                      {entry.rank === 1 ? '🥇' : entry.rank === 2 ? '🥈' : entry.rank === 3 ? '🥉' : `${entry.rank}e`}
                                    </span>
                                  )}
                                  {entry.result && (
                                    <p className="text-xs text-navy-500 mt-0.5">{entry.result}</p>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {/* ── Event Registrations / Participation Status ── */}
                <div className="bg-white rounded-xl border border-navy-200 card-shadow overflow-hidden">
                  <button
                    onClick={() => toggleSection('registrations')}
                    className="w-full flex items-center justify-between px-5 py-4 hover:bg-navy-50 transition-colors"
                  >
                    <div className="flex items-center gap-2 text-navy-800 font-600">
                      <Calendar size={16} className="text-secondary-500" />
                      Statut de participation aux événements
                      {eventRegistrations.length > 0 && (
                        <span className="text-xs font-600 px-2 py-0.5 rounded-full bg-secondary-100 text-secondary-700">
                          {eventRegistrations.length}
                        </span>
                      )}
                    </div>
                    {expandedSections.registrations ? <ChevronUp size={16} className="text-navy-400" /> : <ChevronDown size={16} className="text-navy-400" />}
                  </button>
                  {expandedSections.registrations && (
                    <div className="border-t border-navy-100">
                      {loadingCompHistory ? (
                        <p className="px-5 py-4 text-sm text-navy-400">Chargement...</p>
                      ) : eventRegistrations.length === 0 ? (
                        <p className="px-5 py-4 text-sm text-navy-400 italic">Aucune inscription aux événements</p>
                      ) : (
                        <div className="divide-y divide-navy-50">
                          {eventRegistrations.map((reg) => {
                            const regStatus = REGISTRATION_STATUS_CONFIG[reg.registration_status] ?? { label: reg.registration_status, color: 'bg-navy-100 text-navy-600' };
                            const payStatus = PAYMENT_STATUS_CONFIG[reg.payment_status] ?? { label: reg.payment_status, color: 'text-navy-500' };
                            return (
                              <div key={reg.id} className="px-5 py-3 flex items-center justify-between gap-3">
                                <div className="min-w-0">
                                  <p className="text-sm font-600 text-navy-800 truncate">
                                    {reg.category_name || 'Catégorie non définie'}
                                  </p>
                                  <p className="text-xs text-navy-400 mt-0.5 flex items-center gap-1">
                                    <Clock size={10} />
                                    {new Date(reg.created_at).toLocaleDateString('fr-FR')}
                                  </p>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className={`text-xs font-600 px-2 py-0.5 rounded-lg ${regStatus.color}`}>
                                    {regStatus.label}
                                  </span>
                                  <span className={`text-xs font-600 ${payStatus.color}`}>
                                    {payStatus.label}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* ── Profile Photo & Certificates ── */}
                <div className="bg-white rounded-xl border border-navy-200 card-shadow overflow-hidden">
                  <button
                    onClick={() => toggleSection('files')}
                    className="w-full flex items-center justify-between px-5 py-4 hover:bg-navy-50 transition-colors"
                  >
                    <div className="flex items-center gap-2 text-navy-800 font-600">
                      <Camera size={16} className="text-primary-500" />
                      Photo de Profil &amp; Certificats
                    </div>
                    {expandedSections.files ? <ChevronUp size={16} className="text-navy-400" /> : <ChevronDown size={16} className="text-navy-400" />}
                  </button>
                  {expandedSections.files && (
                    <div className="border-t border-navy-100 p-5 space-y-6">
                      {/* Profile Photo */}
                      <div>
                        <p className="text-xs font-600 text-navy-500 uppercase tracking-wider mb-3">Photo de Profil</p>
                        <div className="flex items-start gap-4">
                          <div className="w-24 h-24 rounded-xl border-2 border-navy-200 overflow-hidden bg-navy-50 flex items-center justify-center shrink-0">
                            <EntityVisual kind="athlete" name={selectedAthlete.name} imageUrl={selectedAthlete.profile_photo_url} className="h-full w-full" shape="square" />
                          </div>
                          {canEdit && (
                            <div className="flex flex-col gap-2">
                              <input
                                ref={photoInputRef}
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                className="hidden"
                                onChange={e => {
                                  const file = e.target.files?.[0];
                                  if (file) uploadProfilePhoto(file);
                                  e.target.value = '';
                                }}
                              />
                              <button
                                onClick={() => photoInputRef.current?.click()}
                                disabled={uploadingPhoto}
                                className="flex items-center gap-2 px-3 py-2 bg-primary-50 border border-primary-200 text-primary-700 rounded-lg text-sm font-medium hover:bg-primary-100 transition-colors disabled:opacity-60"
                              >
                                {uploadingPhoto ? (
                                  <div className="w-4 h-4 border-2 border-primary-300 border-t-primary-600 rounded-full animate-spin" />
                                ) : (
                                  <Upload size={14} />
                                )}
                                {uploadingPhoto ? 'Téléversement...' : 'Changer la photo'}
                              </button>
                              {selectedAthlete.profile_photo_url && (
                                <button
                                  onClick={deleteProfilePhoto}
                                  className="flex items-center gap-2 px-3 py-2 bg-red-50 border border-red-200 text-red-600 rounded-lg text-sm font-medium hover:bg-red-100 transition-colors"
                                >
                                  <Trash2 size={14} /> Supprimer
                                </button>
                              )}
                              <p className="text-xs text-navy-400">JPEG, PNG, WebP — max 5 Mo</p>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Certificates */}
                      <div>
                        <div className="flex items-center justify-between mb-3">
                          <p className="text-xs font-600 text-navy-500 uppercase tracking-wider">Certificats &amp; Documents</p>
                          {canEdit && (
                            <button
                              onClick={() => setShowCertForm(true)}
                              className="flex items-center gap-1.5 text-sm text-primary-600 font-600 hover:text-primary-700 transition-colors"
                            >
                              <Plus size={14} /> Ajouter
                            </button>
                          )}
                        </div>

                        {showCertForm && canEdit && (
                          <div className="bg-navy-50 rounded-xl p-4 mb-4 space-y-3">
                            <div>
                              <label className="block text-xs font-600 text-navy-600 mb-1.5">Nom du certificat</label>
                              <input
                                type="text"
                                value={certName}
                                onChange={e => setCertName(e.target.value)}
                                placeholder="Ex: Certificat médical 2024"
                                className="w-full px-3 py-2 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-600 text-navy-600 mb-1.5">Fichier</label>
                              <input
                                ref={certInputRef}
                                type="file"
                                accept="image/jpeg,image/png,image/webp,application/pdf"
                                className="hidden"
                                onChange={e => setCertFile(e.target.files?.[0] || null)}
                              />
                              <button
                                onClick={() => certInputRef.current?.click()}
                                className="flex items-center gap-2 px-3 py-2 border border-navy-200 rounded-lg text-sm text-navy-600 hover:bg-white transition-colors w-full justify-center"
                              >
                                <FileText size={14} />
                                {certFile ? certFile.name : 'Choisir un fichier'}
                              </button>
                              <p className="text-xs text-navy-400 mt-1">JPEG, PNG, WebP, PDF — max 10 Mo</p>
                            </div>
                            <div className="flex gap-2">
                              <button
                                onClick={() => { setShowCertForm(false); setCertFile(null); setCertName(''); }}
                                className="flex-1 px-3 py-2 border border-navy-200 rounded-lg text-sm text-navy-600 hover:bg-white transition-colors"
                              >
                                Annuler
                              </button>
                              <button
                                onClick={uploadCertificate}
                                disabled={!certFile || uploadingCert}
                                className="flex-1 flex items-center justify-center gap-2 px-3 py-2 bg-primary-600 hover:bg-primary-700 disabled:opacity-60 text-white rounded-lg text-sm font-medium transition-colors"
                              >
                                {uploadingCert ? (
                                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                ) : (
                                  <Upload size={14} />
                                )}
                                {uploadingCert ? 'Téléversement...' : 'Téléverser'}
                              </button>
                            </div>
                          </div>
                        )}

                        {!selectedAthlete.certificate_urls || selectedAthlete.certificate_urls.length === 0 ? (
                          <p className="text-sm text-navy-400 italic">Aucun certificat enregistré</p>
                        ) : (
                          <div className="space-y-2">
                            {selectedAthlete.certificate_urls.map((cert, idx) => (
                              <div key={idx} className="flex items-center justify-between gap-3 p-3 bg-navy-50 rounded-lg">
                                <div className="flex items-center gap-2 min-w-0">
                                  <FileText size={16} className="text-primary-500 shrink-0" />
                                  <div className="min-w-0">
                                    <p className="text-sm font-medium text-navy-800 truncate">{cert.name}</p>
                                    <p className="text-xs text-navy-400">{new Date(cert.uploaded_at).toLocaleDateString('fr-FR')}</p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <PrivateDocumentButton
                                    value={cert.url}
                                    buckets={['athlete-files']}
                                    name={cert.name}
                                    className="p-1.5 text-navy-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors"
                                  >
                                    <Download size={14} />
                                  </PrivateDocumentButton>
                                  {canEdit && (
                                    <button
                                      onClick={() => deleteCertificate(cert)}
                                      className="p-1.5 text-navy-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                      title="Supprimer"
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
