'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { Swords, Plus, Users, Trophy, Calendar, MapPin, Search, X, Save, Clock, UserCheck, Shield, RefreshCw, Upload, Image as ImageIcon, Loader2, CheckCircle2, AlertCircle, XCircle, Scale, Edit2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import EventCreateEditModal from '@/components/EventCreateEditModal';



type RegType = 'individual' | 'team';
type RegStatus = 'pending' | 'approved' | 'rejected' | 'waitlisted';

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  status: string;
  date_start: string;
  date_end: string;
  location: string;
  registration_deadline: string;
  categories: string[];
}

interface KyorugiReg {
  id: string;
  competition_id: string;
  club_name: string;
  registrant_type: RegType;
  athlete_name: string;
  athlete_license: string;
  athlete_dob: string | null;
  athlete_gender: string;
  weight_category: string;
  age_category: string;
  belt_grade: string;
  id_photo_url: string | null;
  coach1_name: string;
  coach1_license: string;
  coach2_name: string;
  coach2_license: string;
  team_name: string;
  team_members: any[];
  registration_status: RegStatus;
  payment_status: string;
  notes: string;
  created_at: string;
}

interface Athlete {
  id: string;
  name: string;
  license_no: string | null;
  club: string;
  belt: string | null;
  gender: string | null;
  weight: string | null;
  category: string | null;
  age: number | null;
  license_status: string | null;
  license_expiry_date: string | null;
  insurance_valid: boolean | null;
  insurance_expiry_date: string | null;
}

interface EligibilityCheck {
  licenseValid: boolean | null;
  licenseExpiry: string | null;
  medicalCertValid: boolean | null;
  medicalCertExpiry: string | null;
  weightCategoryMatch: boolean | null;
  athleteWeight: string | null;
  loading: boolean;
  checked: boolean;
}

const WEIGHT_CATEGORIES = [
  '-29kg', '-33kg', '-37kg', '-41kg', '-45kg', '-49kg', '-53kg',
  '-57kg', '-61kg', '-65kg', '-68kg', '-73kg', '-78kg', '-87kg', '+87kg'
];

const AGE_CATEGORIES = ['Poussin', 'Benjamin', 'Minime', 'Cadet', 'Junior', 'Senior', 'Vétéran'];

const BELT_GRADES = ['Blanche', 'Jaune', 'Orange', 'Verte', 'Bleue', 'Rouge', '1er Dan', '2e Dan', '3e Dan', '4e Dan', '5e Dan', '6e Dan'];

