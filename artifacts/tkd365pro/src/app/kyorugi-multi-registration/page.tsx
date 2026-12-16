'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import {
  Swords, Save, Loader2, CheckCircle2, AlertCircle, Plus, Trash2,
  User, Scale, Award, CreditCard, ChevronDown, RefreshCw, X,
  Users, BarChart2, Banknote, Hash, FileText, ChevronUp
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';

// ─── Types ────────────────────────────────────────────────────────────────────

type PaymentStatus = 'en_attente' | 'payé' | 'exonéré' | 'remboursé';
type RegStatus = 'pending' | 'approved' | 'rejected' | 'waitlisted';
type PaymentMethod = 'espèces' | 'virement' | 'mobile_money' | 'chèque' | 'carte';

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
  comp_type: string;
}

interface RegistrationEntry {
  id: string;
  athlete_name: string;
  athlete_license: string;
  athlete_dob: string;
  athlete_gender: 'H' | 'F';
  athlete_email: string;
  weight_category: string;
  age_category: string;
  belt_grade: string;
  coach1_name: string;
  coach1_license: string;
  coach2_name: string;
  coach2_license: string;
  payment_status: PaymentStatus;
  payment_amount: string;
  payment_method: PaymentMethod;
  payment_reference: string;
  notes: string;
  expanded: boolean;
}

