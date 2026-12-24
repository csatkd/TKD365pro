'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { issueNextOfficialLicenseNumber } from '@/lib/officialLicense';
import { useAuth } from '@/contexts/AuthContext';
import { Users, UserPlus, Search, X, RefreshCw, Upload, Download, Edit2, Trash2, Eye, Filter, ChevronDown, ChevronUp, CheckCircle2, Clock, AlertCircle, XCircle, Shield, Check, AlertTriangle, RotateCcw, Play, CloudUpload, Loader2, Info } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type BeltId = 'blanche' | 'jaune' | 'orange' | 'verte' | 'bleue' | 'rouge' | '1dan' | '2dan' | '3dan' | '4dan' | '5dan' | '6dan';
type AthleteStatus = 'actif' | 'inactif' | 'suspendu';
type Discipline = 'Kyorugi' | 'Poomsae' | 'Casse' | 'Tous';
type PageTab = 'athletes' | 'import';
type RowStatus = 'ok' | 'conflict' | 'error' | 'duplicate';
type ImportPhase = 'idle' | 'parsing' | 'validating' | 'ready' | 'importing' | 'done';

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

interface CompetitionEntry {
  competition_id: string;
  competition_name: string;
  discipline: string;
  registration_status: string;
}

interface CSVRow {
  rowIndex: number;
  raw: Record<string, string>;
  name: string;
  license_no: string;
  club: string;
  belt: string;
  category: string;
  gender: string;
  age: string;
  email: string;
  phone: string;
  ligue: string;
  status: RowStatus;
  conflicts: string[];
  selected: boolean;
}

interface ImportSummary {
  total: number;
  ok: number;
  conflicts: number;
  errors: number;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const BELT_CONFIG: Record<BeltId, { label: string; bg: string; text: string; dot: string }> = {
  blanche:  { label: 'Blanche',  bg: 'bg-slate-100',  text: 'text-slate-700', dot: 'bg-white border border-slate-300' },
  jaune:    { label: 'Jaune',    bg: 'bg-yellow-100', text: 'text-yellow-800', dot: 'bg-yellow-400' },
  orange:   { label: 'Orange',   bg: 'bg-orange-100', text: 'text-orange-800', dot: 'bg-orange-500' },
  verte:    { label: 'Verte',    bg: 'bg-green-100',  text: 'text-green-800',  dot: 'bg-green-500' },
  bleue:    { label: 'Bleue',    bg: 'bg-blue-100',   text: 'text-blue-800',   dot: 'bg-blue-500' },
  rouge:    { label: 'Rouge',    bg: 'bg-red-100',    text: 'text-red-800',    dot: 'bg-red-500' },
  '1dan':   { label: '1er Dan',  bg: 'bg-slate-800',  text: 'text-white',      dot: 'bg-slate-900' },
  '2dan':   { label: '2e Dan',   bg: 'bg-slate-800',  text: 'text-white',      dot: 'bg-slate-900' },
  '3dan':   { label: '3e Dan',   bg: 'bg-slate-800',  text: 'text-white',      dot: 'bg-slate-900' },
  '4dan':   { label: '4e Dan',   bg: 'bg-slate-900',  text: 'text-yellow-300', dot: 'bg-yellow-400' },
  '5dan':   { label: '5e Dan',   bg: 'bg-slate-900',  text: 'text-yellow-300', dot: 'bg-yellow-400' },
  '6dan':   { label: '6e Dan',   bg: 'bg-slate-900',  text: 'text-yellow-300', dot: 'bg-yellow-400' },
};

const BELT_OPTIONS: BeltId[] = ['blanche','jaune','orange','verte','bleue','rouge','1dan','2dan','3dan','4dan','5dan','6dan'];

const STATUS_CONFIG: Record<AthleteStatus, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  actif:    { label: 'Actif',    color: 'text-green-700', bg: 'bg-green-50 border border-green-200', icon: CheckCircle2 },
  inactif:  { label: 'Inactif',  color: 'text-slate-500',  bg: 'bg-slate-50 border border-slate-200',  icon: Clock },
  suspendu: { label: 'Suspendu', color: 'text-red-700',   bg: 'bg-red-50 border border-red-200',   icon: AlertCircle },
};

const LICENSE_STATUS_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  active:    { label: 'Active',    color: 'text-green-700', bg: 'bg-green-50 border-green-200' },
  expired:   { label: 'Expirée',   color: 'text-red-700',   bg: 'bg-red-50 border-red-200' },
  suspended: { label: 'Suspendue', color: 'text-orange-700', bg: 'bg-orange-50 border-orange-200' },
  pending:   { label: 'En attente', color: 'text-amber-700', bg: 'bg-amber-50 border-amber-200' },
};

const DISCIPLINE_OPTIONS: Discipline[] = ['Tous', 'Kyorugi', 'Poomsae', 'Casse'];

const EMPTY_FORM: AthleteFormData = {
  name: '', license_no: '', club: '', ligue: '', belt: 'blanche', status: 'actif',
  age: '', gender: 'H', weight: '', category: '', coach: '', phone: '', email: '',
  join_date: '', national_id: '', federation_notes: '', license_status: 'active',
  license_expiry_date: '',
};

