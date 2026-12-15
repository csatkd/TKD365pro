'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import {
  Trophy, Calendar, MapPin, ChevronRight, ChevronLeft, CheckCircle2,
  FileText, Scale, Loader2, Upload, X, Swords, Star, Layers,
  Check, AlertTriangle, User, Shield, CreditCard, Eye, RefreshCw,
  Clock, Info
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Competition {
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
  require_medical_cert: boolean;
  require_licence: boolean;
  organizer: string;
  is_public: boolean;
}

interface CompetitionCategory {
  id: string;
  competition_id: string;
  name: string;
  comp_type: string;
  gender: string;
  age_group: string;
  weight_min: number | null;
  weight_max: number | null;
  weight_label: string;
  max_participants: number;
  is_active: boolean;
}

interface AthleteProfile {
  id: string;
  full_name: string;
  license_no: string;
  belt: string;
  gender: string;
}

interface UploadedDocs {
  licenceFile: File | null;
  licencePreview: string | null;
  medicalFile: File | null;
  medicalPreview: string | null;
  paymentFile: File | null;
  paymentPreview: string | null;
}

type Step = 'competition' | 'discipline' | 'category' | 'documents' | 'confirm' | 'done';

const DISCIPLINES = [
  {
    key: 'Kyorugi',
    label: 'Kyorugi',
    subtitle: 'Combat — Affrontement direct entre deux athlètes',
    icon: <Swords className="w-6 h-6" />,
    color: 'text-orange-600',
    bg: 'bg-orange-50',
    border: 'border-orange-200',
    activeBg: 'bg-orange-600',
  },
  {
    key: 'Poomsae',
    label: 'Poomsae',
    subtitle: 'Formes — Enchaînements techniques codifiés',
    icon: <Star className="w-6 h-6" />,
    color: 'text-blue-600',
    bg: 'bg-blue-50',
    border: 'border-blue-200',
    activeBg: 'bg-blue-600',
  },
  {
    key: 'Casse',
    label: 'Cassage',
    subtitle: 'Bris de planches — Puissance et précision technique',
    icon: <Layers className="w-6 h-6" />,
    color: 'text-purple-600',
    bg: 'bg-purple-50',
    border: 'border-purple-200',
    activeBg: 'bg-purple-600',
  },
];

const STEP_CONFIG: { key: Step; label: string; icon: React.ReactNode }[] = [
  { key: 'competition', label: 'Compétition', icon: <Trophy className="w-4 h-4" /> },
  { key: 'discipline', label: 'Discipline', icon: <Swords className="w-4 h-4" /> },
  { key: 'category', label: 'Catégorie', icon: <Scale className="w-4 h-4" /> },
  { key: 'documents', label: 'Documents', icon: <FileText className="w-4 h-4" /> },
  { key: 'confirm', label: 'Confirmation', icon: <Check className="w-4 h-4" /> },
];

const STEP_ORDER: Step[] = ['competition', 'discipline', 'category', 'documents', 'confirm', 'done'];

function formatDate(d: string) {
  if (!d) return '—';
  return new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d));
}

// ─── File Upload Card ─────────────────────────────────────────────────────────

interface FileCardProps {
  label: string;
  description: string;
  required: boolean;
  file: File | null;
  preview: string | null;
  icon: React.ReactNode;
  accentColor: string;
  onChange: (f: File | null) => void;
}

