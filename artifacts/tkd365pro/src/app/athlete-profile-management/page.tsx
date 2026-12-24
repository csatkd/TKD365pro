'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { uppercasePersonName } from '@/lib/normalizePersonName';
import EntityVisual from '@/components/EntityVisual';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { issueNextOfficialLicenseNumber } from '@/lib/officialLicense';
import { Users, UserPlus, Search, X, Edit2, Trash2, Filter, ChevronDown, ChevronUp, CheckCircle2, Clock, AlertCircle, Shield, Award, Building2, RefreshCw, Loader2, Hash, BadgeCheck, Wifi, WifiOff, Plus, Save, RotateCcw,  } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type BeltId = 'blanche' | 'jaune' | 'orange' | 'verte' | 'bleue' | 'rouge' | '1dan' | '2dan' | '3dan' | '4dan' | '5dan' | '6dan';
type AthleteStatus = 'actif' | 'inactif' | 'suspendu';

interface Athlete {
  id: string;
  name: string;
  license_no: string;
  club: string;
  ligue: string;
  belt: BeltId;
  status: AthleteStatus;
  age: number;
  gender: string;
  weight: string;
  category: string;
  coach: string;
  phone: string;
  email: string;
  join_date: string;
  national_id: string;
  federation_notes: string | null;
  license_status: string;
  license_expiry_date: string | null;
  created_at: string;
  updated_at: string;
}

interface Club {
  id: string;
  name: string;
  city: string;
}

interface CredentialTemplate {
  id: string;
  name: string;
  template_type: string;
  description: string | null;
}

interface GeneratedCredential {
  id: string;
  template_id: string;
  recipient_name: string;
  issued_at: string;
  status: string;
  credential_templates?: { name: string; template_type: string };
}

interface BeltHistoryEntry {
  id: string;
  belt: string;
  exam_date: string;
  notes: string | null;
  created_at: string;
}

interface AthleteFormData {
  name: string;
  license_no: string;
  club: string;
  ligue: string;
  belt: BeltId;
  status: AthleteStatus;
  age: string;
  gender: string;
  weight: string;
  category: string;
  coach: string;
  phone: string;
  email: string;
  join_date: string;
  national_id: string;
  federation_notes: string;
  license_status: string;
  license_expiry_date: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const BELT_CONFIG: Record<BeltId, { label: string; bg: string; text: string; dot: string; border: string }> = {
  blanche:  { label: 'Blanche',  bg: 'bg-slate-100',  text: 'text-slate-700', dot: 'bg-white border border-slate-300', border: 'border-slate-300' },
  jaune:    { label: 'Jaune',    bg: 'bg-yellow-100', text: 'text-yellow-800', dot: 'bg-yellow-400', border: 'border-yellow-300' },
  orange:   { label: 'Orange',   bg: 'bg-orange-100', text: 'text-orange-800', dot: 'bg-orange-500', border: 'border-orange-300' },
  verte:    { label: 'Verte',    bg: 'bg-green-100',  text: 'text-green-800',  dot: 'bg-green-500', border: 'border-green-300' },
  bleue:    { label: 'Bleue',    bg: 'bg-blue-100',   text: 'text-blue-800',   dot: 'bg-blue-500', border: 'border-blue-300' },
  rouge:    { label: 'Rouge',    bg: 'bg-red-100',    text: 'text-red-800',    dot: 'bg-red-500', border: 'border-red-300' },
  '1dan':   { label: '1er Dan',  bg: 'bg-slate-800',  text: 'text-white',      dot: 'bg-slate-900', border: 'border-slate-600' },
  '2dan':   { label: '2e Dan',   bg: 'bg-slate-800',  text: 'text-white',      dot: 'bg-slate-900', border: 'border-slate-600' },
  '3dan':   { label: '3e Dan',   bg: 'bg-slate-800',  text: 'text-white',      dot: 'bg-slate-900', border: 'border-slate-600' },
  '4dan':   { label: '4e Dan',   bg: 'bg-slate-900',  text: 'text-yellow-300', dot: 'bg-yellow-400', border: 'border-yellow-500' },
  '5dan':   { label: '5e Dan',   bg: 'bg-slate-900',  text: 'text-yellow-300', dot: 'bg-yellow-400', border: 'border-yellow-500' },
  '6dan':   { label: '6e Dan',   bg: 'bg-slate-900',  text: 'text-yellow-300', dot: 'bg-yellow-400', border: 'border-yellow-500' },
};

const BELT_OPTIONS: BeltId[] = ['blanche','jaune','orange','verte','bleue','rouge','1dan','2dan','3dan','4dan','5dan','6dan'];

const STATUS_CONFIG: Record<AthleteStatus, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  actif:    { label: 'Actif',    color: 'text-green-700', bg: 'bg-green-50 border border-green-200', icon: CheckCircle2 },
  inactif:  { label: 'Inactif',  color: 'text-slate-500',  bg: 'bg-slate-50 border border-slate-200',  icon: Clock },
  suspendu: { label: 'Suspendu', color: 'text-red-700',   bg: 'bg-red-50 border border-red-200',   icon: AlertCircle },
};