const SAMPLE_CSV = `name,license_no,club,ligue,belt,category,gender,age,email,phone
Prénom Nom,TKD-2026-001,Nom du Club,Nom de la Ligue,bleue,Cadet -45kg,H,15,athlete1@exemple.ci,+2250100000001
Prénom Nom 2,TKD-2026-002,Nom du Club,Nom de la Ligue,verte,Junior -49kg,F,17,athlete2@exemple.ci,+2250100000002`;

// ─── CSV Parser ───────────────────────────────────────────────────────────────

function parseCSV(text: string): { headers: string[]; rows: Record<string, string>[] } {
  const lines = text.trim().split('\n').filter(Boolean);
  if (lines.length < 2) return { headers: [], rows: [] };
  const headers = lines[0].split(',').map(h => h.trim().toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, ''));
  const rows = lines.slice(1).map(line => {
    const vals = line.split(',').map(v => v.trim().replace(/^"|"$/g, ''));
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => { obj[h] = vals[i] ?? ''; });
    return obj;
  });
  return { headers, rows };
}

function normalizeRow(raw: Record<string, string>): Record<string, string> {
  const aliases: Record<string, string> = {
    nom: 'name', nom_complet: 'name', full_name: 'name',
    licence: 'license_no', numero_licence: 'license_no', license: 'license_no',
    club_name: 'club', nom_club: 'club',
    ceinture: 'belt', grade: 'belt',
    categorie: 'category', cat: 'category',
    sexe: 'gender', sex: 'gender',
    telephone: 'phone', tel: 'phone',
    age_years: 'age',
  };
  const normalized: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    normalized[aliases[k] ?? k] = v;
  }
  return normalized;
}

// ─── Athlete Form Modal ───────────────────────────────────────────────────────

interface AthleteFormModalProps {
  editAthlete?: Athlete | null;
  onClose: () => void;
  onSuccess: () => void;
}

