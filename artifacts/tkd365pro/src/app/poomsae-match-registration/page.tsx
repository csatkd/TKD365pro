'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import {
  Wind, Save, Loader2, CheckCircle2, AlertCircle, Plus, Trash2,
  User, Award, CreditCard, ChevronDown, RefreshCw, X, Users, UserCheck,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';

// ─── Types ────────────────────────────────────────────────────────────────────

type PaymentStatus = 'en_attente' | 'payé' | 'exonéré' | 'remboursé';
type RegStatus = 'pending' | 'approved' | 'rejected' | 'waitlisted';
type RegistrantType = 'individual' | 'pair' | 'team';

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
  comp_type: string;
}

interface RegistrationEntry {
  id: string; // local key
  registrant_type: RegistrantType;
  athlete_name: string;
  athlete_license: string;
  athlete_dob: string;
  athlete_gender: 'H' | 'F' | 'Mixte';
  belt_grade: string;
  age_category: string;
  poomsae_pattern: string;
  coach1_name: string;
  coach1_license: string;
  coach2_name: string;
  coach2_license: string;
  pair_partner_name: string;
  pair_partner_license: string;
  team_name: string;
  payment_status: PaymentStatus;
  notes: string;
}

interface SubmittedReg {
  id: string;
  registrant_type: RegistrantType;
  athlete_name: string;
  age_category: string;
  belt_grade: string;
  poomsae_pattern: string;
  coach1_name: string;
  payment_status: PaymentStatus;
  registration_status: RegStatus;
  created_at: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const AGE_CATEGORIES = [
  'Poussin (8-9 ans)', 'Benjamin (10-11 ans)', 'Minime (12-13 ans)',
  'Cadet (14-15 ans)', 'Junior (16-17 ans)', 'Senior (18-35 ans)', 'Vétéran (36+ ans)',
];

const BELT_GRADES = [
  'Blanche', 'Blanche-Jaune', 'Jaune', 'Jaune-Orange', 'Orange',
  'Orange-Verte', 'Verte', 'Verte-Bleue', 'Bleue', 'Bleue-Rouge',
  'Rouge', 'Rouge-Noire', '1er Dan', '2e Dan', '3e Dan', '4e Dan', '5e Dan', '6e Dan+',
];

const POOMSAE_PATTERNS = [
  'Taegeuk 1 (Il Jang)', 'Taegeuk 2 (Yi Jang)', 'Taegeuk 3 (Sam Jang)',
  'Taegeuk 4 (Sa Jang)', 'Taegeuk 5 (O Jang)', 'Taegeuk 6 (Yuk Jang)',
  'Taegeuk 7 (Chil Jang)', 'Taegeuk 8 (Pal Jang)',
  'Koryo', 'Keumgang', 'Taebaek', 'Pyongwon', 'Sipjin',
  'Jitae', 'Cheonkwon', 'Hansu', 'Ilyeo',
  'Libre (Freestyle)',
];

const PAYMENT_STATUS_CONFIG: Record<PaymentStatus, { label: string; color: string; bg: string; border: string }> = {
  en_attente: { label: 'En attente',  color: 'text-amber-700',  bg: 'bg-amber-50',  border: 'border-amber-200' },
  payé:       { label: 'Payé',        color: 'text-green-700',  bg: 'bg-green-50',  border: 'border-green-200' },
  exonéré:    { label: 'Exonéré',     color: 'text-blue-700',   bg: 'bg-blue-50',   border: 'border-blue-200' },
  remboursé:  { label: 'Remboursé',   color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200' },
};

const REG_STATUS_CONFIG: Record<RegStatus, { label: string; color: string; bg: string }> = {
  pending:    { label: 'En attente',  color: 'text-amber-700',  bg: 'bg-amber-50' },
  approved:   { label: 'Approuvé',    color: 'text-green-700',  bg: 'bg-green-50' },
  rejected:   { label: 'Rejeté',      color: 'text-red-700',    bg: 'bg-red-50' },
  waitlisted: { label: 'Liste att.',  color: 'text-purple-700', bg: 'bg-purple-50' },
};

const REGISTRANT_TYPE_CONFIG: Record<RegistrantType, { label: string; icon: React.ReactNode; color: string }> = {
  individual: { label: 'Individuel',  icon: <User size={13} />,      color: 'text-primary-700' },
  pair:       { label: 'Paire',       icon: <UserCheck size={13} />, color: 'text-blue-700' },
  team:       { label: 'Équipe',      icon: <Users size={13} />,     color: 'text-green-700' },
};

function emptyEntry(): RegistrationEntry {
  return {
    id: Math.random().toString(36).slice(2),
    registrant_type: 'individual',
    athlete_name: '',
    athlete_license: '',
    athlete_dob: '',
    athlete_gender: 'H',
    belt_grade: '',
    age_category: '',
    poomsae_pattern: '',
    coach1_name: '',
    coach1_license: '',
    coach2_name: '',
    coach2_license: '',
    pair_partner_name: '',
    pair_partner_license: '',
    team_name: '',
    payment_status: 'en_attente',
    notes: '',
  };
}

// ─── Reusable field components ────────────────────────────────────────────────

function SelectField({
  label, value, onChange, options, placeholder, required,
}: {
  label: string; value: string; onChange: (v: string) => void;
  options: string[]; placeholder?: string; required?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs font-semibold text-navy-600 uppercase tracking-wide">
        {label}{required && <span className="text-red-500 ml-0.5">*</span>}
      </label>
      <div className="relative">
        <select
          value={value}
          onChange={e => onChange(e.target.value)}
          required={required}
          className="w-full appearance-none border border-navy-200 rounded-xl px-3 py-2.5 text-sm text-navy-800 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 pr-8"
        >
          <option value="">{placeholder || 'Sélectionner…'}</option>
          {options.map(o => <option key={o} value={o}>{o}</option>)}
        </select>
        <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
      </div>
    </div>
  );
}

function InputField({
  label, value, onChange, type = 'text', placeholder, required,
}: {
  label: string; value: string; onChange: (v: string) => void;
  type?: string; placeholder?: string; required?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs font-semibold text-navy-600 uppercase tracking-wide">
        {label}{required && <span className="text-red-500 ml-0.5">*</span>}
      </label>
      <input
        type={type}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        required={required}
        className="border border-navy-200 rounded-xl px-3 py-2.5 text-sm text-navy-800 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 placeholder:text-navy-300"
      />
    </div>
  );
}

// ─── Entry Card ───────────────────────────────────────────────────────────────

function EntryCard({
  entry, index, onChange, onRemove, canRemove,
}: {
  entry: RegistrationEntry;
  index: number;
  onChange: (id: string, field: keyof RegistrationEntry, value: string) => void;
  onRemove: (id: string) => void;
  canRemove: boolean;
}) {
  const ps = PAYMENT_STATUS_CONFIG[entry.payment_status];
  const rt = REGISTRANT_TYPE_CONFIG[entry.registrant_type];

  return (
    <div className="bg-white border border-navy-100 rounded-2xl shadow-sm overflow-hidden">
      {/* Card header */}
      <div className="flex items-center justify-between px-5 py-3 bg-gradient-to-r from-emerald-50 to-teal-50 border-b border-navy-100">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="w-7 h-7 rounded-full bg-emerald-500 text-white flex items-center justify-center text-xs font-bold">
            {index + 1}
          </div>
          <span className="text-sm font-semibold text-navy-700">
            {entry.athlete_name || `Athlète ${index + 1}`}
          </span>
          <span className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium bg-white border border-navy-200 ${rt.color}`}>
            {rt.icon}{rt.label}
          </span>
          {entry.belt_grade && (
            <span className="text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full font-medium">
              {entry.belt_grade}
            </span>
          )}
          {entry.poomsae_pattern && (
            <span className="text-xs bg-teal-100 text-teal-700 px-2 py-0.5 rounded-full font-medium">
              {entry.poomsae_pattern}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${ps.color} ${ps.bg} ${ps.border}`}>
            {ps.label}
          </span>
          {canRemove && (
            <button
              type="button"
              onClick={() => onRemove(entry.id)}
              className="w-7 h-7 rounded-lg bg-red-50 hover:bg-red-100 text-red-500 flex items-center justify-center transition-colors"
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>
      </div>

      <div className="p-5 space-y-5">
        {/* Registrant type selector */}
        <div>
          <label className="text-xs font-semibold text-navy-600 uppercase tracking-wide block mb-2">
            Type d'inscription
          </label>
          <div className="flex gap-2">
            {(Object.entries(REGISTRANT_TYPE_CONFIG) as [RegistrantType, typeof REGISTRANT_TYPE_CONFIG[RegistrantType]][]).map(([key, cfg]) => (
              <button
                key={key}
                type="button"
                onClick={() => onChange(entry.id, 'registrant_type', key)}
                className={`flex items-center gap-1.5 flex-1 py-2 px-3 rounded-xl text-xs font-semibold border transition-colors ${
                  entry.registrant_type === key
                    ? 'bg-emerald-500 text-white border-emerald-500' :'bg-white text-navy-600 border-navy-200 hover:border-emerald-300'
                }`}
              >
                {cfg.icon}{cfg.label}
              </button>
            ))}
          </div>
        </div>

        {/* Athlete info */}
        <div>
          <div className="flex items-center gap-2 mb-3">
            <User size={14} className="text-emerald-500" />
            <span className="text-xs font-bold text-navy-500 uppercase tracking-wider">Informations Athlète</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <InputField
              label="Nom complet" value={entry.athlete_name}
              onChange={v => onChange(entry.id, 'athlete_name', v)}
              placeholder="Prénom Nom" required
            />
            <InputField
              label="N° Licence" value={entry.athlete_license}
              onChange={v => onChange(entry.id, 'athlete_license', v)}
              placeholder="TKD-XXXX"
            />
            <InputField
              label="Date de naissance" value={entry.athlete_dob}
              onChange={v => onChange(entry.id, 'athlete_dob', v)}
              type="date"
            />
            <div className="flex flex-col gap-1">
              <label className="text-xs font-semibold text-navy-600 uppercase tracking-wide">Genre</label>
              <div className="flex gap-2">
                {(['H', 'F', 'Mixte'] as const).map(g => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => onChange(entry.id, 'athlete_gender', g)}
                    className={`flex-1 py-2.5 rounded-xl text-xs font-semibold border transition-colors ${
                      entry.athlete_gender === g
                        ? 'bg-emerald-500 text-white border-emerald-500' :'bg-white text-navy-600 border-navy-200 hover:border-emerald-300'
                    }`}
                  >
                    {g === 'H' ? '♂ H' : g === 'F' ? '♀ F' : '⚥ Mixte'}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Category, Belt & Pattern */}
        <div>
          <div className="flex items-center gap-2 mb-3">
            <Award size={14} className="text-amber-500" />
            <span className="text-xs font-bold text-navy-500 uppercase tracking-wider">Catégorie, Grade & Poomsae</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <SelectField
              label="Catégorie d'âge" value={entry.age_category}
              onChange={v => onChange(entry.id, 'age_category', v)}
              options={AGE_CATEGORIES} required
              placeholder="Sélectionner l'âge"
            />
            <SelectField
              label="Grade de ceinture" value={entry.belt_grade}
              onChange={v => onChange(entry.id, 'belt_grade', v)}
              options={BELT_GRADES} required
              placeholder="Sélectionner le grade"
            />
            <SelectField
              label="Poomsae imposé" value={entry.poomsae_pattern}
              onChange={v => onChange(entry.id, 'poomsae_pattern', v)}
              options={POOMSAE_PATTERNS}
              placeholder="Sélectionner le poomsae"
            />
          </div>
        </div>

        {/* Pair / Team fields */}
        {entry.registrant_type === 'pair' && (
          <div>
            <div className="flex items-center gap-2 mb-3">
              <UserCheck size={14} className="text-blue-500" />
              <span className="text-xs font-bold text-navy-500 uppercase tracking-wider">Partenaire de Paire</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <InputField
                label="Nom du partenaire" value={entry.pair_partner_name}
                onChange={v => onChange(entry.id, 'pair_partner_name', v)}
                placeholder="Prénom Nom du partenaire"
              />
              <InputField
                label="Licence du partenaire" value={entry.pair_partner_license}
                onChange={v => onChange(entry.id, 'pair_partner_license', v)}
                placeholder="TKD-XXXX"
              />
            </div>
          </div>
        )}

        {entry.registrant_type === 'team' && (
          <div>
            <div className="flex items-center gap-2 mb-3">
              <Users size={14} className="text-green-500" />
              <span className="text-xs font-bold text-navy-500 uppercase tracking-wider">Équipe</span>
            </div>
            <InputField
              label="Nom de l'équipe" value={entry.team_name}
              onChange={v => onChange(entry.id, 'team_name', v)}
              placeholder="Nom de l'équipe Poomsae"
            />
          </div>
        )}

        {/* Coach assignment */}
        <div>
          <div className="flex items-center gap-2 mb-3">
            <Award size={14} className="text-green-500" />
            <span className="text-xs font-bold text-navy-500 uppercase tracking-wider">Assignation Coach</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <InputField
              label="Coach principal — Nom" value={entry.coach1_name}
              onChange={v => onChange(entry.id, 'coach1_name', v)}
              placeholder="Nom du coach 1"
            />
            <InputField
              label="Coach principal — Licence" value={entry.coach1_license}
              onChange={v => onChange(entry.id, 'coach1_license', v)}
              placeholder="N° licence coach 1"
            />
            <InputField
              label="Coach secondaire — Nom" value={entry.coach2_name}
              onChange={v => onChange(entry.id, 'coach2_name', v)}
              placeholder="Nom du coach 2 (optionnel)"
            />
            <InputField
              label="Coach secondaire — Licence" value={entry.coach2_license}
              onChange={v => onChange(entry.id, 'coach2_license', v)}
              placeholder="N° licence coach 2"
            />
          </div>
        </div>

        {/* Payment & Notes */}
        <div>
          <div className="flex items-center gap-2 mb-3">
            <CreditCard size={14} className="text-purple-500" />
            <span className="text-xs font-bold text-navy-500 uppercase tracking-wider">Paiement & Notes</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-semibold text-navy-600 uppercase tracking-wide">Statut de paiement</label>
              <div className="grid grid-cols-2 gap-2">
                {(Object.entries(PAYMENT_STATUS_CONFIG) as [PaymentStatus, typeof PAYMENT_STATUS_CONFIG[PaymentStatus]][]).map(([key, cfg]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => onChange(entry.id, 'payment_status', key)}
                    className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-colors ${
                      entry.payment_status === key
                        ? `${cfg.bg} ${cfg.color} ${cfg.border} ring-2 ring-offset-1 ring-current`
                        : 'bg-white text-navy-500 border-navy-200 hover:border-navy-300'
                    }`}
                  >
                    {cfg.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-semibold text-navy-600 uppercase tracking-wide">Notes</label>
              <textarea
                value={entry.notes}
                onChange={e => onChange(entry.id, 'notes', e.target.value)}
                placeholder="Remarques, conditions médicales, demandes spéciales…"
                rows={3}
                className="border border-navy-200 rounded-xl px-3 py-2.5 text-sm text-navy-800 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300 resize-none placeholder:text-navy-300"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function PoomsaeMatchRegistrationPage() {
  const { user } = useAuth();
  const { showToast, toasts, removeToast } = useToast();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState('');
  const [clubName, setClubName] = useState('');
  const [entries, setEntries] = useState<RegistrationEntry[]>([emptyEntry()]);
  const [submitting, setSubmitting] = useState(false);
  const [loadingComps, setLoadingComps] = useState(true);
  const [submittedRegs, setSubmittedRegs] = useState<SubmittedReg[]>([]);
  const [loadingRegs, setLoadingRegs] = useState(false);
  const [activeTab, setActiveTab] = useState<'form' | 'history'>('form');

  const supabase = createClient();

  // Load competitions
  useEffect(() => {
    const load = async () => {
      setLoadingComps(true);
      const { data } = await supabase
        .from('competitions')
        .select('id, name, date_start, comp_type')
        .in('comp_type', ['Poomsae'])
        .order('date_start', { ascending: false })
        .limit(50);
      if (data && data.length > 0) {
        setCompetitions(data);
      } else {
        const { data: all } = await supabase
          .from('competitions')
          .select('id, name, date_start, comp_type')
          .order('date_start', { ascending: false })
          .limit(50);
        setCompetitions(all || []);
      }
      setLoadingComps(false);
    };
    load();
  }, []);

  // Load submitted registrations for selected competition
  const loadSubmittedRegs = useCallback(async () => {
    if (!selectedCompId) return;
    setLoadingRegs(true);
    const { data } = await supabase
      .from('poomsae_registrations')
      .select('id, registrant_type, athlete_name, age_category, belt_grade, poomsae_pattern, coach1_name, payment_status, registration_status, created_at')
      .eq('competition_id', selectedCompId)
      .order('created_at', { ascending: false });
    setSubmittedRegs((data as SubmittedReg[]) || []);
    setLoadingRegs(false);
  }, [selectedCompId]);

  useEffect(() => {
    if (selectedCompId) loadSubmittedRegs();
  }, [selectedCompId, loadSubmittedRegs]);

  const handleEntryChange = (id: string, field: keyof RegistrationEntry, value: string) => {
    setEntries(prev => prev.map(e => e.id === id ? { ...e, [field]: value } : e));
  };

  const handleAddEntry = () => {
    setEntries(prev => [...prev, emptyEntry()]);
  };

  const handleRemoveEntry = (id: string) => {
    setEntries(prev => prev.filter(e => e.id !== id));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCompId) {
      showToast('Veuillez sélectionner une compétition.', 'error');
      return;
    }
    if (!clubName.trim()) {
      showToast('Veuillez saisir le nom du club.', 'error');
      return;
    }
    const invalid = entries.find(en => !en.athlete_name.trim() || !en.age_category || !en.belt_grade);
    if (invalid) {
      showToast('Veuillez remplir tous les champs obligatoires pour chaque athlète.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const rows = entries.map(en => ({
        competition_id: selectedCompId,
        club_name: clubName.trim(),
        registrant_type: en.registrant_type,
        athlete_name: en.athlete_name.trim(),
        athlete_license: en.athlete_license.trim() || null,
        athlete_dob: en.athlete_dob || null,
        athlete_gender: en.athlete_gender,
        belt_grade: en.belt_grade,
        age_category: en.age_category,
        poomsae_pattern: en.poomsae_pattern || null,
        coach1_name: en.coach1_name.trim() || null,
        coach1_license: en.coach1_license.trim() || null,
        coach2_name: en.coach2_name.trim() || null,
        coach2_license: en.coach2_license.trim() || null,
        pair_partner_name: en.registrant_type === 'pair' ? en.pair_partner_name.trim() || null : null,
        pair_partner_license: en.registrant_type === 'pair' ? en.pair_partner_license.trim() || null : null,
        team_name: en.registrant_type === 'team' ? en.team_name.trim() || null : null,
        payment_status: en.payment_status,
        notes: en.notes.trim() || null,
        registration_status: 'pending',
        submitted_by: user?.id || null,
      }));

      const { error } = await supabase.from('poomsae_registrations').insert(rows);
      if (error) throw error;

      showToast(`${rows.length} inscription(s) Poomsae soumise(s) avec succès !`, 'success');
      setEntries([emptyEntry()]);
      await loadSubmittedRegs();
      setActiveTab('history');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de la soumission.';
      showToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedComp = competitions.find(c => c.id === selectedCompId);

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-5xl mx-auto px-4 py-8">
        {/* Page header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center shadow-md">
              <Wind size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold text-navy-900">Inscription Poomsae</h1>
              <p className="text-sm text-navy-500">Formulaire d'inscription — grade de ceinture, catégorie d'âge, coach & paiement</p>
            </div>
          </div>
        </div>

        {/* Competition & Club selector */}
        <div className="bg-white border border-navy-100 rounded-2xl shadow-sm p-5 mb-6">
          <h2 className="text-sm font-bold text-navy-700 uppercase tracking-wider mb-4">Compétition & Club</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-semibold text-navy-600 uppercase tracking-wide">
                Compétition <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                {loadingComps ? (
                  <div className="flex items-center gap-2 border border-navy-200 rounded-xl px-3 py-2.5 text-sm text-navy-400">
                    <Loader2 size={14} className="animate-spin" /> Chargement…
                  </div>
                ) : (
                  <>
                    <select
                      value={selectedCompId}
                      onChange={e => setSelectedCompId(e.target.value)}
                      className="w-full appearance-none border border-navy-200 rounded-xl px-3 py-2.5 text-sm text-navy-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-300 pr-8"
                    >
                      <option value="">Sélectionner une compétition…</option>
                      {competitions.map(c => (
                        <option key={c.id} value={c.id}>
                          {c.name}{c.date_start ? ` — ${new Date(c.date_start).toLocaleDateString('fr-FR')}` : ''}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
                  </>
                )}
              </div>
            </div>
            <InputField
              label="Nom du club" value={clubName}
              onChange={setClubName}
              placeholder="Club Taekwondo de Paris" required
            />
          </div>
          {selectedComp && (
            <div className="mt-3 flex items-center gap-2 text-xs text-navy-500 bg-emerald-50 border border-emerald-100 rounded-xl px-3 py-2">
              <CheckCircle2 size={13} className="text-emerald-500" />
              <span>Compétition sélectionnée : <strong className="text-emerald-700">{selectedComp.name}</strong></span>
            </div>
          )}
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-navy-100 p-1 rounded-xl mb-6 w-fit">
          {(['form', 'history'] as const).map(tab => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
                activeTab === tab
                  ? 'bg-white text-navy-800 shadow-sm'
                  : 'text-navy-500 hover:text-navy-700'
              }`}
            >
              {tab === 'form' ? `Formulaire (${entries.length})` : `Inscriptions soumises (${submittedRegs.length})`}
            </button>
          ))}
        </div>

        {/* Form tab */}
        {activeTab === 'form' && (
          <form onSubmit={handleSubmit} className="space-y-4">
            {entries.map((entry, idx) => (
              <EntryCard
                key={entry.id}
                entry={entry}
                index={idx}
                onChange={handleEntryChange}
                onRemove={handleRemoveEntry}
                canRemove={entries.length > 1}
              />
            ))}

            {/* Add athlete button */}
            <button
              type="button"
              onClick={handleAddEntry}
              className="w-full py-3 border-2 border-dashed border-emerald-200 rounded-2xl text-sm font-semibold text-emerald-600 hover:border-emerald-400 hover:bg-emerald-50 transition-colors flex items-center justify-center gap-2"
            >
              <Plus size={16} />
              Ajouter un athlète / une équipe
            </button>

            {/* Summary bar */}
            <div className="bg-white border border-navy-100 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4 text-sm text-navy-600 flex-wrap">
                <span><strong className="text-navy-800">{entries.length}</strong> inscription(s)</span>
                <span>
                  <strong className="text-green-700">
                    {entries.filter(e => e.payment_status === 'payé').length}
                  </strong> payé(s)
                </span>
                <span>
                  <strong className="text-amber-700">
                    {entries.filter(e => e.payment_status === 'en_attente').length}
                  </strong> en attente
                </span>
                <span>
                  <strong className="text-primary-700">
                    {entries.filter(e => e.registrant_type === 'individual').length}
                  </strong> indiv. /&nbsp;
                  <strong className="text-blue-700">
                    {entries.filter(e => e.registrant_type === 'pair').length}
                  </strong> paires /&nbsp;
                  <strong className="text-green-700">
                    {entries.filter(e => e.registrant_type === 'team').length}
                  </strong> équipes
                </span>
              </div>
              <button
                type="submit"
                disabled={submitting || !selectedCompId || !clubName.trim()}
                className="flex items-center gap-2 px-6 py-2.5 bg-emerald-500 hover:bg-emerald-600 disabled:bg-navy-200 disabled:cursor-not-allowed text-white rounded-xl text-sm font-semibold transition-colors shadow-sm"
              >
                {submitting ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                {submitting ? 'Soumission…' : 'Soumettre les inscriptions'}
              </button>
            </div>
          </form>
        )}

        {/* History tab */}
        {activeTab === 'history' && (
          <div className="bg-white border border-navy-100 rounded-2xl shadow-sm overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-navy-100">
              <h2 className="text-sm font-bold text-navy-700">
                Inscriptions soumises
                {selectedComp && <span className="text-navy-400 font-normal ml-1">— {selectedComp.name}</span>}
              </h2>
              <button
                type="button"
                onClick={loadSubmittedRegs}
                disabled={loadingRegs || !selectedCompId}
                className="flex items-center gap-1.5 text-xs text-navy-500 hover:text-emerald-600 transition-colors disabled:opacity-40"
              >
                <RefreshCw size={13} className={loadingRegs ? 'animate-spin' : ''} />
                Actualiser
              </button>
            </div>

            {!selectedCompId ? (
              <div className="py-12 text-center text-navy-400 text-sm">
                <AlertCircle size={32} className="mx-auto mb-3 opacity-40" />
                Sélectionnez une compétition pour voir les inscriptions
              </div>
            ) : loadingRegs ? (
              <div className="py-12 text-center text-navy-400 text-sm">
                <Loader2 size={24} className="mx-auto mb-3 animate-spin opacity-40" />
                Chargement…
              </div>
            ) : submittedRegs.length === 0 ? (
              <div className="py-12 text-center text-navy-400 text-sm">
                <X size={32} className="mx-auto mb-3 opacity-30" />
                Aucune inscription pour cette compétition
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-navy-100">
                      <th className="text-left px-4 py-3 text-xs font-bold text-navy-500 uppercase tracking-wide">Athlète</th>
                      <th className="text-left px-4 py-3 text-xs font-bold text-navy-500 uppercase tracking-wide">Type</th>
                      <th className="text-left px-4 py-3 text-xs font-bold text-navy-500 uppercase tracking-wide">Âge</th>
                      <th className="text-left px-4 py-3 text-xs font-bold text-navy-500 uppercase tracking-wide">Ceinture</th>
                      <th className="text-left px-4 py-3 text-xs font-bold text-navy-500 uppercase tracking-wide">Poomsae</th>
                      <th className="text-left px-4 py-3 text-xs font-bold text-navy-500 uppercase tracking-wide">Coach</th>
                      <th className="text-left px-4 py-3 text-xs font-bold text-navy-500 uppercase tracking-wide">Paiement</th>
                      <th className="text-left px-4 py-3 text-xs font-bold text-navy-500 uppercase tracking-wide">Statut</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-50">
                    {submittedRegs.map(reg => {
                      const ps = PAYMENT_STATUS_CONFIG[reg.payment_status] || PAYMENT_STATUS_CONFIG.en_attente;
                      const rs = REG_STATUS_CONFIG[reg.registration_status] || REG_STATUS_CONFIG.pending;
                      const rt = REGISTRANT_TYPE_CONFIG[reg.registrant_type] || REGISTRANT_TYPE_CONFIG.individual;
                      return (
                        <tr key={reg.id} className="hover:bg-slate-50 transition-colors">
                          <td className="px-4 py-3 font-semibold text-navy-800">{reg.athlete_name}</td>
                          <td className="px-4 py-3">
                            <span className={`flex items-center gap-1 text-xs font-medium ${rt.color}`}>
                              {rt.icon}{rt.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-navy-600 text-xs">{reg.age_category || '—'}</td>
                          <td className="px-4 py-3">
                            {reg.belt_grade ? (
                              <span className="text-xs bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded-full">
                                {reg.belt_grade}
                              </span>
                            ) : '—'}
                          </td>
                          <td className="px-4 py-3 text-navy-600 text-xs">{reg.poomsae_pattern || '—'}</td>
                          <td className="px-4 py-3 text-navy-600 text-xs">{reg.coach1_name || '—'}</td>
                          <td className="px-4 py-3">
                            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${ps.color} ${ps.bg} ${ps.border}`}>
                              {ps.label}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${rs.color} ${rs.bg}`}>
                              {rs.label}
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
      </div>
    </div>
  );
}