const EMPTY_FORM: AthleteFormData = {
  name: '', license_no: '', club: '', ligue: '', belt: 'blanche', status: 'actif',
  age: '', gender: 'H', weight: '', category: '', coach: '', phone: '', email: '',
  join_date: '', national_id: '', federation_notes: '', license_status: 'active',
  license_expiry_date: '',
};

const CREDENTIAL_TYPE_CONFIG: Record<string, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  accreditation: { label: 'Accréditation', color: 'text-purple-700', bg: 'bg-purple-50 border-purple-200', icon: Shield },
  badge:         { label: 'Badge',         color: 'text-blue-700',   bg: 'bg-blue-50 border-blue-200',   icon: BadgeCheck },
  certificate:   { label: 'Certificat',    color: 'text-amber-700',  bg: 'bg-amber-50 border-amber-200',  icon: Award },
};

// ─── Athlete Form Modal ───────────────────────────────────────────────────────

interface AthleteFormModalProps {
  editAthlete?: Athlete | null;
  clubs: Club[];
  onClose: () => void;
  onSuccess: () => void;
}

function AthleteFormModal({ editAthlete, clubs, onClose, onSuccess }: AthleteFormModalProps) {
  const supabase = createClient();
  const { addToast } = useToast();
  const { role, isSuperAdmin } = useAuth();
  const canCreateOfficialAthlete = isSuperAdmin || role === 'federation';
  const [form, setForm] = useState<AthleteFormData>(
    editAthlete ? {
      name: editAthlete.name,
      license_no: editAthlete.license_no,
      club: editAthlete.club,
      ligue: editAthlete.ligue,
      belt: editAthlete.belt,
      status: editAthlete.status,
      age: String(editAthlete.age ?? ''),
      gender: editAthlete.gender ?? 'H',
      weight: editAthlete.weight ?? '',
      category: editAthlete.category ?? '',
      coach: editAthlete.coach ?? '',
      phone: editAthlete.phone ?? '',
      email: editAthlete.email ?? '',
      join_date: editAthlete.join_date ?? '',
      national_id: editAthlete.national_id ?? '',
      federation_notes: editAthlete.federation_notes ?? '',
      license_status: editAthlete.license_status ?? 'active',
      license_expiry_date: editAthlete.license_expiry_date ?? '',
    } : EMPTY_FORM
  );
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<keyof AthleteFormData, string>>>({});

  function validate(): boolean {
    const e: Partial<Record<keyof AthleteFormData, string>> = {};
    if (!form.name.trim()) e.name = 'Nom requis';
    if (editAthlete && !form.license_no.trim()) e.license_no = 'N° licence requis';
    if (!form.club.trim()) e.club = 'Club requis';
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!validate()) return;
    setSaving(true);
    try {
      if (!editAthlete && !canCreateOfficialAthlete) {
        throw new Error('La création de nouveaux profils est réservée à la Fédération.');
      }
      const issuedLicenseNumber = editAthlete ? form.license_no.trim() : await issueNextOfficialLicenseNumber();
      const payload = {
        name: uppercasePersonName(form.name.trim()),
        license_no: issuedLicenseNumber,
        club: form.club.trim(),
        ligue: form.ligue.trim(),
        belt: form.belt,
        status: form.status,
        age: form.age ? parseInt(form.age) : 0,
        gender: form.gender,
        weight: form.weight.trim(),
        category: form.category.trim(),
        coach: uppercasePersonName(form.coach.trim()),
        phone: form.phone.trim(),
        email: form.email.trim(),
        join_date: form.join_date || null,
        national_id: form.national_id.trim(),
        federation_notes: form.federation_notes.trim() || null,
        license_status: form.license_status,
        license_expiry_date: form.license_expiry_date || null,
        updated_at: new Date().toISOString(),
      };

      if (editAthlete) {
        const { error } = await supabase.from('athletes').update(payload).eq('id', editAthlete.id);
        if (error) throw error;
        // Record belt history if belt changed
        if (editAthlete.belt !== form.belt) {
          await supabase.from('athlete_belt_history').insert({
            athlete_id: editAthlete.id,
            belt: form.belt,
            exam_date: new Date().toISOString().slice(0, 10),
            notes: `Mise à jour depuis ${BELT_CONFIG[editAthlete.belt]?.label} vers ${BELT_CONFIG[form.belt as BeltId]?.label}`,
          });
        }
        addToast('Profil athlète mis à jour', 'success');
      } else {
        const { error } = await supabase.from('athletes').insert({
          ...payload,
          license_status: 'active',
          created_at: new Date().toISOString(),
        });
        if (error) throw error;
        addToast(`Athlète enregistré. Licence ${issuedLicenseNumber} attribuée automatiquement.`, 'success');
      }
      onSuccess();
      onClose();
    } catch (err: any) {
      addToast(err.message || 'Erreur lors de la sauvegarde', 'error');
    } finally {
      setSaving(false);
    }
  }

  const field = (key: keyof AthleteFormData, label: string, type = 'text', opts?: { required?: boolean; placeholder?: string; readOnly?: boolean }) => (
    <div>
      <label className="block text-xs font-medium text-slate-600 mb-1">
        {label}{opts?.required && <span className="text-red-500 ml-0.5">*</span>}
      </label>
      <input
        type={type}
        value={form[key] as string}
        readOnly={opts?.readOnly}
        onChange={e => setForm(p => ({
          ...p,
          [key]: key === 'name' || key === 'coach' ? uppercasePersonName(e.target.value) : e.target.value,
        }))}
        placeholder={opts?.placeholder}
        className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 ${errors[key] ? 'border-red-400 bg-red-50' : 'border-slate-200 bg-white'}`}
      />
      {errors[key] && <p className="text-xs text-red-500 mt-0.5">{errors[key]}</p>}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div>
            <h2 className="text-lg font-bold text-slate-800">{editAthlete ? 'Modifier le profil' : 'Enregistrer un athlète'}</h2>
            <p className="text-xs text-slate-500 mt-0.5">Ceinture, club, discipline et informations de licence</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
          {/* Identity */}
          <section>
            <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3 flex items-center gap-1.5">
              <Users size={12} />Identité
            </h3>
            <div className="grid grid-cols-2 gap-3">
              {field('name', 'Nom complet', 'text', { required: true, placeholder: 'Ahmed Benali' })}
              {editAthlete ? (
                field('license_no', 'N° Licence', 'text', { required: true, readOnly: true })
              ) : (
                <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800">
                  Le numéro officiel sera attribué automatiquement à l’enregistrement.
                </div>
              )}
              {field('national_id', 'CIN / Passeport', 'text', { placeholder: 'AB123456' })}
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Genre</label>
                <select value={form.gender} onChange={e => setForm(p => ({ ...p, gender: e.target.value }))} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white">
                  <option value="H">Homme</option>
                  <option value="F">Femme</option>
                </select>
              </div>
              {field('age', 'Âge', 'number', { placeholder: '18' })}
              {field('weight', 'Poids (kg)', 'text', { placeholder: '68' })}
            </div>
          </section>

          {/* Belt & Club */}
          <section>
            <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3 flex items-center gap-1.5">
              <Award size={12} />Ceinture & Club
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Ceinture</label>
                <select value={form.belt} onChange={e => setForm(p => ({ ...p, belt: e.target.value as BeltId }))} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white">
                  {BELT_OPTIONS.map(b => <option key={b} value={b}>{BELT_CONFIG[b].label}</option>)}
                </select>
                {/* Belt preview */}
                <div className={`mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${BELT_CONFIG[form.belt].bg} ${BELT_CONFIG[form.belt].text}`}>
                  <span className={`w-2.5 h-2.5 rounded-full ${BELT_CONFIG[form.belt].dot}`} />
                  {BELT_CONFIG[form.belt].label}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Club <span className="text-red-500">*</span></label>
                <input
                  type="text"
                  value={form.club}
                  onChange={e => setForm(p => ({ ...p, club: e.target.value }))}
                  list="clubs-list"
                  placeholder="Club Atlas Casablanca"
                  className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 ${errors.club ? 'border-red-400 bg-red-50' : 'border-slate-200 bg-white'}`}
                />
                {errors.club && <p className="text-xs text-red-500 mt-0.5">{errors.club}</p>}
                <datalist id="clubs-list">
                  {clubs.map(c => <option key={c.id} value={c.name} />)}
                </datalist>
              </div>
              {field('ligue', 'Ligue', 'text', { placeholder: 'Ligue Casablanca' })}
              {field('category', 'Catégorie', 'text', { placeholder: 'Senior -68kg' })}
              {field('coach', 'Coach', 'text', { placeholder: 'Nom du coach' })}
              {field('join_date', 'Date d\'adhésion', 'date')}
            </div>
          </section>

          {/* Licence & Statut */}
          <section>
            <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3 flex items-center gap-1.5">
              <Shield size={12} />Licence & Statut
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Statut athlète</label>
                <select value={form.status} onChange={e => setForm(p => ({ ...p, status: e.target.value as AthleteStatus }))} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white">
                  <option value="actif">Actif</option>
                  <option value="inactif">Inactif</option>
                  <option value="suspendu">Suspendu</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Statut licence</label>
                <select value={form.license_status} onChange={e => setForm(p => ({ ...p, license_status: e.target.value }))} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white">
                  <option value="active">Active</option>
                  <option value="expired">Expirée</option>
                  <option value="suspended">Suspendue</option>
                  <option value="pending">En attente</option>
                </select>
              </div>
              {field('license_expiry_date', 'Expiration licence', 'date')}
            </div>
          </section>

          {/* Contact */}
          <section>
            <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Contact</h3>
            <div className="grid grid-cols-2 gap-3">
              {field('email', 'Email', 'email', { placeholder: 'athlete@email.com' })}
              {field('phone', 'Téléphone', 'tel', { placeholder: '+225 XX XX XX XX XX' })}
            </div>
          </section>

          {/* Notes */}
          <section>
            <label className="block text-xs font-medium text-slate-600 mb-1">Notes fédérales</label>
            <textarea
              value={form.federation_notes}
              onChange={e => setForm(p => ({ ...p, federation_notes: e.target.value }))}
              rows={2}
              placeholder="Observations, remarques fédérales..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none"
            />
          </section>
        </form>

        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-100">
          <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition-colors">Annuler</button>
          <button onClick={handleSubmit as any} disabled={saving} className="px-5 py-2 text-sm font-semibold bg-primary-600 hover:bg-primary-700 text-white rounded-lg transition-colors disabled:opacity-60 flex items-center gap-2">
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            {editAthlete ? 'Enregistrer' : 'Créer le profil'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Credential Assignment Modal ──────────────────────────────────────────────

interface CredentialModalProps {
  athlete: Athlete;
  templates: CredentialTemplate[];
  existingCredentials: GeneratedCredential[];
  onClose: () => void;
  onSuccess: () => void;
}

function CredentialModal({ athlete, templates, existingCredentials, onClose, onSuccess }: CredentialModalProps) {
  const supabase = createClient();
  const { addToast } = useToast();
  const { user } = useAuth();
  const [selectedTemplate, setSelectedTemplate] = useState('');
  const [recipientName, setRecipientName] = useState(athlete.name);
  const [assigning, setAssigning] = useState(false);
  const [revoking, setRevoking] = useState<string | null>(null);

  async function handleAssign() {
    if (!selectedTemplate) { addToast('Sélectionnez un modèle', 'error'); return; }
    setAssigning(true);
    try {
      const { error } = await supabase.from('generated_credentials').insert({
        template_id: selectedTemplate,
        recipient_id: athlete.id,
        recipient_name: recipientName.trim() || athlete.name,
        issued_at: new Date().toISOString(),
        is_revoked: false,
        created_by: user?.id ?? null,
      });
      if (error) throw error;
      addToast('Accréditation assignée avec succès', 'success');
      setSelectedTemplate('');
      onSuccess();
    } catch (err: any) {
      addToast(err.message || 'Erreur lors de l\'assignation', 'error');
    } finally {
      setAssigning(false);
    }
  }

  async function handleRevoke(credId: string) {
    setRevoking(credId);
    try {
      const { error } = await supabase.from('generated_credentials')
        .update({ is_revoked: true, revoked_at: new Date().toISOString(), revoked_by: user?.id ?? null })
        .eq('id', credId);
      if (error) throw error;
      addToast('Accréditation révoquée', 'success');
      onSuccess();
    } catch (err: any) {
      addToast(err.message || 'Erreur lors de la révocation', 'error');
    } finally {
      setRevoking(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-100 flex items-center justify-center">
              <Award size={16} className="text-amber-600" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-800">Accréditations</h2>
              <p className="text-xs text-slate-500">{athlete.name}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
          {/* Assign new credential */}
          <section>
            <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Assigner une accréditation</h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Modèle d'accréditation</label>
                <select
                  value={selectedTemplate}
                  onChange={e => setSelectedTemplate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white"
                >
                  <option value="">— Sélectionner un modèle —</option>
                  {templates.map(t => {
                    const cfg = CREDENTIAL_TYPE_CONFIG[t.template_type] ?? CREDENTIAL_TYPE_CONFIG.certificate;
                    return <option key={t.id} value={t.id}>{t.name} ({cfg.label})</option>;
                  })}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Nom du bénéficiaire</label>
                <input
                  type="text"
                  value={recipientName}
                  onChange={e => setRecipientName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>
              <button
                onClick={handleAssign}
                disabled={assigning || !selectedTemplate}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold bg-primary-600 hover:bg-primary-700 text-white rounded-lg transition-colors disabled:opacity-60"
              >
                {assigning ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                Assigner l'accréditation
              </button>
            </div>
          </section>

          {/* Existing credentials */}
          <section>
            <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
              Accréditations assignées ({existingCredentials.length})
            </h3>
            {existingCredentials.length === 0 ? (
              <div className="text-center py-6 bg-slate-50 rounded-xl">
                <Award size={28} className="text-slate-300 mx-auto mb-2" />
                <p className="text-xs text-slate-400">Aucune accréditation assignée</p>
              </div>
            ) : (
              <div className="space-y-2">
                {existingCredentials.map(cred => {
                  const tType = cred.credential_templates?.template_type ?? 'certificate';
                  const cfg = CREDENTIAL_TYPE_CONFIG[tType] ?? CREDENTIAL_TYPE_CONFIG.certificate;
                  const CfgIcon = cfg.icon;
                  const isRevoked = cred.status === 'revoked';
                  return (
                    <div key={cred.id} className={`flex items-center justify-between p-3 rounded-xl border ${isRevoked ? 'bg-slate-50 border-slate-200 opacity-60' : `${cfg.bg}`}`}>
                      <div className="flex items-center gap-2.5">
                        <CfgIcon size={15} className={cfg.color} />
                        <div>
                          <p className="text-sm font-medium text-slate-800">{cred.credential_templates?.name ?? 'Accréditation'}</p>
                          <p className="text-xs text-slate-400">
                            {new Date(cred.issued_at).toLocaleDateString('fr-FR')} · {isRevoked ? 'Révoquée' : 'Active'}
                          </p>
                        </div>
                      </div>
                      {!isRevoked && (
                        <button
                          onClick={() => handleRevoke(cred.id)}
                          disabled={revoking === cred.id}
                          className="p-1.5 rounded-lg hover:bg-red-100 text-slate-400 hover:text-red-600 transition-colors"
                          title="Révoquer"
                        >
                          {revoking === cred.id ? <Loader2 size={13} className="animate-spin" /> : <X size={13} />}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <div className="flex justify-end px-6 py-4 border-t border-slate-100">
          <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition-colors">Fermer</button>
        </div>
      </div>
    </div>
  );
}

// ─── Belt History Panel ───────────────────────────────────────────────────────

function BeltHistoryPanel({ athleteId, onClose }: { athleteId: string; onClose: () => void }) {
  const supabase = createClient();
  const [history, setHistory] = useState<BeltHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.from('athlete_belt_history')
      .select('id,belt,exam_date,notes,created_at')
      .eq('athlete_id', athleteId)
      .order('exam_date', { ascending: false })
      .then(({ data }) => {
        setHistory((data ?? []) as BeltHistoryEntry[]);
        setLoading(false);
      });
  }, [athleteId, supabase]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[80vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h2 className="text-base font-bold text-slate-800">Historique des ceintures</h2>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors">
            <X size={18} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 size={20} className="animate-spin text-primary-500" />
            </div>
          ) : history.length === 0 ? (
            <div className="text-center py-8">
              <Award size={32} className="text-slate-300 mx-auto mb-2" />
              <p className="text-sm text-slate-400">Aucun historique de ceinture</p>
            </div>
          ) : (
            <div className="relative">
              <div className="absolute left-4 top-0 bottom-0 w-0.5 bg-slate-100" />
              <div className="space-y-4">
                {history.map((entry, i) => {
                  const beltKey = entry.belt as BeltId;
                  const beltCfg = BELT_CONFIG[beltKey] ?? BELT_CONFIG.blanche;
                  return (
                    <div key={entry.id} className="relative flex items-start gap-4 pl-10">
                      <div className={`absolute left-2.5 w-3 h-3 rounded-full border-2 border-white ${beltCfg.dot} ${i === 0 ? 'ring-2 ring-primary-300' : ''}`} />
                      <div className="flex-1 bg-slate-50 rounded-xl p-3">
                        <div className="flex items-center justify-between mb-1">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${beltCfg.bg} ${beltCfg.text}`}>
                            <span className={`w-2 h-2 rounded-full ${beltCfg.dot}`} />
                            {beltCfg.label}
                          </span>
                          <span className="text-xs text-slate-400">{entry.exam_date}</span>
                        </div>
                        {entry.notes && <p className="text-xs text-slate-500 mt-1">{entry.notes}</p>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
        <div className="flex justify-end px-6 py-4 border-t border-slate-100">
          <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition-colors">Fermer</button>
        </div>
      </div>
    </div>
  );
}

// ─── Delete Confirm ───────────────────────────────────────────────────────────

function DeleteConfirm({ athlete, onClose, onConfirm, deleting }: { athlete: Athlete; onClose: () => void; onConfirm: () => void; deleting: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center">
            <Trash2 size={18} className="text-red-600" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-800">Supprimer l'athlète</h2>
            <p className="text-xs text-slate-500">Cette action est irréversible</p>
          </div>
        </div>
        <p className="text-sm text-slate-600 mb-5">
          Êtes-vous sûr de vouloir supprimer <strong>{athlete.name}</strong> ({athlete.license_no}) ?
        </p>
        <div className="flex gap-3">
          <button onClick={onClose} className="flex-1 px-4 py-2 text-sm font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors">Annuler</button>
          <button onClick={onConfirm} disabled={deleting} className="flex-1 px-4 py-2 text-sm font-semibold bg-red-600 hover:bg-red-700 text-white rounded-lg transition-colors disabled:opacity-60 flex items-center justify-center gap-2">
            {deleting && <Loader2 size={14} className="animate-spin" />}
            Supprimer
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Athlete Row ──────────────────────────────────────────────────────────────

interface AthleteRowProps {
  athlete: Athlete;
  onEdit: () => void;
  onDelete: () => void;
  onCredentials: () => void;
  onBeltHistory: () => void;
}

function AthleteRow({ athlete, onEdit, onDelete, onCredentials, onBeltHistory }: AthleteRowProps) {
  const belt = BELT_CONFIG[athlete.belt] ?? BELT_CONFIG.blanche;
  const statusCfg = STATUS_CONFIG[athlete.status] ?? STATUS_CONFIG.actif;
  const StatusIcon = statusCfg.icon;

  return (
    <tr className="hover:bg-slate-50 transition-colors group">
      <td className="px-4 py-3">
        <div className="flex items-center gap-3">
          <EntityVisual kind="athlete" name={athlete.name} className="h-8 w-8 shrink-0" shape="square" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-800 truncate">{athlete.name}</p>
            <div className="flex items-center gap-1 mt-0.5">
              <Hash size={10} className="text-slate-400" />
              <span className="text-xs text-slate-400">{athlete.license_no}</span>
            </div>
          </div>
        </div>
      </td>
      <td className="px-4 py-3">
        <button
          onClick={onBeltHistory}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer hover:opacity-80 transition-opacity ${belt.bg} ${belt.text}`}
          title="Voir l'historique des ceintures"
        >
          <span className={`w-2 h-2 rounded-full flex-shrink-0 ${belt.dot}`} />
          {belt.label}
        </button>
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-1.5">
          <Building2 size={12} className="text-slate-400 flex-shrink-0" />
          <span className="text-sm text-slate-600 truncate max-w-[140px]">{athlete.club || '—'}</span>
        </div>
      </td>
      <td className="px-4 py-3">
        <span className="text-sm text-slate-600">{athlete.category || '—'}</span>
      </td>
      <td className="px-4 py-3">
        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${statusCfg.bg} ${statusCfg.color}`}>
          <StatusIcon size={10} />
          {statusCfg.label}
        </span>
      </td>
      <td className="px-4 py-3">
        <span className={`text-xs font-medium px-2 py-0.5 rounded-full border ${
          athlete.license_status === 'active' ? 'bg-green-50 border-green-200 text-green-700' :
          athlete.license_status === 'expired' ? 'bg-red-50 border-red-200 text-red-700' :
          athlete.license_status === 'suspended'? 'bg-orange-50 border-orange-200 text-orange-700' : 'bg-amber-50 border-amber-200 text-amber-700'
        }`}>
          {athlete.license_status === 'active' ? 'Active' :
           athlete.license_status === 'expired' ? 'Expirée' :
           athlete.license_status === 'suspended' ? 'Suspendue' : 'En attente'}
        </span>
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          <button onClick={onCredentials} className="p-1.5 rounded-lg hover:bg-amber-100 text-slate-400 hover:text-amber-600 transition-colors" title="Accréditations">
            <Award size={14} />
          </button>
          <button onClick={onEdit} className="p-1.5 rounded-lg hover:bg-blue-100 text-slate-400 hover:text-blue-600 transition-colors" title="Modifier">
            <Edit2 size={14} />
          </button>
          <button onClick={onDelete} className="p-1.5 rounded-lg hover:bg-red-100 text-slate-400 hover:text-red-600 transition-colors" title="Supprimer">
            <Trash2 size={14} />
          </button>
        </div>
      </td>
    </tr>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AthleteProfileManagementPage() {
  const supabase = createClient();
  const { addToast, toasts, removeToast } = useToast();
  const { user, role, isSuperAdmin } = useAuth();
  const canCreateOfficialAthlete = isSuperAdmin || role === 'federation';

  // ── State ──
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [clubs, setClubs] = useState<Club[]>([]);
  const [credentialTemplates, setCredentialTemplates] = useState<CredentialTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [search, setSearch] = useState('');
  const [filterBelt, setFilterBelt] = useState<BeltId | ''>('');
  const [filterStatus, setFilterStatus] = useState<AthleteStatus | ''>('');
  const [filterClub, setFilterClub] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [editAthlete, setEditAthlete] = useState<Athlete | null>(null);
  const [deleteAthlete, setDeleteAthlete] = useState<Athlete | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [credentialAthlete, setCredentialAthlete] = useState<Athlete | null>(null);
  const [athleteCredentials, setAthleteCredentials] = useState<GeneratedCredential[]>([]);
  const [beltHistoryAthleteId, setBeltHistoryAthleteId] = useState<string | null>(null);

  const channelRef = useRef<any>(null);

  // ── Fetch ──
  const fetchAthletes = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('athletes')
        .select('id,name,license_no,club,ligue,belt,status,age,gender,weight,category,coach,phone,email,join_date,national_id,federation_notes,license_status,license_expiry_date,created_at,updated_at')
        .order('name', { ascending: true });
      if (error) throw error;
      setAthletes((data ?? []) as Athlete[]);
    } catch (err: any) {
      addToast(err.message || 'Erreur de chargement', 'error');
    } finally {
      setLoading(false);
    }
  }, [supabase, addToast]);

  const fetchClubs = useCallback(async () => {
    const { data } = await supabase.from('clubs').select('id,name,city').order('name');
    setClubs((data ?? []) as Club[]);
  }, [supabase]);

  const fetchCredentialTemplates = useCallback(async () => {
    const { data } = await supabase.from('credential_templates').select('id,name,template_type').order('name');
    setCredentialTemplates((data ?? []) as CredentialTemplate[]);
  }, [supabase]);

  useEffect(() => {
    fetchAthletes();
    fetchClubs();
    fetchCredentialTemplates();
  }, [fetchAthletes, fetchClubs, fetchCredentialTemplates]);

  // ── Real-time subscription ──
  useEffect(() => {
    const channel = supabase
      .channel('athlete-profile-management-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'athletes' }, () => {
        fetchAthletes();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'generated_credentials' }, () => {
        if (credentialAthlete) {
          fetchAthleteCredentials(credentialAthlete);
        }
      })
      .subscribe((status) => {
        setRealtimeConnected(status === 'SUBSCRIBED');
      });

    channelRef.current = channel;
    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, fetchAthletes, credentialAthlete]);

  // ── Fetch credentials for athlete ──
  const fetchAthleteCredentials = useCallback(async (athlete: Athlete) => {
    const { data } = await supabase
      .from('generated_credentials')
      .select('id,template_id,recipient_name,issued_at,credential_templates(name,template_type)')
      .eq('recipient_name', athlete.name)
      .order('issued_at', { ascending: false });
    setAthleteCredentials((data ?? []) as unknown as GeneratedCredential[]);
  }, [supabase]);

  function openCredentials(athlete: Athlete) {
    setCredentialAthlete(athlete);
    fetchAthleteCredentials(athlete);
  }

  // ── Delete ──
  async function handleDelete() {
    if (!deleteAthlete) return;
    setDeleting(true);
    try {
      const { error } = await supabase.from('athletes').delete().eq('id', deleteAthlete.id);
      if (error) throw error;
      addToast('Athlète supprimé', 'success');
      setDeleteAthlete(null);
    } catch (err: any) {
      addToast(err.message || 'Erreur de suppression', 'error');
    } finally {
      setDeleting(false);
    }
  }

  // ── Filtered athletes ──
  const filtered = athletes.filter(a => {
    const q = search.toLowerCase();
    const matchSearch = !q || a.name.toLowerCase().includes(q) || a.license_no.toLowerCase().includes(q) || a.club.toLowerCase().includes(q) || (a.email ?? '').toLowerCase().includes(q);
    const matchBelt = !filterBelt || a.belt === filterBelt;
    const matchStatus = !filterStatus || a.status === filterStatus;
    const matchClub = !filterClub || a.club.toLowerCase().includes(filterClub.toLowerCase());
    return matchSearch && matchBelt && matchStatus && matchClub;
  });

  // ── Stats ──
  const stats = {
    total: athletes.length,
    actif: athletes.filter(a => a.status === 'actif').length,
    dans: athletes.filter(a => ['1dan','2dan','3dan','4dan','5dan','6dan'].includes(a.belt)).length,
    licenseExpired: athletes.filter(a => a.license_status === 'expired').length,
  };

  const hasFilters = !!filterBelt || !!filterStatus || !!filterClub;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 py-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <h1 className="text-2xl font-bold text-slate-800">Gestion des Profils Athlètes</h1>
              <div className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${realtimeConnected ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'}`}>
                {realtimeConnected ? <Wifi size={10} /> : <WifiOff size={10} />}
                {realtimeConnected ? 'Temps réel' : 'Hors ligne'}
              </div>
            </div>
            <p className="text-sm text-slate-500">Enregistrement, mise à jour, ceintures, clubs et accréditations</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={fetchAthletes} className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors">
              <RefreshCw size={14} />
            </button>
            {canCreateOfficialAthlete && (
              <button onClick={() => setShowAddModal(true)} className="flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-primary-600 hover:bg-primary-700 text-white rounded-lg transition-colors">
                <UserPlus size={15} />Enregistrer un athlète
              </button>
            )}
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
          {[
            { label: 'Total athlètes', value: stats.total, color: 'text-slate-800', bg: 'bg-white', icon: Users },
            { label: 'Actifs', value: stats.actif, color: 'text-green-700', bg: 'bg-green-50', icon: CheckCircle2 },
            { label: 'Ceintures noires', value: stats.dans, color: 'text-slate-700', bg: 'bg-slate-100', icon: Award },
            { label: 'Licences expirées', value: stats.licenseExpired, color: 'text-red-700', bg: 'bg-red-50', icon: AlertCircle },
          ].map(({ label, value, color, bg, icon: Icon }) => (
            <div key={label} className={`${bg} rounded-xl border border-slate-200 p-4 flex items-center gap-3`}>
              <Icon size={20} className={color} />
              <div>
                <p className={`text-xl font-bold ${color}`}>{value}</p>
                <p className="text-xs text-slate-500">{label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Search & Filters */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 mb-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Rechercher par nom, licence, club, email..."
                className="w-full pl-9 pr-4 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
              {search && (
                <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                  <X size={14} />
                </button>
              )}
            </div>
            <button
              onClick={() => setShowFilters(p => !p)}
              className={`flex items-center gap-2 px-3 py-2 text-sm font-medium border rounded-lg transition-colors ${showFilters || hasFilters ? 'bg-primary-50 border-primary-200 text-primary-700' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
            >
              <Filter size={14} />
              Filtres
              {hasFilters && <span className="w-1.5 h-1.5 rounded-full bg-primary-500" />}
              {showFilters ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          </div>

          {showFilters && (
            <div className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Ceinture</label>
                <select value={filterBelt} onChange={e => setFilterBelt(e.target.value as BeltId | '')} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white">
                  <option value="">Toutes les ceintures</option>
                  {BELT_OPTIONS.map(b => <option key={b} value={b}>{BELT_CONFIG[b].label}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Statut</label>
                <select value={filterStatus} onChange={e => setFilterStatus(e.target.value as AthleteStatus | '')} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white">
                  <option value="">Tous les statuts</option>
                  <option value="actif">Actif</option>
                  <option value="inactif">Inactif</option>
                  <option value="suspendu">Suspendu</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Club</label>
                <input
                  type="text"
                  value={filterClub}
                  onChange={e => setFilterClub(e.target.value)}
                  placeholder="Filtrer par club..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>
              {hasFilters && (
                <div className="sm:col-span-3 flex justify-end">
                  <button onClick={() => { setFilterBelt(''); setFilterStatus(''); setFilterClub(''); }} className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-700 transition-colors">
                    <RotateCcw size={12} />Réinitialiser les filtres
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Table */}
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
            <p className="text-sm font-medium text-slate-600">
              {filtered.length} athlète{filtered.length !== 1 ? 's' : ''}
              {filtered.length !== athletes.length && <span className="text-slate-400"> (sur {athletes.length})</span>}
            </p>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 size={24} className="animate-spin text-primary-500" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-16">
              <Users size={40} className="text-slate-300 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-500">
                {athletes.length === 0 ? 'Aucun athlète enregistré' : 'Aucun résultat pour ces filtres'}
              </p>
              {athletes.length === 0 && canCreateOfficialAthlete && (
                <button onClick={() => setShowAddModal(true)} className="mt-3 flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-primary-600 text-white rounded-lg mx-auto transition-colors hover:bg-primary-700">
                  <UserPlus size={14} />Enregistrer le premier athlète
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-100">
                    <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Athlète</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Ceinture</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Club</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Catégorie</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Statut</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">Licence</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide w-28">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {filtered.map(athlete => (
                    <AthleteRow
                      key={athlete.id}
                      athlete={athlete}
                      onEdit={() => setEditAthlete(athlete)}
                      onDelete={() => setDeleteAthlete(athlete)}
                      onCredentials={() => openCredentials(athlete)}
                      onBeltHistory={() => setBeltHistoryAthleteId(athlete.id)}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Modals */}
      {showAddModal && canCreateOfficialAthlete && (
        <AthleteFormModal
          clubs={clubs}
          onClose={() => setShowAddModal(false)}
          onSuccess={fetchAthletes}
        />
      )}
      {editAthlete && (
        <AthleteFormModal
          editAthlete={editAthlete}
          clubs={clubs}
          onClose={() => setEditAthlete(null)}
          onSuccess={fetchAthletes}
        />
      )}
      {deleteAthlete && (
        <DeleteConfirm
          athlete={deleteAthlete}
          onClose={() => setDeleteAthlete(null)}
          onConfirm={handleDelete}
          deleting={deleting}
        />
      )}
      {credentialAthlete && (
        <CredentialModal
          athlete={credentialAthlete}
          templates={credentialTemplates}
          existingCredentials={athleteCredentials}
          onClose={() => setCredentialAthlete(null)}
          onSuccess={() => fetchAthleteCredentials(credentialAthlete)}
        />
      )}
      {beltHistoryAthleteId && (
        <BeltHistoryPanel
          athleteId={beltHistoryAthleteId}
          onClose={() => setBeltHistoryAthleteId(null)}
        />
      )}
    </div>
  );
}