function AthleteFormModal({ editAthlete, onClose, onSuccess }: AthleteFormModalProps) {
  const supabase = createClient();
  const { addToast } = useToast();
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
      const issuedLicenseNumber = editAthlete ? '' : await issueNextOfficialLicenseNumber();
      const payload = {
        name: form.name.trim(),
        license_no: editAthlete ? form.license_no.trim() : issuedLicenseNumber,
        club: form.club.trim(),
        ligue: form.ligue.trim(),
        belt: form.belt,
        status: form.status,
        age: form.age ? parseInt(form.age) : 0,
        gender: form.gender,
        weight: form.weight.trim(),
        category: form.category.trim(),
        coach: form.coach.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        join_date: form.join_date,
        national_id: form.national_id.trim(),
        federation_notes: form.federation_notes.trim() || null,
        license_status: form.license_status,
        license_expiry_date: form.license_expiry_date || null,
        updated_at: new Date().toISOString(),
      };

      if (editAthlete) {
        const { error } = await supabase.from('athletes').update(payload).eq('id', editAthlete.id);
        if (error) throw error;
        addToast('Profil athlète mis à jour', 'success');
      } else {
        const { error } = await supabase.from('athletes').insert({ ...payload, created_at: new Date().toISOString() });
        if (error) throw error;
        addToast(`Athlète ajouté. Licence ${issuedLicenseNumber} attribuée automatiquement.`, 'success');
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
      <label className="block text-xs font-medium text-slate-600 mb-1">{label}{opts?.required && <span className="text-red-500 ml-0.5">*</span>}</label>
      <input
        type={type}
        value={form[key] as string}
        readOnly={opts?.readOnly}
        onChange={e => setForm(p => ({ ...p, [key]: e.target.value }))}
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
            <h2 className="text-lg font-bold text-slate-800">{editAthlete ? 'Modifier l\'athlète' : 'Ajouter un athlète'}</h2>
            <p className="text-xs text-slate-500 mt-0.5">Profil complet avec discipline, ceinture et affiliation club</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {/* Identity */}
          <div>
            <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Identité</h3>
            <div className="grid grid-cols-2 gap-3">
              {field('name', 'Nom complet', 'text', { required: true, placeholder: 'Ahmed Benali' })}
              {editAthlete ? (
                field('license_no', 'N° Licence', 'text', { required: true, readOnly: true })
              ) : (
                <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800">
                  Le numéro de licence officiel sera attribué automatiquement à l’enregistrement.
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
          </div>

          {/* TKD Info */}
          <div>
            <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Taekwondo</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Ceinture</label>
                <select value={form.belt} onChange={e => setForm(p => ({ ...p, belt: e.target.value as BeltId }))} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white">
                  {BELT_OPTIONS.map(b => <option key={b} value={b}>{BELT_CONFIG[b].label}</option>)}
                </select>
              </div>
              {field('category', 'Catégorie', 'text', { placeholder: 'Senior -68kg' })}
              {field('club', 'Club', 'text', { required: true, placeholder: 'Club Atlas Casablanca' })}
              {field('ligue', 'Ligue', 'text', { placeholder: 'Ligue Casablanca' })}
              {field('coach', 'Coach', 'text', { placeholder: 'Nom du coach' })}
              {field('join_date', 'Date d\'adhésion', 'date')}
            </div>
          </div>

          {/* Licence & Statut */}
          <div>
            <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Licence & Statut</h3>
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
          </div>

          {/* Contact */}
          <div>
            <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Contact</h3>
            <div className="grid grid-cols-2 gap-3">
              {field('email', 'Email', 'email', { placeholder: 'athlete@email.com' })}
              {field('phone', 'Téléphone', 'tel', { placeholder: '+225 XX XX XX XX XX' })}
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Notes fédérales</label>
            <textarea
              value={form.federation_notes}
              onChange={e => setForm(p => ({ ...p, federation_notes: e.target.value }))}
              rows={2}
              placeholder="Observations, remarques fédérales..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none"
            />
          </div>
        </form>

        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-100">
          <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition-colors">Annuler</button>
          <button onClick={handleSubmit as any} disabled={saving} className="px-5 py-2 text-sm font-semibold bg-primary-600 hover:bg-primary-700 text-white rounded-lg transition-colors disabled:opacity-60 flex items-center gap-2">
            {saving && <Loader2 size={14} className="animate-spin" />}
            {editAthlete ? 'Enregistrer' : 'Ajouter l\'athlète'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── View Athlete Modal ───────────────────────────────────────────────────────

interface ViewAthleteModalProps {
  athlete: Athlete;
  competitions: CompetitionEntry[];
  onClose: () => void;
  onEdit: () => void;
}

function ViewAthleteModal({ athlete, competitions, onClose, onEdit }: ViewAthleteModalProps) {
  const belt = BELT_CONFIG[athlete.belt] ?? BELT_CONFIG.blanche;
  const statusCfg = STATUS_CONFIG[athlete.status] ?? STATUS_CONFIG.actif;
  const StatusIcon = statusCfg.icon;
  const licCfg = LICENSE_STATUS_CONFIG[athlete.license_status] ?? LICENSE_STATUS_CONFIG.active;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-primary-100 flex items-center justify-center text-primary-700 font-bold text-sm">
              {athlete.name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-800">{athlete.name}</h2>
              <p className="text-xs text-slate-500">{athlete.license_no}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"><X size={18} /></button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {/* Status badges */}
          <div className="flex flex-wrap gap-2">
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${statusCfg.bg} ${statusCfg.color}`}>
              <StatusIcon size={11} />{statusCfg.label}
            </span>
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${belt.bg} ${belt.text}`}>
              <span className={`w-2 h-2 rounded-full ${belt.dot}`} />{belt.label}
            </span>
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${licCfg.bg} ${licCfg.color}`}>
              <Shield size={11} />Licence {licCfg.label}
            </span>
          </div>

          {/* Info grid */}
          <div className="grid grid-cols-2 gap-3">
            {[
              { label: 'Club', value: athlete.club },
              { label: 'Ligue', value: athlete.ligue },
              { label: 'Catégorie', value: athlete.category },
              { label: 'Poids', value: athlete.weight ? `${athlete.weight} kg` : '—' },
              { label: 'Âge', value: athlete.age ? `${athlete.age} ans` : '—' },
              { label: 'Genre', value: athlete.gender === 'H' ? 'Homme' : athlete.gender === 'F' ? 'Femme' : athlete.gender },
              { label: 'Coach', value: athlete.coach || '—' },
              { label: 'Adhésion', value: athlete.join_date || '—' },
              { label: 'Email', value: athlete.email || '—' },
              { label: 'Téléphone', value: athlete.phone || '—' },
              { label: 'CIN', value: athlete.national_id || '—' },
              { label: 'Expiration licence', value: athlete.license_expiry_date || '—' },
            ].map(({ label, value }) => (
              <div key={label} className="bg-slate-50 rounded-lg p-2.5">
                <p className="text-xs text-slate-400 mb-0.5">{label}</p>
                <p className="text-sm font-medium text-slate-700 truncate">{value}</p>
              </div>
            ))}
          </div>

          {/* Federation notes */}
          {athlete.federation_notes && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
              <p className="text-xs font-semibold text-amber-700 mb-1">Notes fédérales</p>
              <p className="text-sm text-amber-800">{athlete.federation_notes}</p>
            </div>
          )}

          {/* Competition registrations */}
          {competitions.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Inscriptions compétitions</h3>
              <div className="space-y-1.5">
                {competitions.map((c, i) => {
                  const regCfg = c.registration_status === 'approved' ? { label: 'Approuvé', color: 'text-green-700', bg: 'bg-green-50 border-green-200' }
                    : c.registration_status === 'pending' ? { label: 'En attente', color: 'text-amber-700', bg: 'bg-amber-50 border-amber-200' }
                    : c.registration_status === 'rejected' ? { label: 'Refusé', color: 'text-red-700', bg: 'bg-red-50 border-red-200' }
                    : { label: c.registration_status, color: 'text-slate-600', bg: 'bg-slate-50 border-slate-200' };
                  return (
                    <div key={i} className="flex items-center justify-between bg-slate-50 rounded-lg px-3 py-2">
                      <div>
                        <p className="text-xs font-medium text-slate-700">{c.competition_name}</p>
                        <p className="text-xs text-slate-400">{c.discipline}</p>
                      </div>
                      <span className={`text-xs font-medium px-2 py-0.5 rounded-full border ${regCfg.bg} ${regCfg.color}`}>{regCfg.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-100">
          <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition-colors">Fermer</button>
          <button onClick={onEdit} className="px-4 py-2 text-sm font-semibold bg-primary-600 hover:bg-primary-700 text-white rounded-lg transition-colors flex items-center gap-2">
            <Edit2 size={14} />Modifier
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Delete Confirm Modal ─────────────────────────────────────────────────────

interface DeleteConfirmModalProps {
  athlete: Athlete;
  onClose: () => void;
  onConfirm: () => void;
  deleting: boolean;
}

function DeleteConfirmModal({ athlete, onClose, onConfirm, deleting }: DeleteConfirmModalProps) {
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
          Êtes-vous sûr de vouloir supprimer <strong>{athlete.name}</strong> ({athlete.license_no}) ? Toutes les données associées seront perdues.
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

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function FederationAthleteProfilesPage() {
  const supabase = createClient();
  const { addToast, toasts, removeToast } = useToast();
  const { user, role, isSuperAdmin } = useAuth();
  const canCreateOfficialAthlete = isSuperAdmin || role === 'federation';
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ── State ──
  const [tab, setTab] = useState<PageTab>('athletes');
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterBelt, setFilterBelt] = useState<BeltId | ''>('');
  const [filterStatus, setFilterStatus] = useState<AthleteStatus | ''>('');
  const [filterLicense, setFilterLicense] = useState('');
  const [filterClub, setFilterClub] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [editAthlete, setEditAthlete] = useState<Athlete | null>(null);
  const [viewAthlete, setViewAthlete] = useState<Athlete | null>(null);
  const [viewCompetitions, setViewCompetitions] = useState<CompetitionEntry[]>([]);
  const [deleteAthlete, setDeleteAthlete] = useState<Athlete | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Import state
  const [importPhase, setImportPhase] = useState<ImportPhase>('idle');
  const [csvRows, setCsvRows] = useState<CSVRow[]>([]);
  const [importSummary, setImportSummary] = useState<ImportSummary>({ total: 0, ok: 0, conflicts: 0, errors: 0 });
  const [importProgress, setImportProgress] = useState(0);
  const [importDone, setImportDone] = useState({ imported: 0, skipped: 0 });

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

  useEffect(() => { fetchAthletes(); }, [fetchAthletes]);

  // ── Filtered athletes ──
  const filtered = athletes.filter(a => {
    const q = search.toLowerCase();
    const matchSearch = !q || a.name.toLowerCase().includes(q) || a.license_no.toLowerCase().includes(q) || a.club.toLowerCase().includes(q) || (a.email ?? '').toLowerCase().includes(q);
    const matchBelt = !filterBelt || a.belt === filterBelt;
    const matchStatus = !filterStatus || a.status === filterStatus;
    const matchLicense = !filterLicense || a.license_status === filterLicense;
    const matchClub = !filterClub || a.club.toLowerCase().includes(filterClub.toLowerCase());
    return matchSearch && matchBelt && matchStatus && matchLicense && matchClub;
  });

  // ── Stats ──
  const stats = {
    total: athletes.length,
    actif: athletes.filter(a => a.status === 'actif').length,
    suspendu: athletes.filter(a => a.status === 'suspendu').length,
    licenseExpired: athletes.filter(a => a.license_status === 'expired').length,
  };

  // ── Delete ──
  async function handleDelete() {
    if (!deleteAthlete) return;
    setDeleting(true);
    try {
      const { error } = await supabase.from('athletes').delete().eq('id', deleteAthlete.id);
      if (error) throw error;
      addToast('Athlète supprimé', 'success');
      setDeleteAthlete(null);
      fetchAthletes();
    } catch (err: any) {
      addToast(err.message || 'Erreur de suppression', 'error');
    } finally {
      setDeleting(false);
    }
  }

  // ── View competitions ──
  async function handleViewAthlete(athlete: Athlete) {
    setViewAthlete(athlete);
    try {
      const { data } = await supabase
        .from('athlete_competition_entries')
        .select('competition_id,entry_discipline:discipline,registration_status:entry_status,competitions(name,competition_type:comp_type)')
        .eq('athlete_id', athlete.id)
        .limit(10);
      const entries: CompetitionEntry[] = (data ?? []).map((d: any) => ({
        competition_id: d.competition_id,
        competition_name: d.competitions?.name ?? 'Compétition',
        discipline: d.entry_discipline ?? d.competitions?.competition_type ?? '—',
        registration_status: d.registration_status ?? 'pending',
      }));
      setViewCompetitions(entries);
    } catch {
      setViewCompetitions([]);
    }
  }

  // ── CSV Import ──
  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportPhase('parsing');
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = ev.target?.result as string;
      const { rows } = parseCSV(text);
      if (rows.length === 0) {
        addToast('Fichier CSV vide ou invalide', 'error');
        setImportPhase('idle');
        return;
      }
      setImportPhase('validating');
      const parsed: CSVRow[] = rows.map((raw, i) => {
        const norm = normalizeRow(raw);
        const conflicts: string[] = [];
        if (!norm.name?.trim()) conflicts.push('Nom manquant');
        if (!norm.license_no?.trim()) conflicts.push('N° licence manquant');
        if (!norm.club?.trim()) conflicts.push('Club manquant');
        const validBelts = ['blanche','jaune','orange','verte','bleue','rouge','1dan','2dan','3dan','4dan','5dan','6dan'];
        if (norm.belt && !validBelts.includes(norm.belt.toLowerCase())) conflicts.push(`Ceinture invalide: ${norm.belt}`);
        const status: RowStatus = conflicts.length > 0 ? 'error' : 'ok';
        return {
          rowIndex: i + 1,
          raw,
          name: norm.name ?? '',
          license_no: norm.license_no ?? '',
          club: norm.club ?? '',
          belt: norm.belt ?? 'blanche',
          category: norm.category ?? '',
          gender: norm.gender ?? 'H',
          age: norm.age ?? '',
          email: norm.email ?? '',
          phone: norm.phone ?? '',
          ligue: norm.ligue ?? '',
          status,
          conflicts,
          selected: status === 'ok',
        };
      });
      const summary: ImportSummary = {
        total: parsed.length,
        ok: parsed.filter(r => r.status === 'ok').length,
        conflicts: parsed.filter(r => r.status === 'conflict').length,
        errors: parsed.filter(r => r.status === 'error').length,
      };
      setCsvRows(parsed);
      setImportSummary(summary);
      setImportPhase('ready');
    };
    reader.readAsText(file);
    e.target.value = '';
  }

  async function handleImport() {
    if (!canCreateOfficialAthlete) {
      addToast('Les imports de nouveaux profils sont réservés à la Fédération', 'error');
      return;
    }
    const toImport = csvRows.filter(r => r.selected && r.status === 'ok');
    if (toImport.length === 0) { addToast('Aucune ligne valide sélectionnée', 'error'); return; }
    setImportPhase('importing');
    setImportProgress(0);
    let imported = 0;
    let skipped = 0;
    for (let i = 0; i < toImport.length; i++) {
      const row = toImport[i];
      try {
        const validBelts = ['blanche','jaune','orange','verte','bleue','rouge','1dan','2dan','3dan','4dan','5dan','6dan'];
        const belt = validBelts.includes(row.belt.toLowerCase()) ? row.belt.toLowerCase() as BeltId : 'blanche';
        const { error } = await supabase.from('athletes').insert({
          name: row.name.trim(),
          license_no: row.license_no.trim(),
          club: row.club.trim(),
          ligue: row.ligue.trim(),
          belt,
          category: row.category.trim(),
          gender: row.gender.toUpperCase() === 'F' ? 'F' : 'H',
          age: row.age ? parseInt(row.age) : 0,
          email: row.email.trim(),
          phone: row.phone.trim(),
          status: 'actif',
          license_status: 'active',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
        if (error) { skipped++; } else { imported++; }
      } catch { skipped++; }
      setImportProgress(Math.round(((i + 1) / toImport.length) * 100));
    }
    setImportDone({ imported, skipped });
    setImportPhase('done');
    addToast(`${imported} athlètes importés avec succès`, 'success');
    fetchAthletes();
  }

  function resetImport() {
    setImportPhase('idle');
    setCsvRows([]);
    setImportSummary({ total: 0, ok: 0, conflicts: 0, errors: 0 });
    setImportProgress(0);
    setImportDone({ imported: 0, skipped: 0 });
  }

  function downloadSample() {
    const blob = new Blob([SAMPLE_CSV], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'modele_import_athletes.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportCSV() {
    const headers = ['Nom','Licence','Club','Ligue','Ceinture','Catégorie','Genre','Âge','Email','Téléphone','Statut','Statut Licence'];
    const rows = filtered.map(a => [
      a.name, a.license_no, a.club, a.ligue,
      BELT_CONFIG[a.belt]?.label ?? a.belt,
      a.category, a.gender, a.age,
      a.email, a.phone, a.status, a.license_status,
    ]);
    const csv = [headers, ...rows].map(r => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `athletes_federation_${new Date().toISOString().slice(0,10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 py-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-slate-800">Gestion des Athlètes</h1>
            <p className="text-sm text-slate-500 mt-0.5">Profils, disciplines, ceintures, clubs et inscriptions compétitions</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={exportCSV} className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors">
              <Download size={15} />Export CSV
            </button>
            {canCreateOfficialAthlete && (
              <button onClick={() => setShowAddModal(true)} className="flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-primary-600 hover:bg-primary-700 text-white rounded-lg transition-colors">
                <UserPlus size={15} />Ajouter
              </button>
            )}
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
          {[
            { label: 'Total athlètes', value: stats.total, icon: Users, color: 'text-primary-600', bg: 'bg-primary-50' },
            { label: 'Actifs', value: stats.actif, icon: CheckCircle2, color: 'text-green-600', bg: 'bg-green-50' },
            { label: 'Suspendus', value: stats.suspendu, icon: AlertCircle, color: 'text-red-600', bg: 'bg-red-50' },
            { label: 'Licences expirées', value: stats.licenseExpired, icon: Shield, color: 'text-orange-600', bg: 'bg-orange-50' },
          ].map(({ label, value, icon: Icon, color, bg }) => (
            <div key={label} className="bg-white rounded-xl border border-slate-100 p-4 flex items-center gap-3">
              <div className={`w-9 h-9 rounded-lg ${bg} flex items-center justify-center`}>
                <Icon size={18} className={color} />
              </div>
              <div>
                <p className="text-xl font-bold text-slate-800">{value}</p>
                <p className="text-xs text-slate-500">{label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-slate-100 rounded-xl p-1 mb-5 w-fit">
          {([['athletes', Users, 'Athlètes'], ['import', CloudUpload, 'Import CSV']] as const)
            .filter(([tab]) => tab !== 'import' || canCreateOfficialAthlete)
            .map(([t, Icon, label]) => (
            <button key={t} onClick={() => setTab(t)} className={`flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg transition-colors ${tab === t ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>
              <Icon size={15} />{label}
            </button>
          ))}
        </div>

        {/* ── Athletes Tab ── */}
        {tab === 'athletes' && (
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm">
            {/* Search & Filters */}
            <div className="p-4 border-b border-slate-100">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder="Rechercher par nom, licence, club..."
                    className="w-full pl-9 pr-4 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                  {search && <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"><X size={14} /></button>}
                </div>
                <button onClick={() => setShowFilters(p => !p)} className={`flex items-center gap-2 px-3 py-2 text-sm font-medium border rounded-lg transition-colors ${showFilters ? 'bg-primary-50 border-primary-200 text-primary-700' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
                  <Filter size={14} />Filtres {showFilters ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                </button>
                <button onClick={fetchAthletes} className="p-2 border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-500 transition-colors">
                  <RefreshCw size={15} />
                </button>
              </div>

              {showFilters && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-3 pt-3 border-t border-slate-100">
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Ceinture</label>
                    <select value={filterBelt} onChange={e => setFilterBelt(e.target.value as BeltId | '')} className="w-full px-2 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white">
                      <option value="">Toutes</option>
                      {BELT_OPTIONS.map(b => <option key={b} value={b}>{BELT_CONFIG[b].label}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Statut</label>
                    <select value={filterStatus} onChange={e => setFilterStatus(e.target.value as AthleteStatus | '')} className="w-full px-2 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white">
                      <option value="">Tous</option>
                      <option value="actif">Actif</option>
                      <option value="inactif">Inactif</option>
                      <option value="suspendu">Suspendu</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Licence</label>
                    <select value={filterLicense} onChange={e => setFilterLicense(e.target.value)} className="w-full px-2 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white">
                      <option value="">Toutes</option>
                      <option value="active">Active</option>
                      <option value="expired">Expirée</option>
                      <option value="suspended">Suspendue</option>
                      <option value="pending">En attente</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Club</label>
                    <input value={filterClub} onChange={e => setFilterClub(e.target.value)} placeholder="Filtrer par club..." className="w-full px-2 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500" />
                  </div>
                </div>
              )}
            </div>

            {/* Table */}
            {loading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 size={24} className="animate-spin text-primary-500" />
                <span className="ml-2 text-sm text-slate-500">Chargement...</span>
              </div>
            ) : filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-slate-400">
                <Users size={40} className="mb-3 opacity-30" />
                <p className="text-sm font-medium">Aucun athlète trouvé</p>
                <p className="text-xs mt-1">Ajoutez des athlètes ou modifiez vos filtres</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/50">
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Athlète</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Club / Ligue</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Ceinture</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Catégorie</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Statut</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Licence</th>
                      <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wider">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {filtered.map(athlete => {
                      const belt = BELT_CONFIG[athlete.belt] ?? BELT_CONFIG.blanche;
                      const statusCfg = STATUS_CONFIG[athlete.status] ?? STATUS_CONFIG.actif;
                      const StatusIcon = statusCfg.icon;
                      const licCfg = LICENSE_STATUS_CONFIG[athlete.license_status] ?? LICENSE_STATUS_CONFIG.active;
                      return (
                        <tr key={athlete.id} className="hover:bg-slate-50/50 transition-colors group">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 rounded-full bg-primary-100 flex items-center justify-center text-primary-700 font-bold text-xs flex-shrink-0">
                                {athlete.name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}
                              </div>
                              <div>
                                <p className="font-medium text-slate-800">{athlete.name}</p>
                                <p className="text-xs text-slate-400">{athlete.license_no}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <p className="text-slate-700 font-medium truncate max-w-[140px]">{athlete.club || '—'}</p>
                            <p className="text-xs text-slate-400">{athlete.ligue || '—'}</p>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium ${belt.bg} ${belt.text}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${belt.dot}`} />
                              {belt.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-slate-600 text-xs">{athlete.category || '—'}</td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${statusCfg.bg} ${statusCfg.color}`}>
                              <StatusIcon size={10} />{statusCfg.label}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${licCfg.bg} ${licCfg.color}`}>
                              {licCfg.label}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                              <button onClick={() => handleViewAthlete(athlete)} title="Voir" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"><Eye size={14} /></button>
                              <button onClick={() => setEditAthlete(athlete)} title="Modifier" className="p-1.5 rounded-lg hover:bg-blue-50 text-slate-400 hover:text-blue-600 transition-colors"><Edit2 size={14} /></button>
                              <button onClick={() => setDeleteAthlete(athlete)} title="Supprimer" className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-600 transition-colors"><Trash2 size={14} /></button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Footer */}
            {!loading && filtered.length > 0 && (
              <div className="px-4 py-3 border-t border-slate-100 text-xs text-slate-400">
                {filtered.length} athlète{filtered.length > 1 ? 's' : ''} affiché{filtered.length > 1 ? 's' : ''} sur {athletes.length}
              </div>
            )}
          </div>
        )}

        {/* ── Import Tab ── */}
        {tab === 'import' && (
          <div className="space-y-4">
            {/* Info banner */}
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex items-start gap-3">
              <Info size={16} className="text-blue-600 mt-0.5 flex-shrink-0" />
              <div className="text-sm text-blue-800">
                <p className="font-semibold mb-1">Import CSV en masse</p>
                <p className="text-xs">Colonnes requises : <code className="bg-blue-100 px-1 rounded">name</code>, <code className="bg-blue-100 px-1 rounded">license_no</code>, <code className="bg-blue-100 px-1 rounded">club</code>. Optionnelles : ligue, belt, category, gender, age, email, phone.</p>
              </div>
              <button onClick={downloadSample} className="ml-auto flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors flex-shrink-0">
                <Download size={12} />Modèle CSV
              </button>
            </div>

            {/* Upload zone */}
            {importPhase === 'idle' && (
              <div
                onClick={() => fileInputRef.current?.click()}
                className="bg-white border-2 border-dashed border-slate-200 hover:border-primary-400 rounded-2xl p-12 flex flex-col items-center justify-center cursor-pointer transition-colors group"
              >
                <div className="w-14 h-14 rounded-2xl bg-primary-50 group-hover:bg-primary-100 flex items-center justify-center mb-4 transition-colors">
                  <CloudUpload size={28} className="text-primary-500" />
                </div>
                <p className="text-base font-semibold text-slate-700 mb-1">Déposer ou sélectionner un fichier CSV</p>
                <p className="text-sm text-slate-400">Formats acceptés : .csv — Encodage UTF-8</p>
                <input ref={fileInputRef} type="file" accept=".csv" onChange={handleFileChange} className="hidden" />
              </div>
            )}

            {/* Parsing */}
            {(importPhase === 'parsing' || importPhase === 'validating') && (
              <div className="bg-white rounded-2xl border border-slate-100 p-12 flex flex-col items-center">
                <Loader2 size={32} className="animate-spin text-primary-500 mb-3" />
                <p className="text-sm font-medium text-slate-600">{importPhase === 'parsing' ? 'Lecture du fichier...' : 'Validation des données...'}</p>
              </div>
            )}

            {/* Ready */}
            {importPhase === 'ready' && (
              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm">
                {/* Summary */}
                <div className="p-4 border-b border-slate-100">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-bold text-slate-800">Aperçu de l'import — {importSummary.total} lignes</h3>
                    <div className="flex gap-2">
                      <button onClick={resetImport} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors">
                        <RotateCcw size={12} />Réinitialiser
                      </button>
                      <button onClick={handleImport} disabled={csvRows.filter(r => r.selected && r.status === 'ok').length === 0} className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold bg-primary-600 hover:bg-primary-700 text-white rounded-lg transition-colors disabled:opacity-60">
                        <Play size={12} />Importer ({csvRows.filter(r => r.selected && r.status === 'ok').length})
                      </button>
                    </div>
                  </div>
                  <div className="flex gap-3">
                    {[
                      { label: 'Valides', value: importSummary.ok, color: 'text-green-700', bg: 'bg-green-50 border-green-200' },
                      { label: 'Conflits', value: importSummary.conflicts, color: 'text-amber-700', bg: 'bg-amber-50 border-amber-200' },
                      { label: 'Erreurs', value: importSummary.errors, color: 'text-red-700', bg: 'bg-red-50 border-red-200' },
                    ].map(({ label, value, color, bg }) => (
                      <div key={label} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium ${bg} ${color}`}>
                        {label}: <span className="font-bold">{value}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Rows */}
                <div className="overflow-x-auto max-h-96 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-slate-50 border-b border-slate-100">
                      <tr>
                        <th className="px-3 py-2 text-left">
                          <input type="checkbox" checked={csvRows.every(r => r.status !== 'ok' || r.selected)} onChange={e => setCsvRows(p => p.map(r => r.status === 'ok' ? { ...r, selected: e.target.checked } : r))} className="rounded" />
                        </th>
                        <th className="px-3 py-2 text-left text-slate-500 font-semibold">#</th>
                        <th className="px-3 py-2 text-left text-slate-500 font-semibold">Nom</th>
                        <th className="px-3 py-2 text-left text-slate-500 font-semibold">Licence</th>
                        <th className="px-3 py-2 text-left text-slate-500 font-semibold">Club</th>
                        <th className="px-3 py-2 text-left text-slate-500 font-semibold">Ceinture</th>
                        <th className="px-3 py-2 text-left text-slate-500 font-semibold">Statut</th>
                        <th className="px-3 py-2 text-left text-slate-500 font-semibold">Problèmes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {csvRows.map(row => (
                        <tr key={row.rowIndex} className={`${row.status === 'error' ? 'bg-red-50/50' : row.status === 'conflict' ? 'bg-amber-50/50' : ''}`}>
                          <td className="px-3 py-2">
                            <input type="checkbox" checked={row.selected} disabled={row.status === 'error'} onChange={e => setCsvRows(p => p.map(r => r.rowIndex === row.rowIndex ? { ...r, selected: e.target.checked } : r))} className="rounded" />
                          </td>
                          <td className="px-3 py-2 text-slate-400">{row.rowIndex}</td>
                          <td className="px-3 py-2 font-medium text-slate-700">{row.name || '—'}</td>
                          <td className="px-3 py-2 text-slate-500">{row.license_no || '—'}</td>
                          <td className="px-3 py-2 text-slate-500">{row.club || '—'}</td>
                          <td className="px-3 py-2 text-slate-500">{row.belt || '—'}</td>
                          <td className="px-3 py-2">
                            {row.status === 'ok' && <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-green-50 text-green-700 border border-green-200"><Check size={9} />OK</span>}
                            {row.status === 'error' && <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200"><XCircle size={9} />Erreur</span>}
                            {row.status === 'conflict' && <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200"><AlertTriangle size={9} />Conflit</span>}
                          </td>
                          <td className="px-3 py-2 text-red-600">{row.conflicts.join(', ') || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Importing */}
            {importPhase === 'importing' && (
              <div className="bg-white rounded-2xl border border-slate-100 p-10 flex flex-col items-center">
                <Loader2 size={32} className="animate-spin text-primary-500 mb-4" />
                <p className="text-sm font-semibold text-slate-700 mb-3">Import en cours...</p>
                <div className="w-64 bg-slate-100 rounded-full h-2 overflow-hidden">
                  <div className="bg-primary-500 h-2 rounded-full transition-all duration-300" style={{ width: `${importProgress}%` }} />
                </div>
                <p className="text-xs text-slate-400 mt-2">{importProgress}%</p>
              </div>
            )}

            {/* Done */}
            {importPhase === 'done' && (
              <div className="bg-white rounded-2xl border border-slate-100 p-10 flex flex-col items-center">
                <div className="w-14 h-14 rounded-full bg-green-100 flex items-center justify-center mb-4">
                  <CheckCircle2 size={28} className="text-green-600" />
                </div>
                <p className="text-base font-bold text-slate-800 mb-1">Import terminé</p>
                <p className="text-sm text-slate-500 mb-4">{importDone.imported} importés · {importDone.skipped} ignorés</p>
                <div className="flex gap-3">
                  <button onClick={resetImport} className="flex items-center gap-2 px-4 py-2 text-sm font-medium border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors">
                    <RotateCcw size={14} />Nouvel import
                  </button>
                  <button onClick={() => setTab('athletes')} className="flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-primary-600 hover:bg-primary-700 text-white rounded-lg transition-colors">
                    <Users size={14} />Voir les athlètes
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modals */}
      {showAddModal && canCreateOfficialAthlete && (
        <AthleteFormModal onClose={() => setShowAddModal(false)} onSuccess={fetchAthletes} />
      )}
      {editAthlete && (
        <AthleteFormModal editAthlete={editAthlete} onClose={() => setEditAthlete(null)} onSuccess={fetchAthletes} />
      )}
      {viewAthlete && (
        <ViewAthleteModal
          athlete={viewAthlete}
          competitions={viewCompetitions}
          onClose={() => setViewAthlete(null)}
          onEdit={() => { setEditAthlete(viewAthlete); setViewAthlete(null); }}
        />
      )}
      {deleteAthlete && (
        <DeleteConfirmModal
          athlete={deleteAthlete}
          onClose={() => setDeleteAthlete(null)}
          onConfirm={handleDelete}
          deleting={deleting}
        />
      )}
    </div>
  );
}