interface SubmittedReg {
  id: string;
  athlete_name: string;
  weight_category: string;
  age_category: string;
  belt_grade: string;
  coach1_name: string;
  coach2_name: string;
  payment_status: PaymentStatus;
  payment_amount: number | null;
  payment_method: string | null;
  payment_reference: string | null;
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

const WEIGHT_CATEGORIES_M = [
  '-30kg', '-33kg', '-37kg', '-41kg', '-45kg', '-49kg', '-53kg',
  '-57kg', '-61kg', '-65kg', '-73kg', '+73kg',
];
const WEIGHT_CATEGORIES_F = [
  '-25kg', '-29kg', '-33kg', '-37kg', '-41kg', '-44kg', '-47kg',
  '-51kg', '-55kg', '-59kg', '-63kg', '+63kg',
];

const PAYMENT_METHODS: { value: PaymentMethod; label: string; icon: string }[] = [
  { value: 'espèces',      label: 'Espèces',       icon: '💵' },
  { value: 'virement',     label: 'Virement',      icon: '🏦' },
  { value: 'mobile_money', label: 'Mobile Money',  icon: '📱' },
  { value: 'chèque',       label: 'Chèque',        icon: '📄' },
  { value: 'carte',        label: 'Carte',         icon: '💳' },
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

const BELT_COLORS: Record<string, string> = {
  'Blanche': 'bg-gray-100 text-gray-700 border-gray-300',
  'Blanche-Jaune': 'bg-yellow-50 text-yellow-700 border-yellow-200',
  'Jaune': 'bg-yellow-100 text-yellow-800 border-yellow-300',
  'Jaune-Orange': 'bg-orange-50 text-orange-700 border-orange-200',
  'Orange': 'bg-orange-100 text-orange-800 border-orange-300',
  'Orange-Verte': 'bg-green-50 text-green-700 border-green-200',
  'Verte': 'bg-green-100 text-green-800 border-green-300',
  'Verte-Bleue': 'bg-teal-50 text-teal-700 border-teal-200',
  'Bleue': 'bg-blue-100 text-blue-800 border-blue-300',
  'Bleue-Rouge': 'bg-indigo-50 text-indigo-700 border-indigo-200',
  'Rouge': 'bg-red-100 text-red-800 border-red-300',
  'Rouge-Noire': 'bg-rose-50 text-rose-700 border-rose-200',
};

function getBeltColor(grade: string): string {
  return BELT_COLORS[grade] || 'bg-gray-900 text-white border-gray-700';
}

function emptyEntry(): RegistrationEntry {
  return {
    id: Math.random().toString(36).slice(2),
    athlete_name: '',
    athlete_license: '',
    athlete_dob: '',
    athlete_gender: 'H',
    athlete_email: '',
    weight_category: '',
    age_category: '',
    belt_grade: '',
    coach1_name: '',
    coach1_license: '',
    coach2_name: '',
    coach2_license: '',
    payment_status: 'en_attente',
    payment_amount: '',
    payment_method: 'espèces',
    payment_reference: '',
    notes: '',
    expanded: true,
  };
}

// ─── Reusable field components ────────────────────────────────────────────────

function SelectField({
  label, value, onChange, options, placeholder, required, colorClass,
}: {
  label: string; value: string; onChange: (v: string) => void;
  options: string[]; placeholder?: string; required?: boolean; colorClass?: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
        {label}{required && <span className="text-red-500 ml-0.5">*</span>}
      </label>
      <div className="relative">
        <select
          value={value}
          onChange={e => onChange(e.target.value)}
          required={required}
          className={`w-full appearance-none border rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300 focus:border-blue-400 pr-8 ${
            value && colorClass ? colorClass : 'border-slate-200 text-slate-800 bg-white'
          }`}
        >
          <option value="">{placeholder || 'Sélectionner…'}</option>
          {options.map(o => <option key={o} value={o}>{o}</option>)}
        </select>
        <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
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
      <label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
        {label}{required && <span className="text-red-500 ml-0.5">*</span>}
      </label>
      <input
        type={type}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        required={required}
        className="border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-300 focus:border-blue-400 placeholder:text-slate-300"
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
  onChange: (id: string, field: keyof RegistrationEntry, value: string | boolean) => void;
  onRemove: (id: string) => void;
  canRemove: boolean;
}) {
  const weightOptions = entry.athlete_gender === 'F' ? WEIGHT_CATEGORIES_F : WEIGHT_CATEGORIES_M;
  const ps = PAYMENT_STATUS_CONFIG[entry.payment_status];
  const beltColor = entry.belt_grade ? getBeltColor(entry.belt_grade) : '';

  return (
    <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
      {/* Card header */}
      <div
        className="flex items-center justify-between px-5 py-3.5 bg-gradient-to-r from-blue-50 to-indigo-50 border-b border-slate-100 cursor-pointer select-none"
        onClick={() => onChange(entry.id, 'expanded', !entry.expanded)}
      >
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="w-7 h-7 rounded-full bg-blue-600 text-white flex items-center justify-center text-xs font-bold flex-shrink-0">
            {index + 1}
          </div>
          <span className="text-sm font-semibold text-slate-700">
            {entry.athlete_name || `Athlète ${index + 1}`}
          </span>
          {entry.weight_category && (
            <span className="text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full font-medium">
              {entry.weight_category}
            </span>
          )}
          {entry.age_category && (
            <span className="text-xs bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full font-medium">
              {entry.age_category.split(' ')[0]}
            </span>
          )}
          {entry.belt_grade && (
            <span className={`text-xs px-2 py-0.5 rounded-full font-medium border ${beltColor}`}>
              {entry.belt_grade}
            </span>
          )}
          {entry.coach1_name && (
            <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full font-medium">
              🏅 {entry.coach1_name}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${ps.color} ${ps.bg} ${ps.border}`}>
            {ps.label}
          </span>
          {entry.payment_amount && (
            <span className="text-xs font-semibold text-slate-600 bg-slate-100 px-2 py-1 rounded-full">
              {parseFloat(entry.payment_amount).toLocaleString('fr-FR')} FCFA
            </span>
          )}
          {canRemove && (
            <button
              type="button"
              onClick={e => { e.stopPropagation(); onRemove(entry.id); }}
              className="w-7 h-7 rounded-lg bg-red-50 hover:bg-red-100 text-red-500 flex items-center justify-center transition-colors"
            >
              <Trash2 size={13} />
            </button>
          )}
          {entry.expanded ? <ChevronUp size={16} className="text-slate-400" /> : <ChevronDown size={16} className="text-slate-400" />}
        </div>
      </div>

      {entry.expanded && (
        <div className="p-5 space-y-5">
          {/* ── Athlete info ── */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <User size={14} className="text-blue-500" />
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Informations Athlète</span>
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
              <InputField
                label="Email" value={entry.athlete_email}
                onChange={v => onChange(entry.id, 'athlete_email', v)}
                type="email" placeholder="athlete@email.com"
              />
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Genre</label>
                <div className="flex gap-2">
                  {(['H', 'F'] as const).map(g => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => {
                        onChange(entry.id, 'athlete_gender', g);
                        onChange(entry.id, 'weight_category', '');
                      }}
                      className={`flex-1 py-2.5 rounded-xl text-sm font-semibold border transition-colors ${
                        entry.athlete_gender === g
                          ? 'bg-blue-600 text-white border-blue-600' :'bg-white text-slate-600 border-slate-200 hover:border-blue-300'
                      }`}
                    >
                      {g === 'H' ? '♂ Homme' : '♀ Femme'}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* ── Category & Belt ── */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <Scale size={14} className="text-indigo-500" />
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Catégorie de Poids, Âge & Grade de Ceinture</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <SelectField
                label="Catégorie de poids" value={entry.weight_category}
                onChange={v => onChange(entry.id, 'weight_category', v)}
                options={weightOptions} required
                placeholder="Sélectionner le poids"
                colorClass="border-blue-300 text-blue-800 bg-blue-50"
              />
              <SelectField
                label="Groupe d'âge" value={entry.age_category}
                onChange={v => onChange(entry.id, 'age_category', v)}
                options={AGE_CATEGORIES} required
                placeholder="Sélectionner l'âge"
                colorClass="border-indigo-300 text-indigo-800 bg-indigo-50"
              />
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Grade de ceinture <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <select
                    value={entry.belt_grade}
                    onChange={e => onChange(entry.id, 'belt_grade', e.target.value)}
                    required
                    className={`w-full appearance-none border rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-300 focus:border-amber-400 pr-8 font-medium ${
                      entry.belt_grade ? `${getBeltColor(entry.belt_grade)} border` : 'border-slate-200 text-slate-800 bg-white'
                    }`}
                  >
                    <option value="">Sélectionner le grade</option>
                    {BELT_GRADES.map(g => <option key={g} value={g}>{g}</option>)}
                  </select>
                  <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                </div>
              </div>
            </div>
          </div>

          {/* ── Dual Coach Assignment ── */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <Award size={14} className="text-green-500" />
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Double Assignation Coach</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="bg-green-50 border border-green-100 rounded-xl p-3 space-y-2">
                <div className="text-xs font-bold text-green-700 uppercase tracking-wide mb-2">Coach Principal</div>
                <InputField
                  label="Nom" value={entry.coach1_name}
                  onChange={v => onChange(entry.id, 'coach1_name', v)}
                  placeholder="Nom du coach principal"
                />
                <InputField
                  label="N° Licence" value={entry.coach1_license}
                  onChange={v => onChange(entry.id, 'coach1_license', v)}
                  placeholder="Licence coach 1"
                />
              </div>
              <div className="bg-teal-50 border border-teal-100 rounded-xl p-3 space-y-2">
                <div className="text-xs font-bold text-teal-700 uppercase tracking-wide mb-2">Coach Secondaire <span className="text-teal-400 font-normal">(optionnel)</span></div>
                <InputField
                  label="Nom" value={entry.coach2_name}
                  onChange={v => onChange(entry.id, 'coach2_name', v)}
                  placeholder="Nom du coach secondaire"
                />
                <InputField
                  label="N° Licence" value={entry.coach2_license}
                  onChange={v => onChange(entry.id, 'coach2_license', v)}
                  placeholder="Licence coach 2"
                />
              </div>
            </div>
          </div>

          {/* ── Payment Tracking ── */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <CreditCard size={14} className="text-purple-500" />
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Suivi des Paiements</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Payment status */}
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Statut de paiement</label>
                <div className="grid grid-cols-2 gap-2">
                  {(Object.entries(PAYMENT_STATUS_CONFIG) as [PaymentStatus, typeof PAYMENT_STATUS_CONFIG[PaymentStatus]][]).map(([key, cfg]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => onChange(entry.id, 'payment_status', key)}
                      className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-colors ${
                        entry.payment_status === key
                          ? `${cfg.bg} ${cfg.color} ${cfg.border} ring-2 ring-offset-1 ring-current`
                          : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      {cfg.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Payment method */}
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Mode de paiement</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {PAYMENT_METHODS.map(m => (
                    <button
                      key={m.value}
                      type="button"
                      onClick={() => onChange(entry.id, 'payment_method', m.value)}
                      className={`py-1.5 px-2 rounded-lg text-xs font-medium border transition-colors flex flex-col items-center gap-0.5 ${
                        entry.payment_method === m.value
                          ? 'bg-purple-100 text-purple-700 border-purple-300 ring-1 ring-purple-400' :'bg-white text-slate-500 border-slate-200 hover:border-purple-200'
                      }`}
                    >
                      <span>{m.icon}</span>
                      <span className="leading-tight">{m.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Amount */}
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  <Banknote size={11} className="inline mr-1" />Montant (FCFA)
                </label>
                <input
                  type="number"
                  min="0"
                  step="500"
                  value={entry.payment_amount}
                  onChange={e => onChange(entry.id, 'payment_amount', e.target.value)}
                  placeholder="0"
                  className="border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-purple-300 focus:border-purple-400 placeholder:text-slate-300"
                />
              </div>

              {/* Reference */}
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  <Hash size={11} className="inline mr-1" />Référence / N° Reçu
                </label>
                <input
                  type="text"
                  value={entry.payment_reference}
                  onChange={e => onChange(entry.id, 'payment_reference', e.target.value)}
                  placeholder="REF-2026-XXXX"
                  className="border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-purple-300 focus:border-purple-400 placeholder:text-slate-300"
                />
              </div>
            </div>
          </div>

          {/* ── Notes ── */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-semibold text-slate-600 uppercase tracking-wide flex items-center gap-1">
              <FileText size={11} />Notes
            </label>
            <textarea
              value={entry.notes}
              onChange={e => onChange(entry.id, 'notes', e.target.value)}
              placeholder="Remarques, conditions médicales, demandes spéciales…"
              rows={2}
              className="border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-300 resize-none placeholder:text-slate-300"
            />
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Summary KPI Bar ──────────────────────────────────────────────────────────

function SummaryBar({ entries }: { entries: RegistrationEntry[] }) {
  const total = entries.length;
  const paid = entries.filter(e => e.payment_status === 'payé').length;
  const pending = entries.filter(e => e.payment_status === 'en_attente').length;
  const totalAmount = entries.reduce((sum, e) => sum + (parseFloat(e.payment_amount) || 0), 0);
  const paidAmount = entries
    .filter(e => e.payment_status === 'payé')
    .reduce((sum, e) => sum + (parseFloat(e.payment_amount) || 0), 0);

  const kpis = [
    { label: 'Athlètes', value: total, color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-200' },
    { label: 'Payés', value: paid, color: 'text-green-700', bg: 'bg-green-50', border: 'border-green-200' },
    { label: 'En attente', value: pending, color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200' },
    { label: 'Total FCFA', value: totalAmount.toLocaleString('fr-FR'), color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200' },
    { label: 'Encaissé', value: paidAmount.toLocaleString('fr-FR'), color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200' },
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-6">
      {kpis.map(k => (
        <div key={k.label} className={`${k.bg} ${k.border} border rounded-xl px-4 py-3 text-center`}>
          <div className={`text-lg font-bold ${k.color}`}>{k.value}</div>
          <div className="text-xs text-slate-500 mt-0.5">{k.label}</div>
        </div>
      ))}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function KyorugiMultiRegistrationPage() {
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

  useEffect(() => {
    const load = async () => {
      setLoadingComps(true);
      const { data } = await supabase
        .from('competitions')
        .select('id, name, date_start, comp_type')
        .order('date_start', { ascending: false })
        .limit(50);
      setCompetitions(data || []);
      setLoadingComps(false);
    };
    load();
  }, []);

  const loadSubmittedRegs = useCallback(async () => {
    if (!selectedCompId) return;
    setLoadingRegs(true);
    const { data } = await supabase
      .from('kyorugi_registrations')
      .select('id, athlete_name, weight_category, age_category, belt_grade, coach1_name, coach2_name, payment_status, payment_amount, payment_method, payment_reference, registration_status, created_at')
      .eq('competition_id', selectedCompId)
      .order('created_at', { ascending: false });
    setSubmittedRegs((data as SubmittedReg[]) || []);
    setLoadingRegs(false);
  }, [selectedCompId]);

  useEffect(() => {
    if (selectedCompId) loadSubmittedRegs();
  }, [selectedCompId, loadSubmittedRegs]);

  const handleEntryChange = (id: string, field: keyof RegistrationEntry, value: string | boolean) => {
    setEntries(prev => prev.map(e => e.id === id ? { ...e, [field]: value } : e));
  };

  const handleAddEntry = () => {
    setEntries(prev => [...prev, emptyEntry()]);
  };

  const handleRemoveEntry = (id: string) => {
    setEntries(prev => prev.filter(e => e.id !== id));
  };

  const handleCollapseAll = () => {
    setEntries(prev => prev.map(e => ({ ...e, expanded: false })));
  };

  const handleExpandAll = () => {
    setEntries(prev => prev.map(e => ({ ...e, expanded: true })));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCompId) { showToast('Veuillez sélectionner une compétition.', 'error'); return; }
    if (!clubName.trim()) { showToast('Veuillez saisir le nom du club.', 'error'); return; }
    const invalid = entries.find(en => !en.athlete_name.trim() || !en.weight_category || !en.age_category || !en.belt_grade);
    if (invalid) { showToast('Veuillez remplir tous les champs obligatoires pour chaque athlète.', 'error'); return; }

    setSubmitting(true);
    try {
      const rows = entries.map(en => ({
        competition_id: selectedCompId,
        club_name: clubName.trim(),
        athlete_name: en.athlete_name.trim(),
        athlete_license: en.athlete_license.trim() || null,
        athlete_dob: en.athlete_dob || null,
        athlete_gender: en.athlete_gender,
        athlete_email: en.athlete_email.trim() || null,
        weight_category: en.weight_category,
        age_category: en.age_category,
        belt_grade: en.belt_grade,
        coach1_name: en.coach1_name.trim() || null,
        coach1_license: en.coach1_license.trim() || null,
        coach2_name: en.coach2_name.trim() || null,
        coach2_license: en.coach2_license.trim() || null,
        payment_status: en.payment_status,
        payment_amount: en.payment_amount ? parseFloat(en.payment_amount) : 0,
        payment_method: en.payment_method,
        payment_reference: en.payment_reference.trim() || null,
        notes: en.notes.trim() || null,
        registration_status: 'pending',
        submitted_by: user?.id || null,
      }));

      const { error } = await supabase.from('kyorugi_registrations').insert(rows);
      if (error) throw error;

      showToast(`${rows.length} inscription(s) soumise(s) avec succès !`, 'success');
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
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 flex items-center justify-center shadow-md">
              <Swords size={22} className="text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Inscription Kyorugi — Multi-Athlètes</h1>
              <p className="text-sm text-slate-500">Catégorie de poids · Grade de ceinture · Groupe d'âge · Double coach · Suivi paiements</p>
            </div>
          </div>
        </div>

        {/* Competition & Club selector */}
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-5 mb-6">
          <h2 className="text-sm font-bold text-slate-700 uppercase tracking-wider mb-4 flex items-center gap-2">
            <BarChart2 size={14} className="text-blue-500" />
            Compétition & Club
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                Compétition <span className="text-red-500">*</span>
              </label>
              {loadingComps ? (
                <div className="flex items-center gap-2 border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-400">
                  <Loader2 size={14} className="animate-spin" /> Chargement…
                </div>
              ) : (
                <div className="relative">
                  <select
                    value={selectedCompId}
                    onChange={e => setSelectedCompId(e.target.value)}
                    className="w-full appearance-none border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-300 pr-8"
                  >
                    <option value="">Sélectionner une compétition…</option>
                    {competitions.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name}{c.date_start ? ` — ${new Date(c.date_start).toLocaleDateString('fr-FR')}` : ''}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                </div>
              )}
            </div>
            <InputField
              label="Nom du club" value={clubName}
              onChange={setClubName}
              placeholder="Club Taekwondo de Paris" required
            />
          </div>
          {selectedComp && (
            <div className="mt-3 flex items-center gap-2 text-xs text-slate-500 bg-blue-50 border border-blue-100 rounded-xl px-3 py-2">
              <CheckCircle2 size={13} className="text-blue-500" />
              <span>Compétition : <strong className="text-blue-700">{selectedComp.name}</strong>
                {selectedComp.date_start && (
                  <span className="ml-1 text-slate-400">— {new Date(selectedComp.date_start).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })}</span>
                )}
              </span>
            </div>
          )}
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-slate-100 p-1 rounded-xl mb-6 w-fit">
          {(['form', 'history'] as const).map(tab => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
                activeTab === tab ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              {tab === 'form' ? (
                <span className="flex items-center gap-1.5"><Users size={13} />Formulaire ({entries.length})</span>
              ) : (
                <span className="flex items-center gap-1.5"><BarChart2 size={13} />Inscriptions ({submittedRegs.length})</span>
              )}
            </button>
          ))}
        </div>

        {/* ── Form tab ── */}
        {activeTab === 'form' && (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* KPI summary */}
            <SummaryBar entries={entries} />

            {/* Expand/Collapse controls */}
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm text-slate-500">{entries.length} athlète(s) dans ce formulaire</span>
              <div className="flex gap-2">
                <button type="button" onClick={handleExpandAll} className="text-xs text-blue-600 hover:text-blue-800 font-medium">Tout développer</button>
                <span className="text-slate-300">|</span>
                <button type="button" onClick={handleCollapseAll} className="text-xs text-slate-500 hover:text-slate-700 font-medium">Tout réduire</button>
              </div>
            </div>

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
              className="w-full py-3.5 border-2 border-dashed border-blue-200 rounded-2xl text-sm font-semibold text-blue-600 hover:border-blue-400 hover:bg-blue-50 transition-colors flex items-center justify-center gap-2"
            >
              <Plus size={16} />
              Ajouter un athlète
            </button>

            {/* Submit bar */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 sticky bottom-4 shadow-lg">
              <div className="flex items-center gap-4 text-sm text-slate-600 flex-wrap">
                <span><strong className="text-slate-800">{entries.length}</strong> athlète(s)</span>
                <span className="text-green-700"><strong>{entries.filter(e => e.payment_status === 'payé').length}</strong> payé(s)</span>
                <span className="text-amber-700"><strong>{entries.filter(e => e.payment_status === 'en_attente').length}</strong> en attente</span>
                <span className="text-purple-700 font-medium">
                  Total : {entries.reduce((s, e) => s + (parseFloat(e.payment_amount) || 0), 0).toLocaleString('fr-FR')} FCFA
                </span>
              </div>
              <button
                type="submit"
                disabled={submitting || !selectedCompId || !clubName.trim()}
                className="flex items-center gap-2 px-6 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:cursor-not-allowed text-white rounded-xl text-sm font-semibold transition-colors shadow-sm"
              >
                {submitting ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                {submitting ? 'Soumission…' : 'Soumettre les inscriptions'}
              </button>
            </div>
          </form>
        )}

        {/* ── History tab ── */}
        {activeTab === 'history' && (
          <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <h2 className="text-sm font-bold text-slate-700">
                Inscriptions soumises
                {selectedComp && <span className="text-slate-400 font-normal ml-1">— {selectedComp.name}</span>}
              </h2>
              <button
                type="button"
                onClick={loadSubmittedRegs}
                disabled={loadingRegs || !selectedCompId}
                className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-blue-600 transition-colors disabled:opacity-40"
              >
                <RefreshCw size={13} className={loadingRegs ? 'animate-spin' : ''} />
                Actualiser
              </button>
            </div>

            {!selectedCompId ? (
              <div className="py-12 text-center text-slate-400 text-sm">
                <AlertCircle size={32} className="mx-auto mb-3 opacity-40" />
                Sélectionnez une compétition pour voir les inscriptions
              </div>
            ) : loadingRegs ? (
              <div className="py-12 text-center text-slate-400 text-sm">
                <Loader2 size={24} className="mx-auto mb-3 animate-spin opacity-40" />
                Chargement…
              </div>
            ) : submittedRegs.length === 0 ? (
              <div className="py-12 text-center text-slate-400 text-sm">
                <X size={32} className="mx-auto mb-3 opacity-30" />
                Aucune inscription pour cette compétition
              </div>
            ) : (
              <>
                {/* Payment summary */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 bg-slate-50 border-b border-slate-100">
                  {[
                    { label: 'Total inscrits', value: submittedRegs.length, color: 'text-blue-700' },
                    { label: 'Payés', value: submittedRegs.filter(r => r.payment_status === 'payé').length, color: 'text-green-700' },
                    { label: 'En attente', value: submittedRegs.filter(r => r.payment_status === 'en_attente').length, color: 'text-amber-700' },
                    {
                      label: 'Total encaissé',
                      value: submittedRegs.filter(r => r.payment_status === 'payé').reduce((s, r) => s + (r.payment_amount || 0), 0).toLocaleString('fr-FR') + ' FCFA',
                      color: 'text-purple-700'
                    },
                  ].map(k => (
                    <div key={k.label} className="text-center">
                      <div className={`text-xl font-bold ${k.color}`}>{k.value}</div>
                      <div className="text-xs text-slate-500">{k.label}</div>
                    </div>
                  ))}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-100">
                        <th className="text-left px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wide">Athlète</th>
                        <th className="text-left px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wide">Poids</th>
                        <th className="text-left px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wide">Âge</th>
                        <th className="text-left px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wide">Ceinture</th>
                        <th className="text-left px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wide">Coachs</th>
                        <th className="text-left px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wide">Paiement</th>
                        <th className="text-left px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wide">Montant</th>
                        <th className="text-left px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wide">Statut</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {submittedRegs.map(reg => {
                        const ps = PAYMENT_STATUS_CONFIG[reg.payment_status] || PAYMENT_STATUS_CONFIG.en_attente;
                        const rs = REG_STATUS_CONFIG[reg.registration_status] || REG_STATUS_CONFIG.pending;
                        const beltCls = reg.belt_grade ? getBeltColor(reg.belt_grade) : 'bg-slate-100 text-slate-600 border-slate-200';
                        return (
                          <tr key={reg.id} className="hover:bg-slate-50 transition-colors">
                            <td className="px-4 py-3 font-semibold text-slate-800">{reg.athlete_name}</td>
                            <td className="px-4 py-3 text-slate-600 font-medium">{reg.weight_category || '—'}</td>
                            <td className="px-4 py-3 text-slate-500 text-xs">{reg.age_category ? reg.age_category.split(' ')[0] : '—'}</td>
                            <td className="px-4 py-3">
                              {reg.belt_grade ? (
                                <span className={`text-xs px-2 py-0.5 rounded-full font-medium border ${beltCls}`}>
                                  {reg.belt_grade}
                                </span>
                              ) : '—'}
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-600">
                              <div>{reg.coach1_name || '—'}</div>
                              {reg.coach2_name && <div className="text-slate-400">{reg.coach2_name}</div>}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-col gap-1">
                                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border w-fit ${ps.color} ${ps.bg} ${ps.border}`}>
                                  {ps.label}
                                </span>
                                {reg.payment_method && (
                                  <span className="text-xs text-slate-400">{reg.payment_method}</span>
                                )}
                                {reg.payment_reference && (
                                  <span className="text-xs text-slate-400 font-mono">{reg.payment_reference}</span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-sm font-semibold text-slate-700">
                              {reg.payment_amount ? `${reg.payment_amount.toLocaleString('fr-FR')} FCFA` : '—'}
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
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
