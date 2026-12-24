'use client';
import { formatCurrencyXOF } from '@/lib/countryProfile';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import TopBar from '@/components/TopBar';
import EntityVisual from '@/components/EntityVisual';
import { Users, Plus, Pencil, Trash2, Eye, Search, X, Save, CheckCircle2, Clock, AlertCircle, Shield, Calendar, Hash, Award, Download, RefreshCw, UserCheck, BarChart2, ChevronDown, ShieldCheck, ShieldX, ShieldAlert, FileText, CheckSquare, Square, Minus, AlertTriangle, Ban, RotateCcw, SlidersHorizontal, Building2, ClipboardList, TrendingUp, XCircle, Smartphone, CreditCard, RotateCw  } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useRealtimeSync } from '@/hooks/useRealtimeSync';
import Icon from '@/components/ui/AppIcon';
import { issueNextOfficialLicenseNumber } from '@/lib/officialLicense';


// ─── Types ────────────────────────────────────────────────────────────────────

type BeltId = 'blanche' | 'jaune' | 'orange' | 'verte' | 'bleue' | 'rouge' | '1dan' | '2dan' | '3dan' | '4dan' | '5dan' | '6dan';
type AthleteStatus = 'actif' | 'inactif' | 'suspendu';
type LicenseStatus = 'active' | 'expired' | 'suspended' | 'pending';
type ModalMode = 'create' | 'edit' | 'view' | 'bulk_action' | 'renewal' | null;

interface Athlete {
  id: string;
  name: string;
  licenseNo: string;
  club: string;
  ligue: string;
  belt: BeltId;
  status: AthleteStatus;
  age: number;
  gender: 'H' | 'F';
  coach: string;
  phone: string;
  weight: string;
  category: string;
  createdAt: string;
  licenseStatus: LicenseStatus;
  licenseExpiryDate: string | null;
  insuranceValid: boolean;
  insuranceExpiryDate: string | null;
  insuranceProvider: string | null;
  federationNotes: string | null;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const BELT_IDS: BeltId[] = ['blanche', 'jaune', 'orange', 'verte', 'bleue', 'rouge', '1dan', '2dan', '3dan', '4dan', '5dan', '6dan'];

const beltConfig: Record<BeltId, { label: string; bg: string; border: string; textColor: string; dot: string }> = {
  blanche: { label: 'Blanche',  bg: 'bg-slate-50',   border: 'border-slate-300',  textColor: 'text-slate-700',  dot: '#94a3b8' },
  jaune:   { label: 'Jaune',    bg: 'bg-yellow-50',  border: 'border-yellow-300', textColor: 'text-yellow-800', dot: '#ca8a04' },
  orange:  { label: 'Orange',   bg: 'bg-orange-50',  border: 'border-orange-300', textColor: 'text-orange-800', dot: '#ea580c' },
  verte:   { label: 'Verte',    bg: 'bg-green-50',   border: 'border-green-300',  textColor: 'text-green-800',  dot: '#16a34a' },
  bleue:   { label: 'Bleue',    bg: 'bg-blue-50',    border: 'border-blue-300',   textColor: 'text-blue-800',   dot: '#2563eb' },
  rouge:   { label: 'Rouge',    bg: 'bg-red-50',     border: 'border-red-300',    textColor: 'text-red-800',    dot: '#dc2626' },
  '1dan':  { label: '1er Dan',  bg: 'bg-gray-900',   border: 'border-gray-700',   textColor: 'text-white',      dot: '#1e293b' },
  '2dan':  { label: '2e Dan',   bg: 'bg-gray-900',   border: 'border-gray-700',   textColor: 'text-white',      dot: '#1e293b' },
  '3dan':  { label: '3e Dan',   bg: 'bg-gray-900',   border: 'border-gray-700',   textColor: 'text-white',      dot: '#1e293b' },
  '4dan':  { label: '4e Dan',   bg: 'bg-gray-900',   border: 'border-gray-700',   textColor: 'text-white',      dot: '#1e293b' },
  '5dan':  { label: '5e Dan',   bg: 'bg-gray-900',   border: 'border-yellow-500', textColor: 'text-yellow-300', dot: '#eab308' },
  '6dan':  { label: '6e Dan',   bg: 'bg-gray-900',   border: 'border-yellow-500', textColor: 'text-yellow-300', dot: '#eab308' },
};

const licenseConfig: Record<LicenseStatus, { label: string; color: string; bg: string; border: string; icon: React.ElementType }> = {
  active:    { label: 'Licence active',    color: 'text-green-700',  bg: 'bg-green-50',  border: 'border-green-200',  icon: ShieldCheck },
  expired:   { label: 'Licence expirée',   color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200',    icon: ShieldX },
  suspended: { label: 'Licence suspendue', color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-200', icon: ShieldAlert },
  pending:   { label: 'En attente',        color: 'text-blue-700',   bg: 'bg-blue-50',   border: 'border-blue-200',   icon: Clock },
};

const statusConfig: Record<AthleteStatus, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  actif:    { label: 'Actif',    color: 'text-green-700', bg: 'bg-green-50 border border-green-200',  icon: CheckCircle2 },
  inactif:  { label: 'Inactif',  color: 'text-gray-500',  bg: 'bg-gray-50 border border-gray-200',    icon: Clock },
  suspendu: { label: 'Suspendu', color: 'text-red-700',   bg: 'bg-red-50 border border-red-200',      icon: AlertCircle },
};

const CATEGORIES = [
  'Poussin (-30kg)', 'Poussin (-35kg)', 'Poussin (-40kg)',
  'Benjamin (-45kg)', 'Benjamin (-50kg)', 'Benjamin (-55kg)',
  'Minime (-45kg)', 'Minime (-51kg)', 'Minime (-57kg)', 'Minime (-63kg)',
  'Cadet (-45kg)', 'Cadet (-51kg)', 'Cadet (-57kg)', 'Cadet (-63kg)', 'Cadet (-70kg)',
  'Junior (-55kg)', 'Junior (-63kg)', 'Junior (-73kg)', 'Junior (+73kg)',
  'Senior (-58kg)', 'Senior (-68kg)', 'Senior (-80kg)', 'Senior (+80kg)',
  'Poomsae Individuel', 'Poomsae Duo', 'Poomsae Équipe',
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function daysUntil(dateStr: string | null): number | null {
  if (!dateStr) return null;
  const diff = new Date(dateStr).getTime() - Date.now();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

// ─── Belt Badge ───────────────────────────────────────────────────────────────

function BeltBadge({ belt }: { belt: BeltId }) {
  const cfg = beltConfig[belt];
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${cfg.bg} ${cfg.border} ${cfg.textColor}`}>
      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: cfg.dot }} />
      {cfg.label}
    </span>
  );
}

// ─── License Badge ────────────────────────────────────────────────────────────

function LicenseBadge({ status }: { status: LicenseStatus }) {
  const cfg = licenseConfig[status];
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${cfg.bg} ${cfg.border} ${cfg.color}`}>
      <Icon size={11} />
      {cfg.label}
    </span>
  );
}

// ─── Insurance Badge ──────────────────────────────────────────────────────────

function InsuranceBadge({ valid, expiryDate }: { valid: boolean; expiryDate: string | null }) {
  const days = daysUntil(expiryDate);
  const expiringSoon = days !== null && days >= 0 && days <= 30;

  if (!valid) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border bg-red-50 border-red-200 text-red-700">
        <ShieldX size={11} />
        Assurance invalide
      </span>
    );
  }
  if (expiringSoon) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border bg-amber-50 border-amber-200 text-amber-700">
        <AlertTriangle size={11} />
        Expire dans {days}j
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border bg-green-50 border-green-200 text-green-700">
      <ShieldCheck size={11} />
      Assurance valide
    </span>
  );
}

// ─── Athlete Detail Modal ─────────────────────────────────────────────────────

interface DetailModalProps {
  athlete: Athlete;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onRenew: () => void;
}