function FileCard({ label, description, required, file, preview, icon, accentColor, onChange }: FileCardProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > 10 * 1024 * 1024) return;
    onChange(f);
  };

  return (
    <div className={`rounded-xl border-2 ${file ? 'border-green-300 bg-green-50' : 'border-slate-200 bg-white'} p-4 transition-all`}>
      <div className="flex items-start gap-3 mb-3">
        <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${accentColor} flex-shrink-0`}>
          {icon}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-800 text-sm">{label}</span>
            {required && <span className="text-xs text-red-500 font-medium">Obligatoire</span>}
            {!required && <span className="text-xs text-slate-400">Optionnel</span>}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">{description}</p>
        </div>
        {file && (
          <button
            onClick={() => { onChange(null); if (inputRef.current) inputRef.current.value = ''; }}
            className="w-7 h-7 rounded-full bg-red-100 hover:bg-red-200 flex items-center justify-center flex-shrink-0 transition-colors"
          >
            <X className="w-3.5 h-3.5 text-red-600" />
          </button>
        )}
      </div>

      {file ? (
        <div className="flex items-center gap-2 bg-white rounded-lg border border-green-200 px-3 py-2">
          {preview ? (
            <img src={preview} alt="aperçu" className="w-10 h-10 object-cover rounded" />
          ) : (
            <div className="w-10 h-10 bg-slate-100 rounded flex items-center justify-center">
              <FileText className="w-5 h-5 text-slate-400" />
            </div>
          )}
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-slate-700 truncate">{file.name}</p>
            <p className="text-xs text-slate-400">{(file.size / 1024).toFixed(0)} Ko</p>
          </div>
          <CheckCircle2 className="w-4 h-4 text-green-500 flex-shrink-0" />
        </div>
      ) : (
        <button
          onClick={() => inputRef.current?.click()}
          className="w-full border-2 border-dashed border-slate-300 hover:border-slate-400 rounded-lg py-3 flex flex-col items-center gap-1 transition-colors group"
        >
          <Upload className="w-5 h-5 text-slate-400 group-hover:text-slate-600" />
          <span className="text-xs text-slate-500 group-hover:text-slate-700">Cliquer pour sélectionner</span>
          <span className="text-xs text-slate-400">PDF, JPG, PNG — max 10 Mo</span>
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,.jpg,.jpeg,.png,.webp"
        className="hidden"
        onChange={handleChange}
      />
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function AthleteCompetitionRegistrationForm() {
  const { user } = useAuth();
  const { showToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [step, setStep] = useState<Step>('competition');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [categories, setCategories] = useState<CompetitionCategory[]>([]);
  const [athleteProfile, setAthleteProfile] = useState<AthleteProfile | null>(null);

  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);
  const [selectedDiscipline, setSelectedDiscipline] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<CompetitionCategory | null>(null);

  const [docs, setDocs] = useState<UploadedDocs>({
    licenceFile: null, licencePreview: null,
    medicalFile: null, medicalPreview: null,
    paymentFile: null, paymentPreview: null,
  });

  const [submittedId, setSubmittedId] = useState<string | null>(null);

  // ─── Load data ─────────────────────────────────────────────────────────────

  const loadAthleteProfile = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase
      .from('athletes')
      .select('id, full_name:name, license_no, belt, gender')
      .eq('user_id', user.id)
      .maybeSingle();
    if (data) setAthleteProfile(data);
  }, [user, supabase]);

  const loadCompetitions = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('competitions')
      .select('id, name, comp_type, staging_status, date_start, date_end, registration_deadline, venue, city, level, require_medical_cert, require_licence, organizer, is_public')
      .in('staging_status', ['open', 'staged'])
      .eq('is_public', true)
      .order('date_start', { ascending: true });
    if (error) showToast('Erreur lors du chargement des compétitions', 'error');
    else setCompetitions(data || []);
    setLoading(false);
  }, [supabase, showToast]);

  const loadCategories = useCallback(async (compId: string, discipline: string) => {
    const { data } = await supabase
      .from('competition_categories')
      .select('id, competition_id, name, comp_type, gender, age_group, weight_min, weight_max, weight_label, max_participants, is_active')
      .eq('competition_id', compId)
      .eq('is_active', true)
      .ilike('comp_type', `%${discipline}%`)
      .order('weight_min', { ascending: true });
    setCategories(data || []);
  }, [supabase]);

  useEffect(() => {
    loadAthleteProfile();
    loadCompetitions();
  }, [loadAthleteProfile, loadCompetitions]);

  // ─── File helpers ──────────────────────────────────────────────────────────

  const makePreview = (file: File | null): string | null => {
    if (!file) return null;
    if (file.type.startsWith('image/')) return URL.createObjectURL(file);
    return null;
  };

  const setDocFile = (key: keyof UploadedDocs, file: File | null) => {
    const previewKey = key.replace('File', 'Preview') as keyof UploadedDocs;
    setDocs(prev => ({ ...prev, [key]: file, [previewKey]: makePreview(file) }));
  };

  // ─── Upload helper ─────────────────────────────────────────────────────────

  const uploadFile = async (file: File, folder: string): Promise<string | null> => {
    const ext = file.name.split('.').pop();
    const path = `${folder}/${user!.id}/${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from('athlete-certificates').upload(path, file, { upsert: true });
    if (error) return null;
    const { data } = supabase.storage.from('athlete-certificates').getPublicUrl(path);
    return data?.publicUrl || null;
  };

  // ─── Navigation ────────────────────────────────────────────────────────────

  const goNext = async () => {
    const idx = STEP_ORDER.indexOf(step);
    if (idx < STEP_ORDER.length - 1) setStep(STEP_ORDER[idx + 1]);
  };

  const goBack = () => {
    const idx = STEP_ORDER.indexOf(step);
    if (idx > 0) setStep(STEP_ORDER[idx - 1]);
  };

  const handleSelectComp = (comp: Competition) => {
    setSelectedComp(comp);
    setSelectedDiscipline('');
    setSelectedCategory(null);
    setStep('discipline');
  };

  const handleSelectDiscipline = async (disc: string) => {
    setSelectedDiscipline(disc);
    if (selectedComp) await loadCategories(selectedComp.id, disc);
    setSelectedCategory(null);
    setStep('category');
  };

  const handleSelectCategory = (cat: CompetitionCategory) => {
    setSelectedCategory(cat);
    setStep('documents');
  };

  // ─── Submit ────────────────────────────────────────────────────────────────

  const handleSubmit = async () => {
    if (!selectedComp || !selectedDiscipline || !selectedCategory) return;
    if (!athleteProfile) {
      showToast('Profil athlète introuvable', 'error');
      return;
    }

    // Validate required docs
    if (selectedComp.require_licence && !docs.licenceFile) {
      showToast('La licence est obligatoire pour cette compétition', 'error');
      return;
    }
    if (selectedComp.require_medical_cert && !docs.medicalFile) {
      showToast('Le certificat médical est obligatoire pour cette compétition', 'error');
      return;
    }
    if (!docs.paymentFile) {
      showToast('La preuve de paiement est obligatoire', 'error');
      return;
    }

    setSubmitting(true);
    try {
      let licenceUrl: string | null = null;
      let medicalUrl: string | null = null;
      let paymentUrl: string | null = null;

      if (docs.licenceFile) {
        licenceUrl = await uploadFile(docs.licenceFile, 'licences');
        if (!licenceUrl) throw new Error('Échec upload licence');
      }
      if (docs.medicalFile) {
        medicalUrl = await uploadFile(docs.medicalFile, 'medical-certs');
        if (!medicalUrl) throw new Error('Échec upload certificat médical');
      }
      if (docs.paymentFile) {
        paymentUrl = await uploadFile(docs.paymentFile, 'payment-proofs');
        if (!paymentUrl) throw new Error('Échec upload preuve de paiement');
      }

      const { data, error } = await supabase
        .from('athlete_competition_entries')
        .insert({
          athlete_id: athleteProfile.id,
          competition_id: selectedComp.id,
          competition_name: selectedComp.name,
          competition_type: selectedDiscipline,
          competition_date: selectedComp.date_start,
          location: `${selectedComp.venue}, ${selectedComp.city}`,
          category_id: selectedCategory.id,
          category_name: selectedCategory.name,
          weight_category: selectedCategory.weight_label,
          discipline: selectedDiscipline,
          entry_status: 'pending',
          admin_approval_status: 'pending',
          payment_status: 'pending',
          submitted_by_user_id: user!.id,
          submitted_by_role: 'athlete',
          medical_cert_url: medicalUrl,
          medical_cert_status: medicalUrl ? 'pending' : null,
          licence_url: licenceUrl,
          licence_status: licenceUrl ? 'pending' : null,
          payment_proof_url: paymentUrl,
          payment_proof_status: paymentUrl ? 'pending' : null,
          submitted_at: new Date().toISOString(),
        })
        .select('id')
        .single();

      if (error) throw error;
      setSubmittedId(data.id);
      setStep('done');
      showToast('Inscription soumise avec succès !', 'success');
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la soumission', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // ─── Step progress ─────────────────────────────────────────────────────────

  const currentStepIdx = STEP_ORDER.indexOf(step);

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-3xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-red-600 flex items-center justify-center">
              <Trophy className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900" style={{ fontFamily: 'DM Sans, sans-serif' }}>
                Inscription à une Compétition
              </h1>
              <p className="text-sm text-slate-500">Sélectionnez une compétition, une discipline, une catégorie et uploadez vos documents</p>
            </div>
          </div>
        </div>

        {/* Step indicator */}
        {step !== 'done' && (
          <div className="flex items-center gap-1 mb-8 overflow-x-auto pb-1">
            {STEP_CONFIG.map((s, i) => {
              const isActive = s.key === step;
              const isDone = STEP_ORDER.indexOf(s.key) < currentStepIdx;
              return (
                <React.Fragment key={s.key}>
                  <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all ${
                    isActive ? 'bg-red-600 text-white' : isDone ?'bg-green-100 text-green-700': 'bg-slate-100 text-slate-400'
                  }`}>
                    {isDone ? <CheckCircle2 className="w-3.5 h-3.5" /> : s.icon}
                    {s.label}
                  </div>
                  {i < STEP_CONFIG.length - 1 && (
                    <ChevronRight className="w-3.5 h-3.5 text-slate-300 flex-shrink-0" />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        )}

        {/* ── STEP: Competition ── */}
        {step === 'competition' && (
          <div>
            <h2 className="text-lg font-semibold text-slate-800 mb-4">Choisir une compétition</h2>
            {loading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="w-8 h-8 text-red-500 animate-spin" />
              </div>
            ) : competitions.length === 0 ? (
              <div className="text-center py-16 text-slate-400">
                <Trophy className="w-12 h-12 mx-auto mb-3 opacity-30" />
                <p>Aucune compétition ouverte aux inscriptions</p>
              </div>
            ) : (
              <div className="space-y-3">
                {competitions.map(comp => (
                  <button
                    key={comp.id}
                    onClick={() => handleSelectComp(comp)}
                    className="w-full text-left bg-white rounded-xl border border-slate-200 hover:border-red-300 hover:shadow-md p-4 transition-all group"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="font-semibold text-slate-800 group-hover:text-red-700 transition-colors">{comp.name}</span>
                          <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{comp.level}</span>
                        </div>
                        <div className="flex flex-wrap gap-3 text-xs text-slate-500">
                          <span className="flex items-center gap-1"><Calendar className="w-3 h-3" />{formatDate(comp.date_start)}</span>
                          <span className="flex items-center gap-1"><MapPin className="w-3 h-3" />{comp.city}</span>
                          <span className="flex items-center gap-1"><Clock className="w-3 h-3" />Clôture : {formatDate(comp.registration_deadline)}</span>
                        </div>
                        <div className="flex gap-2 mt-2">
                          {comp.require_licence && (
                            <span className="text-xs px-2 py-0.5 rounded-full bg-blue-50 text-blue-600 border border-blue-100">Licence requise</span>
                          )}
                          {comp.require_medical_cert && (
                            <span className="text-xs px-2 py-0.5 rounded-full bg-amber-50 text-amber-600 border border-amber-100">Certificat médical requis</span>
                          )}
                        </div>
                      </div>
                      <ChevronRight className="w-5 h-5 text-slate-300 group-hover:text-red-500 flex-shrink-0 mt-1 transition-colors" />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── STEP: Discipline ── */}
        {step === 'discipline' && selectedComp && (
          <div>
            <div className="flex items-center gap-2 mb-1">
              <button onClick={goBack} className="text-slate-400 hover:text-slate-700 transition-colors">
                <ChevronLeft className="w-5 h-5" />
              </button>
              <h2 className="text-lg font-semibold text-slate-800">Choisir une discipline</h2>
            </div>
            <p className="text-sm text-slate-500 mb-5 ml-7">{selectedComp.name}</p>

            <div className="grid gap-3">
              {DISCIPLINES.map(disc => (
                <button
                  key={disc.key}
                  onClick={() => handleSelectDiscipline(disc.key)}
                  className={`w-full text-left rounded-xl border-2 p-4 transition-all hover:shadow-md ${disc.border} ${disc.bg} hover:scale-[1.01]`}
                >
                  <div className="flex items-center gap-4">
                    <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${disc.activeBg} text-white flex-shrink-0`}>
                      {disc.icon}
                    </div>
                    <div className="flex-1">
                      <p className={`font-bold text-base ${disc.color}`}>{disc.label}</p>
                      <p className="text-xs text-slate-500 mt-0.5">{disc.subtitle}</p>
                    </div>
                    <ChevronRight className={`w-5 h-5 ${disc.color} opacity-60`} />
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* ── STEP: Category ── */}
        {step === 'category' && selectedComp && selectedDiscipline && (
          <div>
            <div className="flex items-center gap-2 mb-1">
              <button onClick={goBack} className="text-slate-400 hover:text-slate-700 transition-colors">
                <ChevronLeft className="w-5 h-5" />
              </button>
              <h2 className="text-lg font-semibold text-slate-800">Choisir une catégorie</h2>
            </div>
            <p className="text-sm text-slate-500 mb-5 ml-7">{selectedComp.name} — {selectedDiscipline}</p>

            {categories.length === 0 ? (
              <div className="text-center py-12 bg-white rounded-xl border border-slate-200">
                <Scale className="w-10 h-10 mx-auto mb-3 text-slate-300" />
                <p className="text-slate-500 text-sm">Aucune catégorie disponible pour cette discipline</p>
                <button onClick={goBack} className="mt-3 text-sm text-red-600 hover:underline">Changer de discipline</button>
              </div>
            ) : (
              <div className="grid gap-2">
                {categories.map(cat => (
                  <button
                    key={cat.id}
                    onClick={() => handleSelectCategory(cat)}
                    className="w-full text-left bg-white rounded-xl border border-slate-200 hover:border-red-300 hover:shadow-sm p-4 transition-all group"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-semibold text-slate-800 group-hover:text-red-700 transition-colors">{cat.name}</p>
                        <div className="flex flex-wrap gap-2 mt-1">
                          {cat.weight_label && (
                            <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 flex items-center gap-1">
                              <Scale className="w-3 h-3" />{cat.weight_label}
                            </span>
                          )}
                          {cat.age_group && (
                            <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{cat.age_group}</span>
                          )}
                          {cat.gender && (
                            <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{cat.gender}</span>
                          )}
                        </div>
                      </div>
                      <ChevronRight className="w-5 h-5 text-slate-300 group-hover:text-red-500 transition-colors" />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── STEP: Documents ── */}
        {step === 'documents' && selectedComp && (
          <div>
            <div className="flex items-center gap-2 mb-1">
              <button onClick={goBack} className="text-slate-400 hover:text-slate-700 transition-colors">
                <ChevronLeft className="w-5 h-5" />
              </button>
              <h2 className="text-lg font-semibold text-slate-800">Documents requis</h2>
            </div>
            <p className="text-sm text-slate-500 mb-5 ml-7">Uploadez les documents nécessaires à votre inscription</p>

            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 mb-5 flex items-start gap-2">
              <Info className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
              <p className="text-xs text-amber-700">Les documents seront vérifiés par l'administration avant validation de votre inscription. Formats acceptés : PDF, JPG, PNG (max 10 Mo).</p>
            </div>

            <div className="space-y-3">
              <FileCard
                label="Licence sportive"
                description="Votre licence fédérale en cours de validité"
                required={selectedComp.require_licence}
                file={docs.licenceFile}
                preview={docs.licencePreview}
                icon={<Shield className="w-4 h-4 text-blue-600" />}
                accentColor="bg-blue-50"
                onChange={(f) => setDocFile('licenceFile', f)}
              />
              <FileCard
                label="Certificat médical"
                description="Certificat médical de non contre-indication à la pratique du Taekwondo"
                required={selectedComp.require_medical_cert}
                file={docs.medicalFile}
                preview={docs.medicalPreview}
                icon={<FileText className="w-4 h-4 text-green-600" />}
                accentColor="bg-green-50"
                onChange={(f) => setDocFile('medicalFile', f)}
              />
              <FileCard
                label="Preuve de paiement"
                description="Reçu ou capture d'écran du paiement des frais d'inscription"
                required
                file={docs.paymentFile}
                preview={docs.paymentPreview}
                icon={<CreditCard className="w-4 h-4 text-purple-600" />}
                accentColor="bg-purple-50"
                onChange={(f) => setDocFile('paymentFile', f)}
              />
            </div>

            <button
              onClick={goNext}
              disabled={
                (selectedComp.require_licence && !docs.licenceFile) ||
                (selectedComp.require_medical_cert && !docs.medicalFile) ||
                !docs.paymentFile
              }
              className="mt-6 w-full py-3 rounded-xl bg-red-600 hover:bg-red-700 disabled:bg-slate-200 disabled:text-slate-400 text-white font-semibold transition-colors flex items-center justify-center gap-2"
            >
              Continuer <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* ── STEP: Confirm ── */}
        {step === 'confirm' && selectedComp && selectedCategory && (
          <div>
            <div className="flex items-center gap-2 mb-1">
              <button onClick={goBack} className="text-slate-400 hover:text-slate-700 transition-colors">
                <ChevronLeft className="w-5 h-5" />
              </button>
              <h2 className="text-lg font-semibold text-slate-800">Récapitulatif de l'inscription</h2>
            </div>
            <p className="text-sm text-slate-500 mb-5 ml-7">Vérifiez les informations avant de soumettre</p>

            <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 mb-5">
              {/* Athlete */}
              {athleteProfile && (
                <div className="p-4 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center">
                    <User className="w-4 h-4 text-slate-500" />
                  </div>
                  <div>
                    <p className="text-xs text-slate-400 font-medium">Athlète</p>
                    <p className="text-sm font-semibold text-slate-800">{athleteProfile.full_name}</p>
                    <p className="text-xs text-slate-500">Licence : {athleteProfile.license_no || '—'}</p>
                  </div>
                </div>
              )}
              {/* Competition */}
              <div className="p-4 flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-red-50 flex items-center justify-center">
                  <Trophy className="w-4 h-4 text-red-600" />
                </div>
                <div>
                  <p className="text-xs text-slate-400 font-medium">Compétition</p>
                  <p className="text-sm font-semibold text-slate-800">{selectedComp.name}</p>
                  <p className="text-xs text-slate-500">{formatDate(selectedComp.date_start)} — {selectedComp.city}</p>
                </div>
              </div>
              {/* Discipline */}
              <div className="p-4 flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-orange-50 flex items-center justify-center">
                  <Swords className="w-4 h-4 text-orange-600" />
                </div>
                <div>
                  <p className="text-xs text-slate-400 font-medium">Discipline</p>
                  <p className="text-sm font-semibold text-slate-800">{selectedDiscipline}</p>
                </div>
              </div>
              {/* Category */}
              <div className="p-4 flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-blue-50 flex items-center justify-center">
                  <Scale className="w-4 h-4 text-blue-600" />
                </div>
                <div>
                  <p className="text-xs text-slate-400 font-medium">Catégorie</p>
                  <p className="text-sm font-semibold text-slate-800">{selectedCategory.name}</p>
                  {selectedCategory.weight_label && (
                    <p className="text-xs text-slate-500">{selectedCategory.weight_label}</p>
                  )}
                </div>
              </div>
              {/* Documents */}
              <div className="p-4">
                <p className="text-xs text-slate-400 font-medium mb-2">Documents uploadés</p>
                <div className="flex flex-wrap gap-2">
                  {docs.licenceFile && (
                    <span className="text-xs px-2 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-100 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> Licence
                    </span>
                  )}
                  {docs.medicalFile && (
                    <span className="text-xs px-2 py-1 rounded-full bg-green-50 text-green-700 border border-green-100 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> Certificat médical
                    </span>
                  )}
                  {docs.paymentFile && (
                    <span className="text-xs px-2 py-1 rounded-full bg-purple-50 text-purple-700 border border-purple-100 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> Preuve de paiement
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 mb-5 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-slate-500 flex-shrink-0 mt-0.5" />
              <p className="text-xs text-slate-600">Votre inscription sera soumise à validation par l'administration. Vous serez notifié(e) de la décision.</p>
            </div>

            <button
              onClick={handleSubmit}
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-red-600 hover:bg-red-700 disabled:bg-slate-200 disabled:text-slate-400 text-white font-semibold transition-colors flex items-center justify-center gap-2"
            >
              {submitting ? (
                <><Loader2 className="w-4 h-4 animate-spin" /> Envoi en cours…</>
              ) : (
                <><Check className="w-4 h-4" /> Soumettre l'inscription</>
              )}
            </button>
          </div>
        )}

        {/* ── STEP: Done ── */}
        {step === 'done' && (
          <div className="text-center py-12">
            <div className="w-20 h-20 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-5">
              <CheckCircle2 className="w-10 h-10 text-green-600" />
            </div>
            <h2 className="text-2xl font-bold text-slate-800 mb-2" style={{ fontFamily: 'DM Sans, sans-serif' }}>
              Inscription soumise !
            </h2>
            <p className="text-slate-500 mb-2">Votre dossier a été transmis à l'administration pour validation.</p>
            {submittedId && (
              <p className="text-xs text-slate-400 mb-6">Référence : <span className="font-mono">{submittedId.slice(0, 8).toUpperCase()}</span></p>
            )}

            <div className="bg-white rounded-xl border border-slate-200 p-4 text-left mb-6 max-w-sm mx-auto">
              <p className="text-sm font-semibold text-slate-700 mb-3">Prochaines étapes</p>
              <div className="space-y-2">
                {[
                  { icon: <Eye className="w-3.5 h-3.5" />, text: 'Vérification des documents par l\'admin' },
                  { icon: <Shield className="w-3.5 h-3.5" />, text: 'Validation de la licence et du certificat médical' },
                  { icon: <CheckCircle2 className="w-3.5 h-3.5" />, text: 'Confirmation de votre inscription' },
                ].map((item, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs text-slate-600">
                    <div className="w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center flex-shrink-0 text-slate-500">
                      {item.icon}
                    </div>
                    {item.text}
                  </div>
                ))}
              </div>
            </div>

            <div className="flex gap-3 justify-center">
              <button
                onClick={() => {
                  setStep('competition');
                  setSelectedComp(null);
                  setSelectedDiscipline('');
                  setSelectedCategory(null);
                  setDocs({ licenceFile: null, licencePreview: null, medicalFile: null, medicalPreview: null, paymentFile: null, paymentPreview: null });
                  setSubmittedId(null);
                }}
                className="px-5 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-sm font-medium transition-colors flex items-center gap-2"
              >
                <RefreshCw className="w-4 h-4" /> Nouvelle inscription
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