export default function KyorugiPage() {
  const supabase = createClient();
  const { user, role, profile, isSuperAdmin } = useAuth();
  const { toasts, addToast, removeToast } = useToast();

  const canManageKyorugi = profile?.isActive === true && (isSuperAdmin || role === 'federation' || role === 'ligue');

  const [activeView, setActiveView] = useState<'competitions' | 'register' | 'registrations' | 'manage'>('competitions');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [registrations, setRegistrations] = useState<KyorugiReg[]>([]);
  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<RegStatus | 'all'>('all');

  // Event modal state
  const [showEventModal, setShowEventModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState<Competition | null>(null);

  // Photo upload state
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Athlete autocomplete state
  const [athleteSearch, setAthleteSearch] = useState('');
  const [athleteSuggestions, setAthleteSuggestions] = useState<Athlete[]>([]);
  const [athleteSearchLoading, setAthleteSearchLoading] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [selectedAthlete, setSelectedAthlete] = useState<Athlete | null>(null);
  const athleteSearchRef = useRef<HTMLDivElement>(null);

  // Eligibility check state
  const [eligibility, setEligibility] = useState<EligibilityCheck>({
    licenseValid: null,
    licenseExpiry: null,
    medicalCertValid: null,
    medicalCertExpiry: null,
    weightCategoryMatch: null,
    athleteWeight: null,
    loading: false,
    checked: false,
  });

  // Registration form
  const [regType, setRegType] = useState<RegType>('individual');
  const [form, setForm] = useState({
    club_name: '',
    athlete_name: '',
    athlete_license: '',
    athlete_dob: '',
    athlete_gender: 'H',
    weight_category: '',
    age_category: '',
    belt_grade: '',
    id_photo_url: '',
    coach1_name: '',
    coach1_license: '',
    coach2_name: '',
    coach2_license: '',
    team_name: '',
    notes: '',
  });
  const [teamMembers, setTeamMembers] = useState<{ name: string; license: string; weight: string }[]>([
    { name: '', license: '', weight: '' }
  ]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    const [compRes, regRes] = await Promise.all([
      supabase.from('competitions').select('*').eq('comp_type', 'Kyorugi').order('date_start', { ascending: false }),
      supabase.from('kyorugi_registrations').select('*').order('created_at', { ascending: false }),
    ]);
    if (compRes.data) setCompetitions(compRes.data);
    if (regRes.data) setRegistrations(regRes.data);
    setLoading(false);
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Real-time subscription
  useEffect(() => {
    const ch = supabase.channel('kyorugi-regs')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kyorugi_registrations' }, fetchData)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, []);

  // Close suggestions on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (athleteSearchRef.current && !athleteSearchRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Athlete search with debounce
  useEffect(() => {
    if (!athleteSearch.trim() || athleteSearch.length < 2) {
      setAthleteSuggestions([]);
      setShowSuggestions(false);
      return;
    }
    const timer = setTimeout(async () => {
      setAthleteSearchLoading(true);
      const { data } = await supabase
        .from('athletes')
        .select('id, name, license_no, club, belt, gender, weight, category, age')
        .or(`name.ilike.%${athleteSearch}%,license_no.ilike.%${athleteSearch}%`)
        .eq('status', 'actif')
        .limit(8);
      setAthleteSuggestions((data || []) as unknown as Athlete[]);
      setShowSuggestions(true);
      setAthleteSearchLoading(false);
    }, 300);
    return () => clearTimeout(timer);
  }, [athleteSearch]);

  const beltLabelMap: Record<string, string> = {
    blanche: 'Blanche', jaune: 'Jaune', orange: 'Orange', verte: 'Verte',
    bleue: 'Bleue', rouge: 'Rouge', '1dan': '1er Dan', '2dan': '2e Dan',
    '3dan': '3e Dan', '4dan': '4e Dan', '5dan': '5e Dan', '6dan': '6e Dan',
  };

  const handleSelectAthlete = (athlete: Athlete) => {
    setSelectedAthlete(athlete);
    setAthleteSearch(athlete.name);
    setShowSuggestions(false);
    setForm(prev => ({
      ...prev,
      athlete_name: athlete.name,
      athlete_license: athlete.license_no || '',
      athlete_gender: athlete.gender || 'H',
      weight_category: athlete.weight || '',
      age_category: athlete.category || '',
      belt_grade: athlete.belt ? (beltLabelMap[athlete.belt] || athlete.belt) : '',
      club_name: prev.club_name || athlete.club || '',
    }));
    // Trigger eligibility check
    checkAthleteEligibility(athlete, athlete.weight || '');
  };

  const checkAthleteEligibility = async (athlete: Athlete, weightCategory: string) => {
    setEligibility(prev => ({ ...prev, loading: true, checked: false }));
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // 1. License check
    const licenseExpiry = athlete.license_expiry_date ? new Date(athlete.license_expiry_date) : null;
    const licenseValid =
      athlete.license_status === 'active' &&
      (licenseExpiry === null || licenseExpiry >= today);

    // 2. Medical cert check — query public_registrations for latest cert
    let medicalCertValid: boolean | null = null;
    let medicalCertExpiry: string | null = null;
    try {
      const { data: certData } = await supabase
        .from('public_registrations')
        .select('medical_cert_expiry, medical_cert_status')
        .eq('license_no', athlete.license_no || '')
        .not('medical_cert_expiry', 'is', null)
        .order('medical_cert_expiry', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (certData?.medical_cert_expiry) {
        medicalCertExpiry = certData.medical_cert_expiry;
        const certDate = new Date(certData.medical_cert_expiry);
        medicalCertValid = certDate >= today;
      } else {
        // Also check athlete_competition_entries
        const { data: entryData } = await supabase
          .from('athlete_competition_entries')
          .select('medical_cert_expiry, medical_cert_status')
          .eq('athlete_id', athlete.id)
          .not('medical_cert_expiry', 'is', null)
          .order('medical_cert_expiry', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (entryData?.medical_cert_expiry) {
          medicalCertExpiry = entryData.medical_cert_expiry;
          const certDate = new Date(entryData.medical_cert_expiry);
          medicalCertValid = certDate >= today;
        } else {
          medicalCertValid = null; // No cert found
        }
      }
    } catch {
      medicalCertValid = null;
    }

    // 3. Weight category match check
    let weightCategoryMatch: boolean | null = null;
    const athleteWeight = athlete.weight || null;
    if (weightCategory && athleteWeight) {
      weightCategoryMatch = athleteWeight === weightCategory;
    } else if (weightCategory) {
      weightCategoryMatch = null; // No athlete weight on file to compare
    }

    setEligibility({
      licenseValid,
      licenseExpiry: athlete.license_expiry_date,
      medicalCertValid,
      medicalCertExpiry,
      weightCategoryMatch,
      athleteWeight,
      loading: false,
      checked: true,
    });
  };

  const handleClearAthlete = () => {
    setSelectedAthlete(null);
    setAthleteSearch('');
    setAthleteSuggestions([]);
    setShowSuggestions(false);
    setEligibility({ licenseValid: null, licenseExpiry: null, medicalCertValid: null, medicalCertExpiry: null, weightCategoryMatch: null, athleteWeight: null, loading: false, checked: false });
    setForm(prev => ({
      ...prev,
      athlete_name: '',
      athlete_license: '',
    }));
  };

  // Re-check weight match when weight_category changes after athlete selected
  useEffect(() => {
    if (selectedAthlete && eligibility.checked && form.weight_category) {
      const athleteWeight = selectedAthlete.weight || null;
      const match = athleteWeight ? athleteWeight === form.weight_category : null;
      setEligibility(prev => ({ ...prev, weightCategoryMatch: match }));
    }
  }, [form.weight_category]);

  const isEligibilityBlocking = eligibility.checked && (
    eligibility.licenseValid === false ||
    eligibility.medicalCertValid === false
  );

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      addToast({ type: 'error', message: 'La photo ne doit pas dépasser 5 Mo' });
      return;
    }
    setPhotoFile(file);
    const reader = new FileReader();
    reader.onloadend = () => setPhotoPreview(reader.result as string);
    reader.readAsDataURL(file);
  };

  const uploadPhoto = async (): Promise<string | null> => {
    if (!photoFile) return form.id_photo_url || null;
    setUploadingPhoto(true);
    try {
      const ext = photoFile.name.split('.').pop();
      const fileName = `kyorugi/${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`;
      const { error } = await supabase.storage.from('id-photos').upload(fileName, photoFile, { upsert: true });
      if (error) throw error;
      const { data: urlData } = supabase.storage.from('id-photos').getPublicUrl(fileName);
      return urlData?.publicUrl || null;
    } catch (err: any) {
      addToast({ type: 'error', message: `Erreur upload photo: ${err.message}` });
      return null;
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSubmitRegistration = async () => {
    if (!selectedComp) { addToast({ type: 'error', message: 'Veuillez sélectionner une compétition' }); return; }
    if (!form.club_name.trim()) { addToast({ type: 'error', message: 'Le nom du club est requis' }); return; }
    if (regType === 'individual' && !form.athlete_name.trim()) { addToast({ type: 'error', message: 'Le nom de l\'athlète est requis' }); return; }
    if (regType === 'team' && !form.team_name.trim()) { addToast({ type: 'error', message: 'Le nom de l\'équipe est requis' }); return; }

    // Block if eligibility checks failed
    if (isEligibilityBlocking) {
      addToast({ type: 'error', message: 'L\'athlète ne satisfait pas les critères d\'éligibilité. Veuillez corriger les problèmes avant de soumettre.' });
      return;
    }

    setSaving(true);
    const uploadedPhotoUrl = await uploadPhoto();

    const payload = {
      competition_id: selectedComp.id,
      club_name: form.club_name,
      registrant_type: regType,
      athlete_name: regType === 'individual' ? form.athlete_name : '',
      athlete_license: form.athlete_license,
      athlete_dob: form.athlete_dob || null,
      athlete_gender: form.athlete_gender,
      weight_category: form.weight_category,
      age_category: form.age_category,
      belt_grade: form.belt_grade,
      id_photo_url: uploadedPhotoUrl,
      coach1_name: form.coach1_name,
      coach1_license: form.coach1_license,
      coach2_name: form.coach2_name,
      coach2_license: form.coach2_license,
      team_name: regType === 'team' ? form.team_name : '',
      team_members: regType === 'team' ? teamMembers : [],
      notes: form.notes,
      submitted_by: user?.id || null,
    };

    const { error } = await supabase.from('kyorugi_registrations').insert(payload);
    setSaving(false);
    if (error) addToast({ type: 'error', message: error.message });
    else {
      addToast({ type: 'success', message: 'Inscription soumise avec succès !' });
      setForm({ club_name: '', athlete_name: '', athlete_license: '', athlete_dob: '', athlete_gender: 'H', weight_category: '', age_category: '', belt_grade: '', id_photo_url: '', coach1_name: '', coach1_license: '', coach2_name: '', coach2_license: '', team_name: '', notes: '' });
      setTeamMembers([{ name: '', license: '', weight: '' }]);
      setPhotoFile(null);
      setPhotoPreview(null);
      setActiveView('registrations');
      fetchData();
    }
  };

  const updateRegStatus = async (id: string, registration_status: RegStatus) => {
    if (!canManageKyorugi) return;
    const { error } = await supabase.from('kyorugi_registrations').update({ registration_status }).eq('id', id);
    if (error) addToast({ type: 'error', message: error.message });
    else { addToast({ type: 'success', message: 'Statut mis à jour' }); fetchData(); }
  };

  const filteredRegs = registrations.filter(r => {
    const matchSearch = !search || r.athlete_name?.toLowerCase().includes(search.toLowerCase()) || r.club_name?.toLowerCase().includes(search.toLowerCase()) || r.team_name?.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === 'all' || r.registration_status === statusFilter;
    const matchComp = !selectedComp || r.competition_id === selectedComp.id;
    return matchSearch && matchStatus && matchComp;
  });

  const inputClass = 'w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all bg-white';

  const statusConfig: Record<RegStatus, { label: string; color: string }> = {
    pending: { label: 'En attente', color: 'bg-yellow-100 text-yellow-700' },
    approved: { label: 'Approuvée', color: 'bg-green-100 text-green-700' },
    rejected: { label: 'Rejetée', color: 'bg-red-100 text-red-700' },
    waitlisted: { label: 'Liste d\'attente', color: 'bg-blue-100 text-blue-700' },
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Header */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 left-1/4 w-96 h-96 bg-primary-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-primary-500/20 border border-primary-500/30">
                  <Swords size={20} className="text-primary-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Espace Compétition de Kyorugi (Combats)</h1>
              </div>
              <p className="text-navy-300 text-sm">Inscriptions aux compétitions de Kyorugi (Combats) — individuel et par équipe</p>
            </div>
            <button onClick={fetchData} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 border border-white/20 text-white text-sm font-600 hover:bg-white/20 transition-all">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              Actualiser
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6">
        {/* View tabs */}
        <div className="flex flex-wrap gap-2 mb-6">
          {[
            { key: 'competitions', label: 'Compétitions Kyorugi (Combats)', icon: Trophy },
            { key: 'register', label: 'S\'inscrire', icon: Plus },
            { key: 'registrations', label: 'Mes inscriptions', icon: Users },
            { key: 'manage', label: 'Gérer les inscriptions', icon: Shield },
          ].filter((v) => v.key !== 'manage' || canManageKyorugi).map((v) => {
            const VIcon = v.icon;
            return (
              <button key={v.key} onClick={() => setActiveView(v.key as any)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-600 transition-all ${activeView === v.key ? 'bg-primary-600 text-white shadow-sm' : 'bg-white text-navy-600 border border-navy-200 hover:bg-navy-50'}`}>
                <VIcon size={15} />
                {v.label}
              </button>
            );
          })}
        </div>

        {/* ── Competitions List ── */}
        {activeView === 'competitions' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm text-navy-500">{competitions.length} Compétition{competitions.length !== 1 ? 's' : ''} Kyorugi (Combat)</p>
              <button
                onClick={() => { setEditingEvent(null); setShowEventModal(true); }}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 transition-all shadow-sm"
              >
                <Plus size={15} />
                Nouvelle compétition
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {competitions.map((comp) => (
                <div key={comp.id} className={`bg-white rounded-2xl border p-5 cursor-pointer transition-all hover:shadow-md ${selectedComp?.id === comp.id ? 'border-primary-400 ring-2 ring-primary-200' : 'border-navy-100'}`}
                  onClick={() => setSelectedComp(comp)}>
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="p-2 rounded-xl bg-primary-50">
                      <Swords size={18} className="text-primary-600" />
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={(e) => { e.stopPropagation(); setEditingEvent(comp); setShowEventModal(true); }}
                        className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"
                        title="Modifier"
                      >
                        <Edit2 size={13} />
                      </button>
                      <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${comp.status === 'à venir' ? 'bg-blue-100 text-blue-700' : comp.status === 'en cours' ? 'bg-orange-100 text-orange-700' : 'bg-gray-100 text-gray-600'}`}>
                        {comp.status}
                      </span>
                    </div>
                  </div>
                  <h3 className="font-700 text-navy-800 text-sm mb-2">{comp.name}</h3>
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-xs text-navy-500">
                      <Calendar size={12} />
                      <span>{comp.date_start}{comp.date_end && comp.date_end !== comp.date_start ? ` — ${comp.date_end}` : ''}</span>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-navy-500">
                      <MapPin size={12} />
                      <span>{comp.location}</span>
                    </div>
                    {comp.registration_deadline && (
                      <div className="flex items-center gap-2 text-xs text-orange-600">
                        <Clock size={12} />
                        <span>Clôture: {comp.registration_deadline}</span>
                      </div>
                    )}
                  </div>
                  {comp.categories?.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1">
                      {comp.categories.slice(0, 3).map((cat: string) => (
                        <span key={cat} className="px-2 py-0.5 rounded text-xs bg-navy-50 text-navy-600">{cat}</span>
                      ))}
                      {comp.categories.length > 3 && <span className="px-2 py-0.5 rounded text-xs bg-navy-50 text-navy-400">+{comp.categories.length - 3}</span>}
                    </div>
                  )}
                  <button onClick={(e) => { e.stopPropagation(); setSelectedComp(comp); setActiveView('register'); }}
                    className="mt-4 w-full py-2 rounded-xl bg-primary-50 text-primary-700 text-sm font-600 hover:bg-primary-100 transition-all">
                    S'inscrire à cette compétition
                  </button>
                </div>
              ))}
              {competitions.length === 0 && !loading && (
                <div className="sm:col-span-2 lg:col-span-3 bg-white rounded-xl border border-navy-100 p-8 text-center">
                  <p className="text-sm text-navy-400 mb-3">Aucune compétition Kyorugi (Combat) disponible pour le moment.</p>
                  <button
                    onClick={() => { setEditingEvent(null); setShowEventModal(true); }}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 transition-all"
                  >
                    <Plus size={14} />
                    Créer la première compétition
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── Registration Form ── */}
        {activeView === 'register' && (
          <div className="max-w-3xl mx-auto">
            <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
              <div className="px-6 py-5 border-b border-navy-100 bg-primary-50">
                <h2 className="font-700 text-navy-800 text-lg">Formulaire d'inscription Kyorugi (Combat)</h2>
                <p className="text-sm text-navy-500 mt-0.5">Remplissez le formulaire pour inscrire votre club à une compétition</p>
              </div>
              <div className="px-6 py-5 space-y-6">
                {/* Competition selection */}
                <div>
                  <label className="block text-xs font-700 text-navy-600 mb-2 uppercase tracking-wide">Compétition *</label>
                  <select value={selectedComp?.id || ''} onChange={(e) => setSelectedComp(competitions.find(c => c.id === e.target.value) || null)}
                    className={inputClass}>
                    <option value="">Sélectionner une compétition...</option>
                    {competitions.filter(c => c.status === 'à venir').map(c => (
                      <option key={c.id} value={c.id}>{c.name} — {c.date_start}</option>
                    ))}
                  </select>
                </div>

                {/* Registration type */}
                <div>
                  <label className="block text-xs font-700 text-navy-600 mb-2 uppercase tracking-wide">Type d'inscription *</label>
                  <div className="grid grid-cols-2 gap-3">
                    {(['individual', 'team'] as RegType[]).map((t) => (
                      <button key={t} onClick={() => setRegType(t)}
                        className={`flex items-center gap-3 p-4 rounded-xl border-2 text-left transition-all ${regType === t ? 'border-primary-400 bg-primary-50' : 'border-navy-200 hover:border-navy-300'}`}>
                        <div className={`p-2 rounded-lg ${regType === t ? 'bg-primary-100' : 'bg-navy-50'}`}>
                          {t === 'individual' ? <UserCheck size={18} className={regType === t ? 'text-primary-600' : 'text-navy-400'} /> : <Users size={18} className={regType === t ? 'text-primary-600' : 'text-navy-400'} />}
                        </div>
                        <div>
                          <p className={`font-700 text-sm ${regType === t ? 'text-primary-700' : 'text-navy-700'}`}>{t === 'individual' ? 'Individuel' : 'Équipe'}</p>
                          <p className="text-xs text-navy-400">{t === 'individual' ? 'Un athlète' : 'Plusieurs athlètes'}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Club info */}
                <div>
                  <label className="block text-xs font-700 text-navy-600 mb-2 uppercase tracking-wide">Informations du Club</label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-600 text-navy-500 mb-1.5">Nom du club *</label>
                      <input type="text" value={form.club_name} onChange={(e) => setForm({ ...form, club_name: e.target.value })}
                        placeholder="Nom officiel du club" className={inputClass} />
                    </div>
                  </div>
                </div>

                {/* Coaches (max 2) */}
                <div>
                  <label className="block text-xs font-700 text-navy-600 mb-2 uppercase tracking-wide">Coachs (maximum 2 par club)</label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-600 text-navy-500 mb-1.5">Coach 1 — Nom</label>
                      <input type="text" value={form.coach1_name} onChange={(e) => setForm({ ...form, coach1_name: e.target.value })}
                        placeholder="Nom du coach principal" className={inputClass} />
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-navy-500 mb-1.5">Coach 1 — N° Licence</label>
                      <input type="text" value={form.coach1_license} onChange={(e) => setForm({ ...form, coach1_license: e.target.value })}
                        placeholder="Numéro de licence" className={inputClass} />
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-navy-500 mb-1.5">Coach 2 — Nom (optionnel)</label>
                      <input type="text" value={form.coach2_name} onChange={(e) => setForm({ ...form, coach2_name: e.target.value })}
                        placeholder="Nom du 2e coach" className={inputClass} />
                    </div>
                    <div>
                      <label className="block text-xs font-600 text-navy-500 mb-1.5">Coach 2 — N° Licence</label>
                      <input type="text" value={form.coach2_license} onChange={(e) => setForm({ ...form, coach2_license: e.target.value })}
                        placeholder="Numéro de licence" className={inputClass} />
                    </div>
                  </div>
                </div>

                {/* Individual athlete */}
                {regType === 'individual' && (
                  <div>
                    <label className="block text-xs font-700 text-navy-600 mb-2 uppercase tracking-wide">Informations de l'Athlète</label>

                    {/* ── Athlete Autocomplete Selector ── */}
                    <div className="mb-4 p-4 rounded-xl bg-primary-50 border border-primary-100">
                      <label className="block text-xs font-700 text-primary-700 mb-2 flex items-center gap-1.5">
                        <Search size={12} />
                        Rechercher un athlète depuis la base de données
                      </label>
                      <div ref={athleteSearchRef} className="relative">
                        <div className="relative">
                          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
                          <input
                            type="text"
                            value={athleteSearch}
                            onChange={(e) => {
                              setAthleteSearch(e.target.value);
                              if (selectedAthlete) setSelectedAthlete(null);
                            }}
                            onFocus={() => athleteSuggestions.length > 0 && setShowSuggestions(true)}
                            placeholder="Taper le nom ou n° de licence de l'athlète..."
                            className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all bg-white"
                          />
                          {athleteSearchLoading && (
                            <Loader2 size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 animate-spin" />
                          )}
                          {!athleteSearchLoading && athleteSearch && (
                            <button
                              type="button"
                              onClick={handleClearAthlete}
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 hover:text-navy-600 transition-colors"
                            >
                              <X size={15} />
                            </button>
                          )}
                        </div>

                        {/* Suggestions dropdown */}
                        {showSuggestions && athleteSuggestions.length > 0 && (
                          <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-white rounded-xl border border-navy-200 shadow-lg overflow-hidden">
                            {athleteSuggestions.map((athlete) => (
                              <button
                                key={athlete.id}
                                type="button"
                                onMouseDown={(e) => { e.preventDefault(); handleSelectAthlete(athlete); }}
                                className="w-full flex items-center gap-3 px-4 py-3 hover:bg-primary-50 transition-colors text-left border-b border-navy-50 last:border-0"
                              >
                                <div className="w-8 h-8 rounded-full bg-primary-100 flex items-center justify-center shrink-0">
                                  <UserCheck size={14} className="text-primary-600" />
                                </div>
                                <div className="flex-1 min-w-0">
                                  <p className="text-sm font-700 text-navy-800 truncate">{athlete.name}</p>
                                  <div className="flex items-center gap-2 mt-0.5">
                                    {athlete.license_no && (
                                      <span className="text-xs text-navy-500">Lic. {athlete.license_no}</span>
                                    )}
                                    {athlete.club && (
                                      <span className="text-xs text-navy-400">• {athlete.club}</span>
                                    )}
                                    {athlete.category && (
                                      <span className="text-xs text-primary-600 font-600">• {athlete.category}</span>
                                    )}
                                  </div>
                                </div>
                                <div className="text-right shrink-0">
                                  {athlete.weight && (
                                    <span className="text-xs font-600 text-navy-600 bg-navy-50 px-2 py-0.5 rounded-full">{athlete.weight}</span>
                                  )}
                                </div>
                              </button>
                            ))}
                          </div>
                        )}

                        {showSuggestions && athleteSuggestions.length === 0 && !athleteSearchLoading && athleteSearch.length >= 2 && (
                          <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-white rounded-xl border border-navy-200 shadow-lg px-4 py-3 text-sm text-navy-400">
                            Aucun athlète trouvé pour « {athleteSearch} »
                          </div>
                        )}
                      </div>

                      {/* Selected athlete badge */}
                      {selectedAthlete && (
                        <div className="mt-3 flex items-center gap-2 px-3 py-2 rounded-lg bg-green-50 border border-green-200">
                          <UserCheck size={14} className="text-green-600 shrink-0" />
                          <span className="text-xs font-700 text-green-700">{selectedAthlete.name}</span>
                          {selectedAthlete.license_no && (
                            <span className="text-xs text-green-600">— Lic. {selectedAthlete.license_no}</span>
                          )}
                          <span className="text-xs text-green-500 ml-auto">Champs pré-remplis ✓</span>
                        </div>
                      )}

                      {/* ── Eligibility Validation Panel ── */}
                      {selectedAthlete && (eligibility.loading || eligibility.checked) && (
                        <div className={`mb-4 rounded-xl border p-4 ${isEligibilityBlocking ? 'bg-red-50 border-red-200' : eligibility.loading ? 'bg-navy-50 border-navy-200' : 'bg-green-50 border-green-200'}`}>
                          <div className="flex items-center gap-2 mb-3">
                            {eligibility.loading ? (
                              <Loader2 size={15} className="text-navy-500 animate-spin" />
                            ) : isEligibilityBlocking ? (
                              <XCircle size={15} className="text-red-600" />
                            ) : (
                              <CheckCircle2 size={15} className="text-green-600" />
                            )}
                            <span className={`text-xs font-700 uppercase tracking-wide ${eligibility.loading ? 'text-navy-600' : isEligibilityBlocking ? 'text-red-700' : 'text-green-700'}`}>
                              {eligibility.loading ? 'Vérification de l\'éligibilité...' : isEligibilityBlocking ? 'Athlète non éligible — inscription bloquée' : 'Vérification d\'éligibilité'}
                            </span>
                          </div>

                          {!eligibility.loading && eligibility.checked && (
                            <div className="space-y-2">
                              {/* License check */}
                              <div className={`flex items-start gap-3 p-2.5 rounded-lg ${eligibility.licenseValid === false ? 'bg-red-100' : eligibility.licenseValid === true ? 'bg-green-100' : 'bg-yellow-50'}`}>
                                {eligibility.licenseValid === true ? (
                                  <CheckCircle2 size={14} className="text-green-600 mt-0.5 shrink-0" />
                                ) : eligibility.licenseValid === false ? (
                                  <XCircle size={14} className="text-red-600 mt-0.5 shrink-0" />
                                ) : (
                                  <AlertCircle size={14} className="text-yellow-600 mt-0.5 shrink-0" />
                                )}
                                <div className="flex-1 min-w-0">
                                  <p className={`text-xs font-700 ${eligibility.licenseValid === false ? 'text-red-700' : eligibility.licenseValid === true ? 'text-green-700' : 'text-yellow-700'}`}>
                                    Licence fédérale
                                  </p>
                                  <p className="text-xs text-navy-500 mt-0.5">
                                    {eligibility.licenseValid === true
                                      ? `Valide${eligibility.licenseExpiry ? ` — expire le ${new Date(eligibility.licenseExpiry).toLocaleDateString('fr-FR')}` : ''}`
                                      : eligibility.licenseValid === false
                                      ? `Licence ${selectedAthlete.license_status === 'expired' ? 'expirée' : selectedAthlete.license_status === 'suspended' ? 'suspendue' : 'invalide'}${eligibility.licenseExpiry ? ` (expirée le ${new Date(eligibility.licenseExpiry).toLocaleDateString('fr-FR')})` : ''}`
                                      : 'Statut de licence non disponible'}
                                  </p>
                                </div>
                              </div>

                              {/* Medical cert check */}
                              <div className={`flex items-start gap-3 p-2.5 rounded-lg ${eligibility.medicalCertValid === false ? 'bg-red-100' : eligibility.medicalCertValid === true ? 'bg-green-100' : 'bg-yellow-50'}`}>
                                {eligibility.medicalCertValid === true ? (
                                  <CheckCircle2 size={14} className="text-green-600 mt-0.5 shrink-0" />
                                ) : eligibility.medicalCertValid === false ? (
                                  <XCircle size={14} className="text-red-600 mt-0.5 shrink-0" />
                                ) : (
                                  <AlertCircle size={14} className="text-yellow-600 mt-0.5 shrink-0" />
                                )}
                                <div className="flex-1 min-w-0">
                                  <p className={`text-xs font-700 ${eligibility.medicalCertValid === false ? 'text-red-700' : eligibility.medicalCertValid === true ? 'text-green-700' : 'text-yellow-700'}`}>
                                    Certificat médical
                                  </p>
                                  <p className="text-xs text-navy-500 mt-0.5">
                                    {eligibility.medicalCertValid === true
                                      ? `Valide${eligibility.medicalCertExpiry ? ` — expire le ${new Date(eligibility.medicalCertExpiry).toLocaleDateString('fr-FR')}` : ''}`
                                      : eligibility.medicalCertValid === false
                                      ? `Expiré le ${eligibility.medicalCertExpiry ? new Date(eligibility.medicalCertExpiry).toLocaleDateString('fr-FR') : 'date inconnue'}`
                                      : 'Aucun certificat médical trouvé dans le dossier'}
                                  </p>
                                </div>
                              </div>

                              {/* Weight category check */}
                              <div className={`flex items-start gap-3 p-2.5 rounded-lg ${eligibility.weightCategoryMatch === false ? 'bg-orange-50' : eligibility.weightCategoryMatch === true ? 'bg-green-100' : 'bg-yellow-50'}`}>
                                {eligibility.weightCategoryMatch === true ? (
                                  <CheckCircle2 size={14} className="text-green-600 mt-0.5 shrink-0" />
                                ) : eligibility.weightCategoryMatch === false ? (
                                  <AlertCircle size={14} className="text-orange-600 mt-0.5 shrink-0" />
                                ) : (
                                  <Scale size={14} className="text-yellow-600 mt-0.5 shrink-0" />
                                )}
                                <div className="flex-1 min-w-0">
                                  <p className={`text-xs font-700 ${eligibility.weightCategoryMatch === false ? 'text-orange-700' : eligibility.weightCategoryMatch === true ? 'text-green-700' : 'text-yellow-700'}`}>
                                    Catégorie de poids
                                  </p>
                                  <p className="text-xs text-navy-500 mt-0.5">
                                    {eligibility.weightCategoryMatch === true
                                      ? `Correspond au profil athlète (${eligibility.athleteWeight})`
                                      : eligibility.weightCategoryMatch === false
                                      ? `Divergence : profil athlète = ${eligibility.athleteWeight}, catégorie sélectionnée = ${form.weight_category}`
                                      : eligibility.athleteWeight
                                      ? `Poids profil : ${eligibility.athleteWeight} — sélectionnez une catégorie pour valider`
                                      : 'Poids non renseigné dans le profil athlète'}
                                  </p>
                                </div>
                              </div>

                              {isEligibilityBlocking && (
                                <p className="text-xs text-red-600 font-600 mt-1 flex items-center gap-1.5">
                                  <XCircle size={12} />
                                  L'inscription ne peut pas être soumise tant que les problèmes bloquants ne sont pas résolus.
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-600 text-navy-500 mb-1.5">Nom complet *</label>
                        <input type="text" value={form.athlete_name} onChange={(e) => setForm({ ...form, athlete_name: e.target.value })}
                          placeholder="Prénom Nom" className={inputClass} />
                      </div>
                      <div>
                        <label className="block text-xs font-600 text-navy-500 mb-1.5">N° Licence</label>
                        <input type="text" value={form.athlete_license} onChange={(e) => setForm({ ...form, athlete_license: e.target.value })}
                          placeholder="Numéro de licence" className={inputClass} />
                      </div>
                      <div>
                        <label className="block text-xs font-600 text-navy-500 mb-1.5">Date de naissance</label>
                        <input type="date" value={form.athlete_dob} onChange={(e) => setForm({ ...form, athlete_dob: e.target.value })}
                          className={inputClass} />
                      </div>
                      <div>
                        <label className="block text-xs font-600 text-navy-500 mb-1.5">Genre</label>
                        <select value={form.athlete_gender} onChange={(e) => setForm({ ...form, athlete_gender: e.target.value })}
                          className={inputClass}>
                          <option value="H">Homme</option>
                          <option value="F">Femme</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-600 text-navy-500 mb-1.5">Catégorie de poids</label>
                        <select value={form.weight_category} onChange={(e) => setForm({ ...form, weight_category: e.target.value })}
                          className={inputClass}>
                          <option value="">Sélectionner...</option>
                          {WEIGHT_CATEGORIES.map(w => <option key={w} value={w}>{w}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-600 text-navy-500 mb-1.5">Catégorie d'âge</label>
                        <select value={form.age_category} onChange={(e) => setForm({ ...form, age_category: e.target.value })}
                          className={inputClass}>
                          <option value="">Sélectionner...</option>
                          {AGE_CATEGORIES.map(a => <option key={a} value={a}>{a}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-600 text-navy-500 mb-1.5">Grade / Ceinture</label>
                        <select value={form.belt_grade} onChange={(e) => setForm({ ...form, belt_grade: e.target.value })}
                          className={inputClass}>
                          <option value="">Sélectionner...</option>
                          {BELT_GRADES.map(b => <option key={b} value={b}>{b}</option>)}
                        </select>
                      </div>

                      {/* ── Photo d'identité — File Upload ── */}
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-600 text-navy-500 mb-1.5">Photo d'identité</label>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={handlePhotoChange}
                          className="hidden"
                        />
                        <div className="flex items-start gap-4">
                          {/* Preview */}
                          <div
                            onClick={() => fileInputRef.current?.click()}
                            className={`relative w-24 h-28 rounded-xl border-2 border-dashed flex flex-col items-center justify-center cursor-pointer transition-all overflow-hidden shrink-0 ${photoPreview ? 'border-primary-300 bg-primary-50' : 'border-navy-200 bg-navy-50 hover:border-primary-300 hover:bg-primary-50'}`}
                          >
                            {photoPreview ? (
                              <>
                                <img src={photoPreview} alt="Aperçu photo d'identité de l'athlète" className="w-full h-full object-cover" />
                                <div className="absolute inset-0 bg-black/30 opacity-0 hover:opacity-100 flex items-center justify-center transition-opacity">
                                  <Upload size={16} className="text-white" />
                                </div>
                              </>
                            ) : (
                              <>
                                <ImageIcon size={22} className="text-navy-300 mb-1" />
                                <span className="text-xs text-navy-400 text-center leading-tight px-1">Cliquer pour ajouter</span>
                              </>
                            )}
                          </div>
                          {/* Info + actions */}
                          <div className="flex-1 space-y-2">
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              className="flex items-center gap-2 px-4 py-2 rounded-xl border border-navy-200 text-sm text-navy-700 hover:bg-navy-50 transition-all font-600"
                            >
                              <Upload size={14} />
                              {photoFile ? 'Changer la photo' : 'Choisir une photo'}
                            </button>
                            {photoFile && (
                              <div className="flex items-center gap-2">
                                <span className="text-xs text-navy-500 truncate max-w-[180px]">{photoFile.name}</span>
                                <button
                                  type="button"
                                  onClick={() => { setPhotoFile(null); setPhotoPreview(null); if (fileInputRef.current) fileInputRef.current.value = ''; }}
                                  className="p-1 rounded hover:bg-red-50 text-red-400 transition-colors"
                                >
                                  <X size={12} />
                                </button>
                              </div>
                            )}
                            <p className="text-xs text-navy-400">JPG, PNG ou WebP — max 5 Mo<br />Format portrait recommandé</p>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Team registration */}
                {regType === 'team' && (
                  <div>
                    <label className="block text-xs font-700 text-navy-600 mb-2 uppercase tracking-wide">Informations de l'Équipe</label>
                    <div className="space-y-3">
                      <div>
                        <label className="block text-xs font-600 text-navy-500 mb-1.5">Nom de l'équipe *</label>
                        <input type="text" value={form.team_name} onChange={(e) => setForm({ ...form, team_name: e.target.value })}
                          placeholder="Nom de l'équipe" className={inputClass} />
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <label className="text-xs font-600 text-navy-500">Membres de l'équipe</label>
                          <button onClick={() => setTeamMembers([...teamMembers, { name: '', license: '', weight: '' }])}
                            className="text-xs text-primary-600 hover:underline font-600">+ Ajouter un membre</button>
                        </div>
                        <div className="space-y-2">
                          {teamMembers.map((m, i) => (
                            <div key={i} className="grid grid-cols-3 gap-2 items-center">
                              <input type="text" value={m.name} onChange={(e) => { const t = [...teamMembers]; t[i].name = e.target.value; setTeamMembers(t); }}
                                placeholder={`Athlète ${i + 1} — Nom`} className={inputClass} />
                              <input type="text" value={m.license} onChange={(e) => { const t = [...teamMembers]; t[i].license = e.target.value; setTeamMembers(t); }}
                                placeholder="N° Licence" className={inputClass} />
                              <div className="flex items-center gap-1">
                                <input type="text" value={m.weight} onChange={(e) => { const t = [...teamMembers]; t[i].weight = e.target.value; setTeamMembers(t); }}
                                  placeholder="Poids" className={inputClass} />
                                {teamMembers.length > 1 && (
                                  <button onClick={() => setTeamMembers(teamMembers.filter((_, idx) => idx !== i))}
                                    className="p-1.5 rounded-lg hover:bg-red-50 text-red-400 transition-colors shrink-0">
                                    <X size={14} />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Notes */}
                <div>
                  <label className="block text-xs font-600 text-navy-500 mb-1.5">Notes / Remarques</label>
                  <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    placeholder="Informations complémentaires..." className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 resize-none bg-white" />
                </div>

                {/* Submit */}
                <div className="flex justify-end gap-3 pt-2 border-t border-navy-100">
                  <button onClick={() => setActiveView('competitions')} className="px-5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50 transition-all">
                    Annuler
                  </button>
                  <button onClick={handleSubmitRegistration} disabled={saving || uploadingPhoto || isEligibilityBlocking}
                    className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-primary-600 text-white text-sm font-700 hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all">
                    {(saving || uploadingPhoto) ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                    {uploadingPhoto ? 'Upload photo...' : saving ? 'Envoi en cours...' : 'Soumettre l\'inscription'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── Registrations List ── */}
        {(activeView === 'registrations' || (activeView === 'manage' && canManageKyorugi)) && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                <input type="text" placeholder="Rechercher par athlète, club, équipe..." value={search} onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white" />
              </div>
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as any)}
                className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white">
                <option value="all">Tous les statuts</option>
                <option value="pending">En attente</option>
                <option value="approved">Approuvées</option>
                <option value="rejected">Rejetées</option>
                <option value="waitlisted">Liste d'attente</option>
              </select>
              <select value={selectedComp?.id || ''} onChange={(e) => setSelectedComp(competitions.find(c => c.id === e.target.value) || null)}
                className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white">
                <option value="">Toutes les compétitions</option>
                {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>

            <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
              <div className="px-5 py-4 border-b border-navy-100 flex items-center justify-between">
                <h2 className="font-700 text-navy-800">Inscriptions Kyorugi (Combat)</h2>
                <span className="text-xs text-navy-400">{filteredRegs.length} inscription(s)</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px]">
                  <thead className="bg-navy-50">
                    <tr>
                      {['Photo', 'Athlète / Équipe', 'Club', 'Type', 'Catégorie', 'Coachs', 'Statut', 'Date', ...(activeView === 'manage' ? ['Actions'] : [])].map(h => (
                        <th key={h} className="px-4 py-3 text-left text-xs font-700 text-navy-500 uppercase tracking-wide">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-50">
                    {filteredRegs.map((reg) => (
                      <tr key={reg.id} className="hover:bg-navy-50/50 transition-colors">
                        <td className="px-4 py-3">
                          {reg.id_photo_url ? (
                            <img src={reg.id_photo_url} alt={`Photo d'identité de ${reg.athlete_name || reg.team_name}`} className="w-9 h-11 rounded-lg object-cover border border-navy-100" />
                          ) : (
                            <div className="w-9 h-11 rounded-lg bg-navy-50 border border-navy-100 flex items-center justify-center">
                              <ImageIcon size={14} className="text-navy-300" />
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <p className="text-sm font-600 text-navy-800">{reg.registrant_type === 'team' ? reg.team_name : reg.athlete_name}</p>
                          {reg.athlete_license && <p className="text-xs text-navy-400">{reg.athlete_license}</p>}
                        </td>
                        <td className="px-4 py-3 text-sm text-navy-600">{reg.club_name}</td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${reg.registrant_type === 'individual' ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'}`}>
                            {reg.registrant_type === 'individual' ? 'Individuel' : 'Équipe'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-navy-600">
                          {reg.weight_category && <span className="block">{reg.weight_category}</span>}
                          {reg.age_category && <span className="block text-navy-400">{reg.age_category}</span>}
                        </td>
                        <td className="px-4 py-3 text-xs text-navy-600">
                          {reg.coach1_name && <span className="block">{reg.coach1_name}</span>}
                          {reg.coach2_name && <span className="block text-navy-400">{reg.coach2_name}</span>}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${statusConfig[reg.registration_status]?.color || 'bg-gray-100 text-gray-600'}`}>
                            {statusConfig[reg.registration_status]?.label || reg.registration_status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-navy-400">
                          {new Date(reg.created_at).toLocaleDateString('fr-FR')}
                        </td>
                        {activeView === 'manage' && (
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1">
                              {(['approved', 'rejected', 'waitlisted'] as RegStatus[]).map(s => (
                                <button key={s} onClick={() => updateRegStatus(reg.id, s)}
                                  className={`px-2 py-1 rounded text-xs font-600 transition-colors ${reg.registration_status === s ? 'bg-primary-100 text-primary-700' : 'bg-navy-50 text-navy-500 hover:bg-navy-100'}`}>
                                  {s === 'approved' ? '✓' : s === 'rejected' ? '✗' : '⏳'}
                                </button>
                              ))}
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                    {filteredRegs.length === 0 && (
                      <tr><td colSpan={activeView === 'manage' ? 9 : 8} className="px-4 py-8 text-center text-sm text-navy-400">Aucune inscription trouvée</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Event Create/Edit Modal */}
      {showEventModal && (
        <EventCreateEditModal
          event={editingEvent}
          lockedType="Kyorugi"
          onClose={() => { setShowEventModal(false); setEditingEvent(null); }}
          onSaved={fetchData}
          addToast={addToast}
        />
      )}
    </div>
  );
}