function AthleteDetailModal({ athlete, onClose, onEdit, onDelete, onRenew }: DetailModalProps) {
  const [tab, setTab] = useState<'profile' | 'license' | 'insurance'>('profile');
  const statusCfg = statusConfig[athlete.status];
  const StatusIcon = statusCfg.icon;
  const licDays = daysUntil(athlete.licenseExpiryDate);
  const insDays = daysUntil(athlete.insuranceExpiryDate);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/60 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-100 bg-gradient-to-r from-blue-50 to-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <EntityVisual kind="athlete" name={athlete.name} className="h-11 w-11 shrink-0" shape="square" />
            <div>
              <h2 className="text-base font-bold text-gray-900">{athlete.name}</h2>
              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                <span className="text-xs text-gray-400 font-mono">{athlete.licenseNo}</span>
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${statusCfg.bg} ${statusCfg.color}`}>
                  <StatusIcon size={10} />
                  {statusCfg.label}
                </span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={onEdit} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 text-gray-600 text-xs font-medium hover:bg-gray-50 transition-all">
              <Pencil size={12} /> Modifier
            </button>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 transition-colors">
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-gray-100 px-6 shrink-0">
          {([
            { id: 'profile', label: 'Profil', icon: UserCheck },
            { id: 'license', label: 'Licence', icon: FileText },
            { id: 'insurance', label: 'Assurance', icon: Shield },
          ] as { id: 'profile' | 'license' | 'insurance'; label: string; icon: React.ElementType }[]).map(t => {
            const Icon = t.icon;
            return (
              <button key={t.id} onClick={() => setTab(t.id)}
                className={`flex items-center gap-1.5 px-4 py-3 text-xs font-semibold border-b-2 transition-all -mb-px ${
                  tab === t.id ? 'border-blue-500 text-blue-700' : 'border-transparent text-gray-400 hover:text-gray-600'
                }`}>
                <Icon size={13} />{t.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="overflow-y-auto flex-1 px-6 py-5">
          {tab === 'profile' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: 'Club', value: athlete.club || '—', icon: Building2 },
                  { label: 'Ligue', value: athlete.ligue || '—', icon: Shield },
                  { label: 'Coach', value: athlete.coach || '—', icon: UserCheck },
                  { label: 'Catégorie', value: athlete.category || '—', icon: Hash },
                  { label: 'Genre', value: athlete.gender === 'H' ? 'Homme' : 'Femme', icon: Users },
                  { label: 'Âge', value: athlete.age ? `${athlete.age} ans` : '—', icon: Calendar },
                  { label: 'Poids', value: athlete.weight ? `${athlete.weight} kg` : '—', icon: BarChart2 },
                  { label: 'Téléphone', value: athlete.phone || '—', icon: Hash },
                ].map(item => {
                  const Icon = item.icon;
                  return (
                    <div key={item.label} className="flex items-start gap-3 p-3 rounded-xl bg-gray-50">
                      <div className="p-1.5 rounded-lg bg-white border border-gray-100 shrink-0">
                        <Icon size={13} className="text-gray-400" />
                      </div>
                      <div>
                        <p className="text-xs text-gray-400">{item.label}</p>
                        <p className="text-sm font-semibold text-gray-800 mt-0.5">{item.value}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="flex items-center gap-3 p-3 rounded-xl bg-gray-50">
                <div className="p-1.5 rounded-lg bg-white border border-gray-100 shrink-0">
                  <Award size={13} className="text-gray-400" />
                </div>
                <div>
                  <p className="text-xs text-gray-400">Grade actuel</p>
                  <div className="mt-1"><BeltBadge belt={athlete.belt} /></div>
                </div>
              </div>
              {athlete.federationNotes && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                  <p className="text-xs font-semibold text-amber-700 mb-1">Notes fédérales</p>
                  <p className="text-xs text-amber-800">{athlete.federationNotes}</p>
                </div>
              )}
            </div>
          )}

          {tab === 'license' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl border border-gray-200 bg-gray-50">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Statut de licence</p>
                  <LicenseBadge status={athlete.licenseStatus} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <p className="text-xs text-gray-400">Numéro de licence</p>
                    <p className="text-sm font-bold text-gray-800 font-mono mt-0.5">{athlete.licenseNo || '—'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-400">Date d&apos;expiration</p>
                    <p className={`text-sm font-semibold mt-0.5 ${licDays !== null && licDays < 0 ? 'text-red-600' : licDays !== null && licDays <= 30 ? 'text-amber-600' : 'text-gray-800'}`}>
                      {formatDate(athlete.licenseExpiryDate)}
                    </p>
                  </div>
                </div>
                {licDays !== null && (
                  <div className={`mt-3 p-2 rounded-lg text-xs font-medium ${
                    licDays < 0 ? 'bg-red-100 text-red-700' :
                    licDays <= 30 ? 'bg-amber-100 text-amber-700': 'bg-green-100 text-green-700'
                  }`}>
                    {licDays < 0 ? `Expirée depuis ${Math.abs(licDays)} jours` :
                     licDays === 0 ? 'Expire aujourd\'hui' :
                     `Expire dans ${licDays} jours`}
                  </div>
                )}
              </div>
              <button
                onClick={onRenew}
                className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 transition-all active:scale-95"
              >
                <Smartphone size={15} />
                Renouveler via Mobile Money
              </button>
            </div>
          )}

          {tab === 'insurance' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl border border-gray-200 bg-gray-50">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Assurance fédérale</p>
                  <InsuranceBadge valid={athlete.insuranceValid} expiryDate={athlete.insuranceExpiryDate} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <p className="text-xs text-gray-400">Assureur</p>
                    <p className="text-sm font-semibold text-gray-800 mt-0.5">{athlete.insuranceProvider || '—'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-400">Date d&apos;expiration</p>
                    <p className={`text-sm font-semibold mt-0.5 ${insDays !== null && insDays < 0 ? 'text-red-600' : insDays !== null && insDays <= 30 ? 'text-amber-600' : 'text-gray-800'}`}>
                      {formatDate(athlete.insuranceExpiryDate)}
                    </p>
                  </div>
                </div>
                {insDays !== null && (
                  <div className={`mt-3 p-2 rounded-lg text-xs font-medium ${
                    insDays < 0 ? 'bg-red-100 text-red-700' :
                    insDays <= 30 ? 'bg-amber-100 text-amber-700': 'bg-green-100 text-green-700'
                  }`}>
                    {insDays < 0 ? `Expirée depuis ${Math.abs(insDays)} jours` :
                     insDays === 0 ? 'Expire aujourd\'hui' :
                     `Expire dans ${insDays} jours`}
                  </div>
                )}
              </div>
              <button
                onClick={onRenew}
                className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 transition-all active:scale-95"
              >
                <Smartphone size={15} />
                Renouveler via Mobile Money
              </button>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-gray-100 flex items-center justify-between shrink-0">
          <button onClick={onDelete} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 text-red-600 text-sm font-medium hover:bg-red-50 transition-all">
            <Trash2 size={12} /> Supprimer
          </button>
          <button onClick={onClose} className="px-4 py-2 rounded-lg border border-gray-200 text-gray-600 text-sm font-medium hover:bg-gray-50 transition-all">
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Athlete Form Modal ───────────────────────────────────────────────────────

interface AthleteFormModalProps {
  mode: 'create' | 'edit';
  athlete: Athlete | null;
  onClose: () => void;
  onSaved: () => void;
}

function AthleteFormModal({ mode, athlete, onClose, onSaved }: AthleteFormModalProps) {
  const { addToast } = useToast();
  const [form, setForm] = useState({
    name: athlete?.name ?? '',
    club: athlete?.club ?? '',
    ligue: athlete?.ligue ?? '',
    belt: (athlete?.belt ?? 'blanche') as BeltId,
    status: (athlete?.status ?? 'actif') as AthleteStatus,
    age: athlete?.age?.toString() ?? '',
    gender: athlete?.gender ?? 'H',
    coach: athlete?.coach ?? '',
    phone: athlete?.phone ?? '',
    weight: athlete?.weight ?? '',
    category: athlete?.category ?? '',
    licenseStatus: (athlete?.licenseStatus ?? 'active') as LicenseStatus,
    licenseExpiryDate: athlete?.licenseExpiryDate ?? '',
    insuranceValid: athlete?.insuranceValid ?? true,
    insuranceExpiryDate: athlete?.insuranceExpiryDate ?? '',
    insuranceProvider: athlete?.insuranceProvider ?? '',
    federationNotes: athlete?.federationNotes ?? '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formTab, setFormTab] = useState<'identity' | 'license'>('identity');

  function validate(): boolean {
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = 'Le nom complet est requis.';
    if (!form.club.trim()) errs.club = 'L\'affiliation club est requise.';
    if (form.age && (isNaN(Number(form.age)) || Number(form.age) < 5 || Number(form.age) > 100)) {
      errs.age = 'Âge invalide (5–100).';
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function handleSave() {
    if (!validate()) return;
    setSaving(true);
    setError(null);
    const supabase = createClient();
    const payload = {
      name: form.name.trim(),
      club: form.club.trim(),
      ligue: form.ligue.trim(),
      belt: form.belt,
      status: form.status,
      age: parseInt(form.age) || 0,
      gender: form.gender,
      coach: form.coach.trim(),
      phone: form.phone.trim(),
      weight: form.weight.trim(),
      category: form.category.trim(),
      license_status: form.licenseStatus,
      license_expiry_date: form.licenseExpiryDate || null,
      insurance_valid: form.insuranceValid,
      insurance_expiry_date: form.insuranceExpiryDate || null,
      insurance_provider: form.insuranceProvider.trim() || null,
      federation_notes: form.federationNotes.trim() || null,
    };

    let err;
    let issuedLicenseNumber: string | null = null;
    if (mode === 'create') {
      try {
        issuedLicenseNumber = await issueNextOfficialLicenseNumber();
      } catch (issueError) {
        setSaving(false);
        setError(issueError instanceof Error ? issueError.message : 'Attribution automatique de la licence impossible.');
        return;
      }
      const { error: insertErr } = await supabase.from('athletes').insert({
        ...payload,
        license_no: issuedLicenseNumber,
      });
      err = insertErr;
    } else if (athlete) {
      if (form.belt !== athlete.belt) {
        await supabase.from('athlete_belt_history').insert({
          athlete_id: athlete.id, belt: form.belt, notes: 'Mise à jour via gestion fédérale',
        });
      }
      if (form.club.trim() !== athlete.club) {
        await supabase.from('athlete_club_transfers').insert({
          athlete_id: athlete.id, from_club: athlete.club, to_club: form.club.trim(),
          transfer_date: new Date().toISOString().split('T')[0], reason: 'Transfert via gestion fédérale',
        });
      }
      const { error: updateErr } = await supabase.from('athletes').update(payload).eq('id', athlete.id);
      err = updateErr;
    }

    setSaving(false);
    if (err) {
      setError(err.message);
    } else {
      addToast({
        type: 'success',
        message: mode === 'create'
          ? `Athlète enregistré. Licence ${issuedLicenseNumber} attribuée automatiquement.`
          : 'Profil mis à jour avec succès.',
      });
      onSaved();
      onClose();
    }
  }

  const inputCls = (field: string) =>
    `w-full px-3 py-2.5 rounded-xl border text-sm text-gray-800 focus:outline-none focus:ring-2 transition-all bg-white ${
      fieldErrors[field] ? 'border-red-400 focus:border-red-400 focus:ring-red-100' : 'border-gray-200 focus:border-blue-400 focus:ring-blue-100'
    }`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/60 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100 bg-gradient-to-r from-blue-50 to-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-blue-100">
              {mode === 'create' ? <Plus size={18} className="text-blue-600" /> : <Pencil size={18} className="text-blue-600" />}
            </div>
            <div>
              <h2 className="text-base font-bold text-gray-900">
                {mode === 'create' ? 'Enregistrer un athlète' : 'Modifier le profil'}
              </h2>
              {athlete && <p className="text-xs text-gray-400 mt-0.5">{athlete.licenseNo}</p>}
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 transition-colors">
            <X size={18} />
          </button>
        </div>

        {/* Form Tabs */}
        <div className="flex border-b border-gray-100 px-6 shrink-0">
          {([
            { id: 'identity', label: 'Identité & Club', icon: UserCheck },
            { id: 'license', label: 'Licence & Assurance', icon: Shield },
          ] as { id: 'identity' | 'license'; label: string; icon: React.ElementType }[]).map(t => {
            const Icon = t.icon;
            return (
              <button key={t.id} onClick={() => setFormTab(t.id)}
                className={`flex items-center gap-1.5 px-4 py-3 text-xs font-semibold border-b-2 transition-all -mb-px ${
                  formTab === t.id ? 'border-blue-500 text-blue-700' : 'border-transparent text-gray-400 hover:text-gray-600'
                }`}>
                <Icon size={13} />{t.label}
              </button>
            );
          })}
        </div>

        <div className="overflow-y-auto flex-1 px-6 py-5 space-y-5">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2">
              <AlertCircle size={14} className="text-red-500 mt-0.5 shrink-0" />
              <p className="text-xs text-red-700">{error}</p>
            </div>
          )}

          {formTab === 'identity' && (
            <>
              <div>
                <h3 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-3">Identité</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">Nom complet <span className="text-red-500">*</span></label>
                    <input type="text" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Prénom Nom" className={inputCls('name')} />
                    {fieldErrors.name && <p className="text-xs text-red-600 mt-1">{fieldErrors.name}</p>}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">Genre</label>
                    <select value={form.gender} onChange={e => setForm(f => ({ ...f, gender: e.target.value as 'H' | 'F' }))} className={inputCls('gender')}>
                      <option value="H">Homme</option>
                      <option value="F">Femme</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">Âge</label>
                    <input type="number" value={form.age} onChange={e => setForm(f => ({ ...f, age: e.target.value }))} placeholder="Ex: 18" min={5} max={100} className={inputCls('age')} />
                    {fieldErrors.age && <p className="text-xs text-red-600 mt-1">{fieldErrors.age}</p>}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">Téléphone</label>
                    <input type="tel" value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} placeholder="+225 XX XX XX XX XX" className={inputCls('phone')} />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">Poids (kg)</label>
                    <input type="text" value={form.weight} onChange={e => setForm(f => ({ ...f, weight: e.target.value }))} placeholder="Ex: 68" className={inputCls('weight')} />
                  </div>
                </div>
              </div>
              <div>
                <h3 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-3">Affiliation</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">Club <span className="text-red-500">*</span></label>
                    <input type="text" value={form.club} onChange={e => setForm(f => ({ ...f, club: e.target.value }))} placeholder="Nom du club" className={inputCls('club')} />
                    {fieldErrors.club && <p className="text-xs text-red-600 mt-1">{fieldErrors.club}</p>}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">Ligue</label>
                    <input type="text" value={form.ligue} onChange={e => setForm(f => ({ ...f, ligue: e.target.value }))} placeholder="Ligue régionale" className={inputCls('ligue')} />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">Coach</label>
                    <input type="text" value={form.coach} onChange={e => setForm(f => ({ ...f, coach: e.target.value }))} placeholder="Nom du coach" className={inputCls('coach')} />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">Catégorie</label>
                    <select value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))} className={inputCls('category')}>
                      <option value="">— Sélectionner —</option>
                      {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                </div>
              </div>
              <div>
                <h3 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-3">Grade & Statut</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">Ceinture</label>
                    <select value={form.belt} onChange={e => setForm(f => ({ ...f, belt: e.target.value as BeltId }))} className={inputCls('belt')}>
                      {BELT_IDS.map(b => <option key={b} value={b}>{beltConfig[b].label}</option>)}
                    </select>
                    <div className="mt-2"><BeltBadge belt={form.belt} /></div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">Statut athlète</label>
                    <select value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value as AthleteStatus }))} className={inputCls('status')}>
                      <option value="actif">Actif</option>
                      <option value="inactif">Inactif</option>
                      <option value="suspendu">Suspendu</option>
                    </select>
                  </div>
                </div>
              </div>
            </>
          )}

          {formTab === 'license' && (
            <>
              <div>
                <h3 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-3">Licence fédérale</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">Statut de licence</label>
                    <select value={form.licenseStatus} onChange={e => setForm(f => ({ ...f, licenseStatus: e.target.value as LicenseStatus }))} className={inputCls('licenseStatus')}>
                      <option value="active">Active</option>
                      <option value="expired">Expirée</option>
                      <option value="suspended">Suspendue</option>
                      <option value="pending">En attente</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">Date d&apos;expiration licence</label>
                    <input type="date" value={form.licenseExpiryDate} onChange={e => setForm(f => ({ ...f, licenseExpiryDate: e.target.value }))} className={inputCls('licenseExpiryDate')} />
                  </div>
                </div>
              </div>
              <div>
                <h3 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-3">Assurance fédérale</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">Assurance valide</label>
                    <select value={form.insuranceValid ? 'true' : 'false'} onChange={e => setForm(f => ({ ...f, insuranceValid: e.target.value === 'true' }))} className={inputCls('insuranceValid')}>
                      <option value="true">Oui — Valide</option>
                      <option value="false">Non — Invalide</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">Date d&apos;expiration assurance</label>
                    <input type="date" value={form.insuranceExpiryDate} onChange={e => setForm(f => ({ ...f, insuranceExpiryDate: e.target.value }))} className={inputCls('insuranceExpiryDate')} />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-gray-600 mb-1.5">Assureur</label>
                    <input type="text" value={form.insuranceProvider} onChange={e => setForm(f => ({ ...f, insuranceProvider: e.target.value }))} placeholder="Ex: MAIF Sport, AXA Fédérations…" className={inputCls('insuranceProvider')} />
                  </div>
                </div>
              </div>
              <div>
                <h3 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-3">Notes fédérales</h3>
                <textarea value={form.federationNotes} onChange={e => setForm(f => ({ ...f, federationNotes: e.target.value }))} rows={3} placeholder="Observations, remarques fédérales…" className={`${inputCls('federationNotes')} resize-none`} />
              </div>
            </>
          )}
        </div>

        <div className="px-6 py-4 border-t border-gray-100 flex items-center justify-end gap-3 shrink-0">
          <button onClick={onClose} disabled={saving} className="px-4 py-2 rounded-lg border border-gray-200 text-gray-600 text-sm font-medium hover:bg-gray-50 transition-all disabled:opacity-50">
            Annuler
          </button>
          <button onClick={handleSave} disabled={saving} className="flex items-center gap-2 px-5 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-all active:scale-95 disabled:opacity-60">
            {saving && <Clock size={13} className="animate-spin" />}
            <Save size={14} />
            {mode === 'create' ? 'Enregistrer' : 'Sauvegarder'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Bulk Action Modal ────────────────────────────────────────────────────────

interface BulkActionModalProps {
  selectedIds: string[];
  athletes: Athlete[];
  onClose: () => void;
  onDone: () => void;
}

type BulkActionType = 'activate' | 'suspend' | 'deactivate' | 'renew_license' | 'validate_insurance' | 'invalidate_insurance';

const bulkActions: { id: BulkActionType; label: string; description: string; icon: React.ElementType; color: string; bg: string }[] = [
  { id: 'activate', label: 'Activer les profils', description: 'Passer le statut à "Actif"', icon: CheckCircle2, color: 'text-green-700', bg: 'bg-green-50 border-green-200' },
  { id: 'suspend', label: 'Suspendre les profils', description: 'Passer le statut à "Suspendu"', icon: Ban, color: 'text-red-700', bg: 'bg-red-50 border-red-200' },
  { id: 'deactivate', label: 'Désactiver les profils', description: 'Passer le statut à "Inactif"', icon: XCircle, color: 'text-gray-700', bg: 'bg-gray-50 border-gray-200' },
  { id: 'renew_license', label: 'Renouveler les licences', description: 'Marquer les licences comme actives', icon: RotateCcw, color: 'text-blue-700', bg: 'bg-blue-50 border-blue-200' },
  { id: 'validate_insurance', label: 'Valider l\'assurance', description: 'Marquer l\'assurance comme valide', icon: ShieldCheck, color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200' },
  { id: 'invalidate_insurance', label: 'Invalider l\'assurance', description: 'Marquer l\'assurance comme invalide', icon: ShieldX, color: 'text-orange-700', bg: 'bg-orange-50 border-orange-200' },
];

function BulkActionModal({ selectedIds, athletes, onClose, onDone }: BulkActionModalProps) {
  const { addToast } = useToast();
  const [selectedAction, setSelectedAction] = useState<BulkActionType | null>(null);
  const [processing, setProcessing] = useState(false);
  const selectedAthletes = athletes.filter(a => selectedIds.includes(a.id));

  async function handleApply() {
    if (!selectedAction) return;
    setProcessing(true);
    const supabase = createClient();

    let updatePayload: Record<string, unknown> = {};
    if (selectedAction === 'activate') updatePayload = { status: 'actif' };
    else if (selectedAction === 'suspend') updatePayload = { status: 'suspendu' };
    else if (selectedAction === 'deactivate') updatePayload = { status: 'inactif' };
    else if (selectedAction === 'renew_license') updatePayload = { license_status: 'active' };
    else if (selectedAction === 'validate_insurance') updatePayload = { insurance_valid: true };
    else if (selectedAction === 'invalidate_insurance') updatePayload = { insurance_valid: false };

    const { error } = await supabase.from('athletes').update(updatePayload).in('id', selectedIds);
    setProcessing(false);

    if (error) {
      addToast({ type: 'error', message: error.message });
    } else {
      addToast({ type: 'success', message: `Action appliquée à ${selectedIds.length} athlète(s).` });
      onDone();
      onClose();
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/60 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-gray-900">Action en masse</h2>
            <p className="text-xs text-gray-400 mt-0.5">{selectedIds.length} athlète(s) sélectionné(s)</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 transition-colors">
            <X size={18} />
          </button>
        </div>

        <div className="px-6 py-4 space-y-3 overflow-y-auto max-h-80">
          {/* Selected athletes preview */}
          <div className="p-3 rounded-xl bg-gray-50 border border-gray-200">
            <p className="text-xs font-semibold text-gray-500 mb-2">Athlètes concernés</p>
            <div className="flex flex-wrap gap-1.5">
              {selectedAthletes.slice(0, 8).map(a => (
                <span key={a.id} className="px-2 py-0.5 rounded-full bg-white border border-gray-200 text-xs text-gray-700 font-medium">{a.name}</span>
              ))}
              {selectedAthletes.length > 8 && (
                <span className="px-2 py-0.5 rounded-full bg-gray-200 text-xs text-gray-600 font-medium">+{selectedAthletes.length - 8} autres</span>
              )}
            </div>
          </div>

          {/* Action selection */}
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Choisir une action</p>
          <div className="space-y-2">
            {bulkActions.map(action => {
              const Icon = action.icon;
              return (
                <button
                  key={action.id}
                  onClick={() => setSelectedAction(action.id)}
                  className={`w-full flex items-center gap-3 p-3 rounded-xl border text-left transition-all ${
                    selectedAction === action.id
                      ? `${action.bg} border-2`
                      : 'bg-white border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  <div className={`p-2 rounded-lg ${selectedAction === action.id ? 'bg-white' : 'bg-gray-100'}`}>
                    <Icon size={15} className={action.color} />
                  </div>
                  <div>
                    <p className={`text-sm font-semibold ${selectedAction === action.id ? action.color : 'text-gray-800'}`}>{action.label}</p>
                    <p className="text-xs text-gray-400">{action.description}</p>
                  </div>
                  {selectedAction === action.id && (
                    <CheckCircle2 size={16} className={`ml-auto shrink-0 ${action.color}`} />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="px-6 py-4 border-t border-gray-100 flex items-center justify-end gap-3">
          <button onClick={onClose} disabled={processing} className="px-4 py-2 rounded-lg border border-gray-200 text-gray-600 text-sm font-medium hover:bg-gray-50 transition-all disabled:opacity-50">
            Annuler
          </button>
          <button onClick={handleApply} disabled={!selectedAction || processing} className="flex items-center gap-2 px-5 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-all active:scale-95 disabled:opacity-50">
            {processing && <Clock size={13} className="animate-spin" />}
            <ClipboardList size={14} />
            Appliquer
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Mobile Money Renewal Modal ───────────────────────────────────────────────

type MobileMoneyOperator = 'orange_money' | 'mtn_momo' | 'wave';
type RenewalType = 'licence' | 'assurance' | 'licence_assurance';

const MM_OPERATORS: { value: MobileMoneyOperator; label: string; color: string; bg: string; border: string; icon: string }[] = [
  { value: 'orange_money', label: 'Orange Money', color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-300', icon: '🟠' },
  { value: 'mtn_momo',     label: 'MTN MoMo',     color: 'text-yellow-700', bg: 'bg-yellow-50', border: 'border-yellow-300', icon: '🟡' },
  { value: 'wave',         label: 'Wave',          color: 'text-blue-700',   bg: 'bg-blue-50',   border: 'border-blue-300',   icon: '🔵' },
];

const RENEWAL_FEES: Record<RenewalType, { label: string; amount: number; description: string }> = {
  licence:           { label: 'Renouvellement Licence',              amount: 15000, description: 'Licence fédérale — 1 an' },
  assurance:         { label: 'Renouvellement Assurance',            amount: 10000, description: 'Assurance sportive fédérale — 1 an' },
  licence_assurance: { label: 'Renouvellement Licence + Assurance',  amount: 22000, description: 'Pack complet licence + assurance — 1 an' },
};

interface RenewalPaymentModalProps {
  athlete: Athlete;
  onClose: () => void;
  onRenewed: () => void;
  addToast: (arg: { type: 'success' | 'error' | 'warning'; message: string }) => void;
}

function RenewalPaymentModal({ athlete, onClose, onRenewed, addToast }: RenewalPaymentModalProps) {
  const { user } = useAuth();

  const [step, setStep] = useState<'form' | 'confirm' | 'success'>('form');
  const [renewalType, setRenewalType] = useState<RenewalType>('licence_assurance');
  const [operator, setOperator] = useState<MobileMoneyOperator>('orange_money');
  const [phone, setPhone] = useState('');
  const [transactionCode, setTransactionCode] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [processing, setProcessing] = useState(false);

  const feeConfig = RENEWAL_FEES[renewalType];
  const operatorConfig = MM_OPERATORS.find(o => o.value === operator)!;

  function validate(): boolean {
    const errs: Record<string, string> = {};
    if (!phone.trim()) errs.phone = 'Le numéro de téléphone est requis.';
    else if (!/^[\d\s\+\-]{8,15}$/.test(phone.trim())) errs.phone = 'Numéro de téléphone invalide.';
    if (!transactionCode.trim()) errs.transactionCode = 'Le code de transaction est requis.';
    else if (transactionCode.trim().length < 4) errs.transactionCode = 'Code de transaction trop court.';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function handleConfirm() {
    if (!validate()) return;
    setStep('confirm');
  }

  async function handleSubmit() {
    setProcessing(true);
    const supabase = createClient();

    try {
      // 1. Create participation_fee record for the renewal
      const feePayload = {
        athlete_id: athlete.id,
        fee_type: 'licence' as const,
        label: feeConfig.label,
        amount_due: feeConfig.amount,
        amount_paid: feeConfig.amount,
        payment_status: 'payé' as const,
        payment_method: operatorConfig.label,
        paid_date: new Date().toISOString().split('T')[0],
        mobile_money_operator: operator,
        mobile_money_phone: phone.trim(),
        mobile_money_transaction_code: transactionCode.trim(),
        renewal_type: renewalType,
        renewal_athlete_id: athlete.id,
        renewal_triggered: true,
        renewal_triggered_at: new Date().toISOString(),
        notes: `Renouvellement automatique via ${operatorConfig.label} — Athlète: ${athlete.name} (${athlete.licenseNo})`,
        created_by: user?.id ?? null,
      };

      const { data: feeData, error: feeError } = await supabase
        .from('participation_fees')
        .insert(feePayload)
        .select('id')
        .single();

      if (feeError) throw new Error(feeError.message);

      // 2. Write mobile money audit trail
      await supabase.from('mobile_money_audit_trail').insert({
        payment_type: 'athlete_renewal',
        payment_id: feeData.id,
        operator,
        phone_number: phone.trim(),
        transaction_code: transactionCode.trim(),
        amount: feeConfig.amount,
        currency: 'FCFA',
        validation_status: 'validated',
        validated_by: user?.id ?? null,
        validated_at: new Date().toISOString(),
        notes: `Renouvellement ${feeConfig.label} — ${athlete.name}`,
        created_by: user?.id ?? null,
      });

      // 3. Auto-trigger renewal: update athlete license/insurance status
      const today = new Date();
      const nextYear = new Date(today);
      nextYear.setFullYear(nextYear.getFullYear() + 1);
      const nextYearStr = nextYear.toISOString().split('T')[0];

      const athleteUpdate: Record<string, unknown> = { status: 'actif' };

      if (renewalType === 'licence' || renewalType === 'licence_assurance') {
        athleteUpdate.license_status = 'active';
        athleteUpdate.license_expiry_date = nextYearStr;
      }
      if (renewalType === 'assurance' || renewalType === 'licence_assurance') {
        athleteUpdate.insurance_valid = true;
        athleteUpdate.insurance_expiry_date = nextYearStr;
      }

      const { error: athleteError } = await supabase
        .from('athletes')
        .update(athleteUpdate)
        .eq('id', athlete.id);

      if (athleteError) throw new Error(athleteError.message);

      setStep('success');
      onRenewed();
    } catch (err: any) {
      addToast({ type: 'error', message: err.message ?? 'Erreur lors du renouvellement.' });
      setProcessing(false);
    }
  }

  const inputCls = (field: string) =>
    `w-full px-3 py-2.5 rounded-xl border text-sm text-gray-800 focus:outline-none focus:ring-2 transition-all bg-white ${
      errors[field] ? 'border-red-400 focus:border-red-400 focus:ring-red-100' : 'border-gray-200 focus:border-blue-400 focus:ring-blue-100'
    }`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/60 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg flex flex-col overflow-hidden">

        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-100 bg-gradient-to-r from-orange-50 to-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-orange-100">
              <Smartphone size={18} className="text-orange-600" />
            </div>
            <div>
              <h2 className="text-base font-bold text-gray-900">Renouvellement via Mobile Money</h2>
              <p className="text-xs text-gray-400 mt-0.5">{athlete.name} — {athlete.licenseNo}</p>
            </div>
          </div>
          {step !== 'success' && (
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 transition-colors">
              <X size={18} />
            </button>
          )}
        </div>

        {/* Step: Form */}
        {step === 'form' && (
          <>
            <div className="px-6 py-5 space-y-5 overflow-y-auto">

              {/* Renewal type */}
              <div>
                <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-3">Type de renouvellement</label>
                <div className="space-y-2">
                  {(Object.entries(RENEWAL_FEES) as [RenewalType, typeof RENEWAL_FEES[RenewalType]][]).map(([type, cfg]) => (
                    <button
                      key={type}
                      onClick={() => setRenewalType(type)}
                      className={`w-full flex items-center justify-between p-3.5 rounded-xl border-2 text-left transition-all ${
                        renewalType === type
                          ? 'border-orange-400 bg-orange-50' :'border-gray-200 bg-white hover:bg-gray-50'
                      }`}
                    >
                      <div>
                        <p className={`text-sm font-semibold ${renewalType === type ? 'text-orange-800' : 'text-gray-800'}`}>{cfg.label}</p>
                        <p className="text-xs text-gray-400 mt-0.5">{cfg.description}</p>
                      </div>
                      <div className="text-right shrink-0 ml-3">
                        <p className={`text-base font-extrabold ${renewalType === type ? 'text-orange-700' : 'text-gray-700'}`}>
                          {formatCurrencyXOF(cfg.amount)}
                        </p>
                        {renewalType === type && <CheckCircle2 size={14} className="text-orange-500 ml-auto mt-0.5" />}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Operator selection */}
              <div>
                <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-3">Opérateur Mobile Money</label>
                <div className="grid grid-cols-3 gap-2">
                  {MM_OPERATORS.map(op => (
                    <button
                      key={op.value}
                      onClick={() => setOperator(op.value)}
                      className={`flex flex-col items-center gap-1.5 p-3 rounded-xl border-2 transition-all ${
                        operator === op.value
                          ? `${op.bg} ${op.border} border-2`
                          : 'border-gray-200 bg-white hover:bg-gray-50'
                      }`}
                    >
                      <span className="text-xl">{op.icon}</span>
                      <span className={`text-xs font-semibold ${operator === op.value ? op.color : 'text-gray-600'}`}>{op.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Payment fields */}
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                    Numéro de téléphone <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={e => { setPhone(e.target.value); setErrors(er => ({ ...er, phone: '' })); }}
                    placeholder="Ex: +225 07 XX XX XX XX"
                    className={inputCls('phone')}
                  />
                  {errors.phone && <p className="text-xs text-red-600 mt-1">{errors.phone}</p>}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                    Code / Référence de transaction <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={transactionCode}
                    onChange={e => { setTransactionCode(e.target.value); setErrors(er => ({ ...er, transactionCode: '' })); }}
                    placeholder="Ex: OM2026XXXXXXXX"
                    className={inputCls('transactionCode')}
                  />
                  {errors.transactionCode && <p className="text-xs text-red-600 mt-1">{errors.transactionCode}</p>}
                  <p className="text-xs text-gray-400 mt-1">Le code de confirmation reçu par SMS après le paiement.</p>
                </div>
              </div>

              {/* Summary box */}
              <div className={`p-4 rounded-xl border ${operatorConfig.border} ${operatorConfig.bg}`}>
                <p className={`text-xs font-bold uppercase tracking-wider mb-2 ${operatorConfig.color}`}>Récapitulatif du paiement</p>
                <div className="space-y-1.5 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-500">Athlète</span>
                    <span className="font-semibold text-gray-800">{athlete.name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500">Type</span>
                    <span className="font-semibold text-gray-800">{feeConfig.label}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500">Opérateur</span>
                    <span className={`font-semibold ${operatorConfig.color}`}>{operatorConfig.label}</span>
                  </div>
                  <div className="flex justify-between border-t border-gray-200 pt-1.5 mt-1.5">
                    <span className="font-bold text-gray-700">Montant</span>
                    <span className={`font-extrabold text-base ${operatorConfig.color}`}>{formatCurrencyXOF(feeConfig.amount)}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-gray-100 flex items-center justify-end gap-3 shrink-0">
              <button onClick={onClose} className="px-4 py-2 rounded-lg border border-gray-200 text-gray-600 text-sm font-medium hover:bg-gray-50 transition-all">
                Annuler
              </button>
              <button onClick={handleConfirm} className="flex items-center gap-2 px-5 py-2 rounded-lg bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 transition-all active:scale-95">
                <CreditCard size={14} />
                Valider le paiement
              </button>
            </div>
          </>
        )}

        {/* Step: Confirm */}
        {step === 'confirm' && (
          <>
            <div className="px-6 py-5 space-y-4">
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3">
                <AlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-amber-800">Confirmer le renouvellement</p>
                  <p className="text-xs text-amber-700 mt-1">
                    Cette action va valider le paiement et déclencher automatiquement le renouvellement de la licence/assurance pour 1 an.
                  </p>
                </div>
              </div>

              <div className="bg-gray-50 rounded-xl p-4 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-gray-500">Athlète</span>
                  <span className="font-semibold text-gray-900">{athlete.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Licence N°</span>
                  <span className="font-mono font-semibold text-gray-900">{athlete.licenseNo}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Renouvellement</span>
                  <span className="font-semibold text-gray-900">{feeConfig.label}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Opérateur</span>
                  <span className={`font-semibold ${operatorConfig.color}`}>{operatorConfig.label}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Téléphone</span>
                  <span className="font-semibold text-gray-900">{phone}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Code transaction</span>
                  <span className="font-mono font-semibold text-gray-900">{transactionCode}</span>
                </div>
                <div className="flex justify-between border-t border-gray-200 pt-2 mt-1">
                  <span className="font-bold text-gray-700">Montant payé</span>
                  <span className="font-extrabold text-base text-green-700">{formatCurrencyXOF(feeConfig.amount)}</span>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-green-50 border border-green-200 flex items-start gap-2">
                <RotateCw size={14} className="text-green-600 shrink-0 mt-0.5" />
                <p className="text-xs text-green-700">
                  <span className="font-semibold">Déclenchement automatique :</span> La licence et/ou l&apos;assurance seront renouvelées pour 1 an à partir d&apos;aujourd&apos;hui.
                </p>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-gray-100 flex items-center justify-end gap-3 shrink-0">
              <button onClick={() => setStep('form')} disabled={processing} className="px-4 py-2 rounded-lg border border-gray-200 text-gray-600 text-sm font-medium hover:bg-gray-50 transition-all disabled:opacity-50">
                Retour
              </button>
              <button onClick={handleSubmit} disabled={processing} className="flex items-center gap-2 px-5 py-2 rounded-lg bg-green-600 text-white text-sm font-semibold hover:bg-green-700 transition-all active:scale-95 disabled:opacity-60">
                {processing && <Clock size={13} className="animate-spin" />}
                <CheckCircle2 size={14} />
                Confirmer et renouveler
              </button>
            </div>
          </>
        )}

        {/* Step: Success */}
        {step === 'success' && (
          <div className="px-6 py-8 flex flex-col items-center text-center gap-4">
            <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center">
              <CheckCircle2 size={32} className="text-green-600" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-gray-900">Renouvellement effectué !</h3>
              <p className="text-sm text-gray-500 mt-1">
                Le paiement {operatorConfig.label} a été enregistré et le renouvellement déclenché automatiquement.
              </p>
            </div>
            <div className="w-full bg-gray-50 rounded-xl p-4 text-sm space-y-1.5">
              <div className="flex justify-between">
                <span className="text-gray-500">Athlète</span>
                <span className="font-semibold text-gray-900">{athlete.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Type</span>
                <span className="font-semibold text-gray-900">{feeConfig.label}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Valide jusqu&apos;au</span>
                <span className="font-semibold text-green-700">
                  {new Date(new Date().setFullYear(new Date().getFullYear() + 1)).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}
                </span>
              </div>
            </div>
            <button onClick={onClose} className="w-full px-5 py-2.5 rounded-xl bg-gray-900 text-white text-sm font-semibold hover:bg-gray-800 transition-all">
              Fermer
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function FederationAthleteManagementPage() {
  const supabase = createClient();
  const { user, role: authRole, isSuperAdmin } = useAuth();
  const { toasts, addToast, removeToast } = useToast();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['federation', 'ligue']);
  const canCreateOfficialAthlete = isSuperAdmin || authRole === 'federation';

  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [beltFilter, setBeltFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [licenseFilter, setLicenseFilter] = useState<string>('all');
  const [insuranceFilter, setInsuranceFilter] = useState<string>('all');
  const [clubFilter, setClubFilter] = useState('');
  const [ligueFilter, setLigueFilter] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  const [modalMode, setModalMode] = useState<ModalMode>(null);
  const [selectedAthlete, setSelectedAthlete] = useState<Athlete | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<Athlete | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Bulk selection
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const loadAthletes = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.from('athletes').select('*').order('created_at', { ascending: false });
    if (!error && data) {
      setAthletes(data.map((r: any) => ({
        id: r.id,
        name: r.name,
        licenseNo: r.license_no ?? '',
        club: r.club ?? '',
        ligue: r.ligue ?? '',
        belt: (r.belt ?? 'blanche') as BeltId,
        status: (r.status ?? 'actif') as AthleteStatus,
        age: r.age ?? 0,
        gender: r.gender ?? 'H',
        coach: r.coach ?? '',
        phone: r.phone ?? '',
        weight: r.weight ?? '',
        category: r.category ?? '',
        createdAt: r.created_at,
        licenseStatus: (r.license_status ?? 'active') as LicenseStatus,
        licenseExpiryDate: r.license_expiry_date ?? null,
        insuranceValid: r.insurance_valid ?? true,
        insuranceExpiryDate: r.insurance_expiry_date ?? null,
        insuranceProvider: r.insurance_provider ?? null,
        federationNotes: r.federation_notes ?? null,
      })));
    }
    setLoading(false);
  }, [supabase]);

  useEffect(() => { loadAthletes(); }, [loadAthletes]);
  useRealtimeSync('athletes', loadAthletes);

  async function handleDelete() {
    if (!deleteConfirm) return;
    setDeleting(true);
    const { error } = await supabase.from('athletes').delete().eq('id', deleteConfirm.id);
    setDeleting(false);
    if (error) {
      addToast({ type: 'error', message: error.message });
    } else {
      addToast({ type: 'success', message: 'Athlète supprimé.' });
      setDeleteConfirm(null);
      loadAthletes();
    }
  }

  // Filtered athletes
  const filteredAthletes = useMemo(() => athletes.filter(a => {
    const matchSearch = !search || a.name.toLowerCase().includes(search.toLowerCase()) || a.licenseNo.toLowerCase().includes(search.toLowerCase()) || a.club.toLowerCase().includes(search.toLowerCase());
    const matchBelt = beltFilter === 'all' || a.belt === beltFilter;
    const matchStatus = statusFilter === 'all' || a.status === statusFilter;
    const matchLicense = licenseFilter === 'all' || a.licenseStatus === licenseFilter;
    const matchInsurance = insuranceFilter === 'all' || (insuranceFilter === 'valid' ? a.insuranceValid : !a.insuranceValid);
    const matchClub = !clubFilter || a.club.toLowerCase().includes(clubFilter.toLowerCase());
    const matchLigue = !ligueFilter || a.ligue.toLowerCase().includes(ligueFilter.toLowerCase());
    return matchSearch && matchBelt && matchStatus && matchLicense && matchInsurance && matchClub && matchLigue;
  }), [athletes, search, beltFilter, statusFilter, licenseFilter, insuranceFilter, clubFilter, ligueFilter]);

  // Stats
  const stats = useMemo(() => ({
    total: athletes.length,
    active: athletes.filter(a => a.status === 'actif').length,
    licenseExpired: athletes.filter(a => a.licenseStatus === 'expired').length,
    insuranceInvalid: athletes.filter(a => !a.insuranceValid).length,
    expiringSoon: athletes.filter(a => {
      const d = daysUntil(a.licenseExpiryDate);
      return d !== null && d >= 0 && d <= 30;
    }).length,
    uniqueClubs: new Set(athletes.map(a => a.club).filter(Boolean)).size,
  }), [athletes]);

  // Bulk selection helpers
  const allFilteredSelected = filteredAthletes.length > 0 && filteredAthletes.every(a => selectedIds.has(a.id));
  const someSelected = selectedIds.size > 0;

  function toggleSelectAll() {
    if (allFilteredSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredAthletes.map(a => a.id)));
    }
  }

  function toggleSelect(id: string) {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function exportCSV() {
    const rows = filteredAthletes.map(a => [
      a.licenseNo, a.name, a.gender, a.age, a.club, a.ligue,
      beltConfig[a.belt].label, a.category, a.coach, a.phone, a.status,
      licenseConfig[a.licenseStatus].label, formatDate(a.licenseExpiryDate),
      a.insuranceValid ? 'Valide' : 'Invalide', formatDate(a.insuranceExpiryDate), a.insuranceProvider ?? '',
    ]);
    const header = ['Licence', 'Nom', 'Genre', 'Âge', 'Club', 'Ligue', 'Ceinture', 'Catégorie', 'Coach', 'Téléphone', 'Statut', 'Statut Licence', 'Expiration Licence', 'Assurance', 'Expiration Assurance', 'Assureur'];
    const csv = [header, ...rows].map(r => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `athletes_federation_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const activeFilterCount = [
    beltFilter !== 'all', statusFilter !== 'all', licenseFilter !== 'all',
    insuranceFilter !== 'all', !!clubFilter, !!ligueFilter,
  ].filter(Boolean).length;

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <Clock size={24} className="animate-spin text-blue-500" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <div className="p-2.5 rounded-xl bg-blue-100">
                <Users size={20} className="text-blue-600" />
              </div>
              <h1 className="text-2xl font-extrabold text-gray-900">Gestion des Athlètes — Fédération</h1>
            </div>
            <p className="text-sm text-gray-400 ml-12">Licences, assurances, grades, clubs et contrôle en masse</p>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${loading ? 'bg-blue-50 text-blue-600' : 'bg-green-50 text-green-700'}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${loading ? 'bg-blue-400 animate-pulse' : 'bg-green-500'}`} />
              {loading ? 'Chargement…' : 'Temps réel actif'}
            </span>
            <button onClick={exportCSV} className="flex items-center gap-2 px-4 py-2 rounded-xl border border-gray-200 text-gray-600 text-sm font-medium hover:bg-white transition-all">
              <Download size={15} /> Exporter CSV
            </button>
            {canCreateOfficialAthlete && (
              <button onClick={() => { setSelectedAthlete(null); setModalMode('create'); }}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-all active:scale-95">
                <Plus size={15} /> Nouvel athlète
              </button>
            )}
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
          {[
            { label: 'Total', value: stats.total, icon: Users, color: 'text-blue-600', bg: 'bg-blue-50' },
            { label: 'Actifs', value: stats.active, icon: CheckCircle2, color: 'text-green-600', bg: 'bg-green-50' },
            { label: 'Licences expirées', value: stats.licenseExpired, icon: ShieldX, color: 'text-red-600', bg: 'bg-red-50', alert: stats.licenseExpired > 0 },
            { label: 'Assurances invalides', value: stats.insuranceInvalid, icon: ShieldAlert, color: 'text-orange-600', bg: 'bg-orange-50', alert: stats.insuranceInvalid > 0 },
            { label: 'Expirent bientôt', value: stats.expiringSoon, icon: AlertTriangle, color: 'text-amber-600', bg: 'bg-amber-50', alert: stats.expiringSoon > 0 },
            { label: 'Clubs affiliés', value: stats.uniqueClubs, icon: Building2, color: 'text-purple-600', bg: 'bg-purple-50' },
          ].map(kpi => {
            const Icon = kpi.icon;
            return (
              <div key={kpi.label} className={`bg-white rounded-2xl p-4 shadow-sm border ${(kpi as any).alert ? 'border-red-100' : 'border-gray-100'} flex items-center gap-3`}>
                <div className={`p-2.5 rounded-xl ${kpi.bg} shrink-0`}>
                  <Icon size={16} className={kpi.color} />
                </div>
                <div className="min-w-0">
                  <p className={`text-xl font-extrabold ${(kpi as any).alert && kpi.value > 0 ? kpi.color : 'text-gray-900'}`}>{kpi.value}</p>
                  <p className="text-xs text-gray-400 truncate">{kpi.label}</p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Search & Filters Bar */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4 mb-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Rechercher par nom, licence, club…"
                className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-gray-200 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-400 bg-gray-50"
              />
              {search && (
                <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                  <X size={14} />
                </button>
              )}
            </div>
            <button
              onClick={() => setShowFilters(v => !v)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-medium transition-all ${showFilters ? 'bg-blue-50 border-blue-200 text-blue-700' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}
            >
              <SlidersHorizontal size={15} />
              Filtres
              {activeFilterCount > 0 && (
                <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center">{activeFilterCount}</span>
              )}
              <ChevronDown size={14} className={`transition-transform ${showFilters ? 'rotate-180' : ''}`} />
            </button>
            <button onClick={() => loadAthletes()} className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-gray-200 text-gray-600 text-sm font-medium hover:bg-gray-50 transition-all">
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>

          {/* Expanded Filters */}
          {showFilters && (
            <div className="mt-4 pt-4 border-t border-gray-100 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1.5">Statut athlète</label>
                <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-100 bg-gray-50">
                  <option value="all">Tous</option>
                  <option value="actif">Actif</option>
                  <option value="inactif">Inactif</option>
                  <option value="suspendu">Suspendu</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1.5">Statut licence</label>
                <select value={licenseFilter} onChange={e => setLicenseFilter(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-100 bg-gray-50">
                  <option value="all">Toutes</option>
                  <option value="active">Active</option>
                  <option value="expired">Expirée</option>
                  <option value="suspended">Suspendue</option>
                  <option value="pending">En attente</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1.5">Assurance</label>
                <select value={insuranceFilter} onChange={e => setInsuranceFilter(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-100 bg-gray-50">
                  <option value="all">Toutes</option>
                  <option value="valid">Valide</option>
                  <option value="invalid">Invalide</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1.5">Grade</label>
                <select value={beltFilter} onChange={e => setBeltFilter(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-100 bg-gray-50">
                  <option value="all">Tous</option>
                  {BELT_IDS.map(b => <option key={b} value={b}>{beltConfig[b].label}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1.5">Club</label>
                <input type="text" value={clubFilter} onChange={e => setClubFilter(e.target.value)} placeholder="Filtrer par club…" className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-100 bg-gray-50" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-500 mb-1.5">Ligue</label>
                <input type="text" value={ligueFilter} onChange={e => setLigueFilter(e.target.value)} placeholder="Filtrer par ligue…" className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-100 bg-gray-50" />
              </div>
              {activeFilterCount > 0 && (
                <div className="col-span-full flex justify-end">
                  <button onClick={() => { setBeltFilter('all'); setStatusFilter('all'); setLicenseFilter('all'); setInsuranceFilter('all'); setClubFilter(''); setLigueFilter(''); }}
                    className="flex items-center gap-1.5 text-xs text-red-600 hover:text-red-700 font-medium">
                    <X size={12} /> Réinitialiser les filtres
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Bulk Action Bar */}
        {someSelected && (
          <div className="bg-blue-600 rounded-2xl px-5 py-3 mb-4 flex items-center justify-between gap-4 shadow-lg">
            <div className="flex items-center gap-3">
              <CheckSquare size={18} className="text-white" />
              <span className="text-white text-sm font-semibold">{selectedIds.size} athlète(s) sélectionné(s)</span>
            </div>
            <div className="flex items-center gap-3">
              <button onClick={() => setModalMode('bulk_action')}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white text-blue-700 text-sm font-semibold hover:bg-blue-50 transition-all">
                <ClipboardList size={14} /> Action en masse
              </button>
              <button onClick={() => setSelectedIds(new Set())} className="p-2 rounded-xl hover:bg-blue-500 text-white transition-all">
                <X size={16} />
              </button>
            </div>
          </div>
        )}

        {/* Athletes Table */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          {/* Table Header */}
          <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <button onClick={toggleSelectAll} className="p-1 rounded text-gray-400 hover:text-gray-600 transition-colors">
                {allFilteredSelected ? <CheckSquare size={16} className="text-blue-600" /> : someSelected ? <Minus size={16} className="text-blue-400" /> : <Square size={16} />}
              </button>
              <span className="text-sm font-semibold text-gray-700">
                {filteredAthletes.length} athlète{filteredAthletes.length !== 1 ? 's' : ''}
                {filteredAthletes.length !== athletes.length && <span className="text-gray-400 font-normal"> sur {athletes.length}</span>}
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs text-gray-400">
              <TrendingUp size={13} />
              <span>Trié par date d&apos;inscription</span>
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-16">
              <Clock size={24} className="animate-spin text-blue-400" />
            </div>
          ) : filteredAthletes.length === 0 ? (
            <div className="text-center py-16">
              <Users size={40} className="text-gray-200 mx-auto mb-3" />
              <p className="text-sm text-gray-400">Aucun athlète trouvé</p>
              {activeFilterCount > 0 && <p className="text-xs text-gray-300 mt-1">Essayez de modifier vos filtres</p>}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-100">
                    <th className="w-10 px-4 py-3"></th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Athlète</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Grade</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Club / Ligue</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Licence</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Assurance</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Statut</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {filteredAthletes.map(athlete => {
                    const isSelected = selectedIds.has(athlete.id);
                    const licDays = daysUntil(athlete.licenseExpiryDate);
                    const insDays = daysUntil(athlete.insuranceExpiryDate);
                    const hasAlert = athlete.licenseStatus === 'expired' || !athlete.insuranceValid ||
                      (licDays !== null && licDays >= 0 && licDays <= 30) ||
                      (insDays !== null && insDays >= 0 && insDays <= 30);

                    return (
                      <tr key={athlete.id} className={`hover:bg-gray-50 transition-colors ${isSelected ? 'bg-blue-50' : ''} ${hasAlert ? 'border-l-2 border-l-amber-400' : ''}`}>
                        {/* Checkbox */}
                        <td className="px-4 py-3">
                          <button onClick={() => toggleSelect(athlete.id)} className="p-0.5 rounded text-gray-400 hover:text-blue-600 transition-colors">
                            {isSelected ? <CheckSquare size={15} className="text-blue-600" /> : <Square size={15} />}
                          </button>
                        </td>

                        {/* Athlete */}
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <EntityVisual kind="athlete" name={athlete.name} className="h-9 w-9 shrink-0" shape="square" />
                            <div>
                              <p className="text-sm font-semibold text-gray-900">{athlete.name}</p>
                              <p className="text-xs text-gray-400 font-mono">{athlete.licenseNo || '—'}</p>
                            </div>
                          </div>
                        </td>

                        {/* Grade */}
                        <td className="px-4 py-3">
                          <BeltBadge belt={athlete.belt} />
                        </td>

                        {/* Club / Ligue */}
                        <td className="px-4 py-3">
                          <div>
                            <p className="text-sm font-medium text-gray-800">{athlete.club || '—'}</p>
                            {athlete.ligue && <p className="text-xs text-gray-400 mt-0.5">{athlete.ligue}</p>}
                          </div>
                        </td>

                        {/* License */}
                        <td className="px-4 py-3">
                          <div className="space-y-1">
                            <LicenseBadge status={athlete.licenseStatus} />
                            {athlete.licenseExpiryDate && (
                              <p className={`text-xs ${licDays !== null && licDays < 0 ? 'text-red-500' : licDays !== null && licDays <= 30 ? 'text-amber-500' : 'text-gray-400'}`}>
                                {formatDate(athlete.licenseExpiryDate)}
                              </p>
                            )}
                          </div>
                        </td>

                        {/* Insurance */}
                        <td className="px-4 py-3">
                          <div className="space-y-1">
                            <InsuranceBadge valid={athlete.insuranceValid} expiryDate={athlete.insuranceExpiryDate} />
                            {athlete.insuranceProvider && (
                              <p className="text-xs text-gray-400">{athlete.insuranceProvider}</p>
                            )}
                          </div>
                        </td>

                        {/* Status */}
                        <td className="px-4 py-3">
                          {(() => {
                            const cfg = statusConfig[athlete.status];
                            const Icon = cfg.icon;
                            return (
                              <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${cfg.bg} ${cfg.color}`}>
                                <Icon size={11} />{cfg.label}
                              </span>
                            );
                          })()}
                        </td>

                        {/* Actions */}
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <button onClick={() => { setSelectedAthlete(athlete); setModalMode('view'); }}
                              className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors" title="Voir le profil">
                              <Eye size={14} />
                            </button>
                            <button onClick={() => { setSelectedAthlete(athlete); setModalMode('edit'); }}
                              className="p-1.5 rounded-lg hover:bg-blue-50 text-gray-400 hover:text-blue-600 transition-colors" title="Modifier">
                              <Pencil size={14} />
                            </button>
                            <button onClick={() => setDeleteConfirm(athlete)}
                              className="p-1.5 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-600 transition-colors" title="Supprimer">
                              <Trash2 size={14} />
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
      </div>

      {/* Modals */}
      {(modalMode === 'create' || modalMode === 'edit') && (
        <AthleteFormModal
          mode={modalMode}
          athlete={selectedAthlete}
          onClose={() => { setModalMode(null); setSelectedAthlete(null); }}
          onSaved={loadAthletes}
        />
      )}

      {modalMode === 'view' && selectedAthlete && (
        <AthleteDetailModal
          athlete={selectedAthlete}
          onClose={() => { setModalMode(null); setSelectedAthlete(null); }}
          onEdit={() => setModalMode('edit')}
          onDelete={() => { setModalMode(null); setDeleteConfirm(selectedAthlete); }}
          onRenew={() => setModalMode('renewal')}
        />
      )}

      {modalMode === 'renewal' && selectedAthlete && (
        <RenewalPaymentModal
          athlete={selectedAthlete}
          onClose={() => { setModalMode('view'); }}
          onRenewed={() => { loadAthletes(); }}
          addToast={addToast}
        />
      )}

      {modalMode === 'bulk_action' && (
        <BulkActionModal
          selectedIds={Array.from(selectedIds)}
          athletes={athletes}
          onClose={() => setModalMode(null)}
          onDone={() => { setSelectedIds(new Set()); loadAthletes(); }}
        />
      )}

      {/* Delete Confirm */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2.5 rounded-xl bg-red-100">
                <AlertTriangle size={20} className="text-red-600" />
              </div>
              <div>
                <h3 className="text-base font-bold text-gray-900">Confirmer la suppression</h3>
                <p className="text-xs text-gray-400 mt-0.5">Cette action est irréversible</p>
              </div>
            </div>
            <p className="text-sm text-gray-600 mb-6">
              Supprimer définitivement <span className="font-semibold text-gray-900">{deleteConfirm.name}</span> ?
            </p>
            <div className="flex items-center justify-end gap-3">
              <button onClick={() => setDeleteConfirm(null)} disabled={deleting} className="px-4 py-2 rounded-lg border border-gray-200 text-gray-600 text-sm font-medium hover:bg-gray-50 transition-all disabled:opacity-50">
                Annuler
              </button>
              <button onClick={handleDelete} disabled={deleting} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-semibold hover:bg-red-700 transition-all disabled:opacity-60">
                {deleting && <Clock size={13} className="animate-spin" />}
                <Trash2 size={14} /> Supprimer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
