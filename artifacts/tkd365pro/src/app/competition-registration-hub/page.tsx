'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useClubGuard } from '@/hooks/useClubGuard';
import type { FederationRole } from '@/contexts/AuthContext';
import { Trophy, Users, Building2, UserCheck, Plus, Search, X, Save, RefreshCw, Edit2, Trash2, Calendar, MapPin, Phone, Mail, UserPlus, ToggleLeft, ToggleRight } from 'lucide-react';
import { validateCompetitionForm, validateMemberForm, validateClubForm } from '@/lib/validation';
import OrganizationLogoField, { isValidOrganizationLogoUrl } from '@/components/OrganizationLogoField';
import EntityVisual from '@/components/EntityVisual';

// ─── Types ────────────────────────────────────────────────────────────────────

type ActiveTab = 'competitions' | 'athletes' | 'clubs' | 'coaches';
type CompStatus = 'brouillon' | 'publié' | 'en cours' | 'terminé' | 'annulé';
type Discipline = 'Kyorugi' | 'Poomsae' | 'Casse';
type EntityStatus = 'actif' | 'inactif' | 'suspendu';

interface Competition {
  id: string;
  name: string;
  discipline: Discipline;
  level: string;
  date_start: string;
  date_end: string | null;
  registration_deadline: string | null;
  venue: string | null;
  city: string | null;
  organizer: string | null;
  status: CompStatus;
  max_participants: number | null;
  contact_email: string | null;
  contact_phone: string | null;
  description: string | null;
  created_at: string;
}

interface CompetitionForm {
  name: string;
  discipline: Discipline;
  level: string;
  date_start: string;
  date_end: string;
  registration_deadline: string;
  venue: string;
  city: string;
  organizer: string;
  status: CompStatus;
  max_participants: string;
  contact_email: string;
  contact_phone: string;
  description: string;
}

interface Athlete {
  id: string;
  full_name: string;
  email: string | null;
  tkd_code: string | null;
  role: FederationRole;
  club_id: string | null;
  club_name?: string;
  ligue_id: string | null;
  is_active: boolean;
  created_at: string;
}

interface AthleteForm {
  full_name: string;
  email: string;
  tkd_code: string;
  role: FederationRole;
  club_id: string;
  ligue_id: string;
  is_active: boolean;
}

interface Club {
  id: string;
  name: string;
  code: string;
  ligue_id: string | null;
  ligue_name?: string;
  president: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  logo_url: string | null;
  status: EntityStatus;
  created_at: string;
}

interface ClubForm {
  name: string;
  code: string;
  ligue_id: string;
  president: string;
  phone: string;
  email: string;
  address: string;
  logo_url: string;
  status: EntityStatus;
}

interface Ligue {
  id: string;
  name: string;
  code: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const ALLOWED_ROLES: FederationRole[] = ['federation', 'ligue', 'club', 'coach'];
const DISCIPLINES: Discipline[] = ['Kyorugi', 'Poomsae', 'Casse'];
const LEVELS = ['National', 'Régional', 'Local', 'International', 'Interclubs'];
const COMP_STATUSES: CompStatus[] = ['brouillon', 'publié', 'en cours', 'terminé', 'annulé'];
const MEMBER_ROLES: FederationRole[] = ['athlete', 'coach', 'arbitre', 'maitre'];

const DISCIPLINE_COLORS: Record<Discipline, string> = {
  Kyorugi: 'bg-orange-50 border-orange-200 text-orange-700',
  Poomsae: 'bg-blue-50 border-blue-200 text-blue-700',
  Casse: 'bg-purple-50 border-purple-200 text-purple-700',
};

const COMP_STATUS_CONFIG: Record<CompStatus, { label: string; color: string; bg: string }> = {
  brouillon:  { label: 'Brouillon',  color: 'text-navy-600',  bg: 'bg-navy-50 border-navy-200' },
  publié:     { label: 'Publié',     color: 'text-green-700', bg: 'bg-green-50 border-green-200' },
  'en cours': { label: 'En cours',   color: 'text-blue-700',  bg: 'bg-blue-50 border-blue-200' },
  terminé:    { label: 'Terminé',    color: 'text-gray-600',  bg: 'bg-gray-50 border-gray-200' },
  annulé:     { label: 'Annulé',     color: 'text-red-700',   bg: 'bg-red-50 border-red-200' },
};

const ENTITY_STATUS_CONFIG: Record<EntityStatus, { label: string; color: string; bg: string }> = {
  actif:    { label: 'Actif',     color: 'text-green-700', bg: 'bg-green-50 border-green-200' },
  inactif:  { label: 'Inactif',   color: 'text-navy-500',  bg: 'bg-navy-50 border-navy-200' },
  suspendu: { label: 'Suspendu',  color: 'text-red-700',   bg: 'bg-red-50 border-red-200' },
};

const ROLE_LABELS: Record<FederationRole, string> = {
  federation: 'Fédération', ligue: 'Ligue', club: 'Club',
  coach: 'Coach', arbitre: 'Arbitre', maitre: 'Maître', athlete: 'Athlète',
  organisateur: 'Organisateur indépendant',
};

const EMPTY_COMP: CompetitionForm = {
  name: '', discipline: 'Kyorugi', level: 'National', date_start: '', date_end: '',
  registration_deadline: '', venue: '', city: '', organizer: '', status: 'brouillon',
  max_participants: '', contact_email: '', contact_phone: '', description: '',
};

const EMPTY_ATHLETE: AthleteForm = {
  full_name: '', email: '', tkd_code: '', role: 'athlete', club_id: '', ligue_id: '', is_active: true,
};

const EMPTY_CLUB: ClubForm = {
  name: '', code: '', ligue_id: '', president: '', phone: '', email: '', address: '', logo_url: '', status: 'actif',
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDate(d?: string | null) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

function StatusBadge({ status, type }: { status: string; type: 'comp' | 'entity' }) {
  const cfg = type === 'comp'
    ? COMP_STATUS_CONFIG[status as CompStatus]
    : ENTITY_STATUS_CONFIG[status as EntityStatus];
  if (!cfg) return null;
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-600 border ${cfg.bg} ${cfg.color}`}>
      {cfg.label}
    </span>
  );
}

function InputField({ label, required, children, hint }: {
  label: string; required?: boolean; children: React.ReactNode; hint?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-xs font-600 text-navy-700">
        {label}{required && <span className="text-red-500 ml-0.5">*</span>}
      </label>
      {children}
      {hint && <p className="text-xs text-navy-400">{hint}</p>}
    </div>
  );
}

const inputCls = 'w-full border border-navy-200 rounded-lg px-3 py-2 text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white';
const selectCls = 'w-full border border-navy-200 rounded-lg px-3 py-2 text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white';

// ─── Competition Modal ────────────────────────────────────────────────────────

function CompetitionModal({ comp, onClose, onSaved }: {
  comp: Competition | null; onClose: () => void; onSaved: () => void;
}) {
  const supabase = createClient();
  const { success, error } = useToast();
  const { user } = useAuth();
  const [saving, setSaving] = useState(false);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [form, setForm] = useState<CompetitionForm>(comp ? {
    name: comp.name, discipline: comp.discipline, level: comp.level,
    date_start: comp.date_start?.slice(0, 10) || '', date_end: comp.date_end?.slice(0, 10) || '',
    registration_deadline: comp.registration_deadline?.slice(0, 10) || '',
    venue: comp.venue || '', city: comp.city || '', organizer: comp.organizer || '',
    status: comp.status, max_participants: comp.max_participants?.toString() || '',
    contact_email: comp.contact_email || '', contact_phone: comp.contact_phone || '',
    description: comp.description || '',
  } : EMPTY_COMP);

  const set = (k: keyof CompetitionForm, v: string) => {
    setForm(f => ({ ...f, [k]: v }));
    setFormErrors(fe => ({ ...fe, [k]: '' }));
  };

  const handleSave = async () => {
    const { valid, errors } = validateCompetitionForm({
      name: form.name,
      date_start: form.date_start,
      date_end: form.date_end,
      registration_deadline: form.registration_deadline,
      max_participants: form.max_participants,
      contact_email: form.contact_email,
      contact_phone: form.contact_phone,
    });
    if (!valid) { setFormErrors(errors); error('Veuillez corriger les erreurs dans le formulaire.'); return; }
    setFormErrors({});
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        comp_type: form.discipline,
        level: form.level,
        date_start: form.date_start,
        date_end: form.date_end || null,
        registration_deadline: form.registration_deadline || null,
        location: form.venue.trim() || null,
        city: form.city.trim() || null,
        organizer: form.organizer.trim() || null,
        status: form.status,
        capacity: form.max_participants ? parseInt(form.max_participants) : null,
        contact_email: form.contact_email.trim() || null,
        contact_phone: form.contact_phone.trim() || null,
        updated_at: new Date().toISOString(),
      };
      if (comp) {
        const { error: err } = await supabase.from('competitions').update(payload).eq('id', comp.id);
        if (err) throw err;
        success('Compétition mise à jour');
      } else {
        const { error: err } = await supabase.from('competitions').insert({
          ...payload, created_by: user?.id, created_at: new Date().toISOString(),
        });
        if (err) throw err;
        success('Compétition créée avec succès');
      }
      setTimeout(() => { onSaved(); onClose(); }, 500);
    } catch (e: any) { error(e?.message || 'Erreur lors de la sauvegarde'); }
    finally { setSaving(false); }
  };

  const fieldCls = (field: string) =>
    `w-full border rounded-lg px-3 py-2 text-sm text-navy-900 focus:outline-none focus:ring-2 bg-white transition-colors ${formErrors[field] ? 'border-red-400 focus:ring-red-300' : 'border-navy-200 focus:ring-primary-300'}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-primary-100 flex items-center justify-center">
              <Trophy size={15} className="text-primary-600" />
            </div>
            <h2 className="text-base font-700 text-navy-900">{comp ? 'Modifier la compétition' : 'Créer une compétition'}</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors"><X size={16} /></button>
        </div>
        <div className="p-6 space-y-5">
          {/* Discipline selector */}
          <div>
            <label className="text-xs font-600 text-navy-700 mb-2 block">Discipline *</label>
            <div className="flex gap-2 flex-wrap">
              {DISCIPLINES.map(d => (
                <button key={d} type="button"
                  onClick={() => set('discipline', d)}
                  className={`px-4 py-2 rounded-lg border text-sm font-600 transition-all ${form.discipline === d ? 'bg-primary-600 text-white border-transparent shadow-sm' : DISCIPLINE_COLORS[d]}`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <InputField label="Nom de la compétition" required>
                <input value={form.name} onChange={e => set('name', e.target.value)} className={fieldCls('name')} placeholder="Championnat National Kyorugi 2026..." />
                {formErrors.name && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><span className="inline-block w-3 h-3 rounded-full bg-red-500 text-white text-center leading-3 text-[9px] font-bold">!</span>{formErrors.name}</p>}
              </InputField>
            </div>
            <InputField label="Niveau">
              <select value={form.level} onChange={e => set('level', e.target.value)} className={fieldCls('level')}>
                {LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
              </select>
            </InputField>
            <InputField label="Statut">
              <select value={form.status} onChange={e => set('status', e.target.value as CompStatus)} className={fieldCls('status')}>
                {COMP_STATUSES.map(s => <option key={s} value={s}>{COMP_STATUS_CONFIG[s].label}</option>)}
              </select>
            </InputField>
            <div>
              <InputField label="Date de début" required>
                <input type="date" value={form.date_start} onChange={e => set('date_start', e.target.value)} className={fieldCls('date_start')} />
              </InputField>
              {formErrors.date_start && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><span className="inline-block w-3 h-3 rounded-full bg-red-500 text-white text-center leading-3 text-[9px] font-bold">!</span>{formErrors.date_start}</p>}
            </div>
            <div>
              <InputField label="Date de fin">
                <input type="date" value={form.date_end} onChange={e => set('date_end', e.target.value)} className={fieldCls('date_end')} />
              </InputField>
              {formErrors.date_end && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><span className="inline-block w-3 h-3 rounded-full bg-red-500 text-white text-center leading-3 text-[9px] font-bold">!</span>{formErrors.date_end}</p>}
            </div>
            <div>
              <InputField label="Date limite d'inscription">
                <input type="date" value={form.registration_deadline} onChange={e => set('registration_deadline', e.target.value)} className={fieldCls('registration_deadline')} />
              </InputField>
              {formErrors.registration_deadline && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><span className="inline-block w-3 h-3 rounded-full bg-red-500 text-white text-center leading-3 text-[9px] font-bold">!</span>{formErrors.registration_deadline}</p>}
            </div>
            <div>
              <InputField label="Participants max">
                <input type="number" value={form.max_participants} onChange={e => set('max_participants', e.target.value)} className={fieldCls('max_participants')} placeholder="200" min="2" />
              </InputField>
              {formErrors.max_participants && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><span className="inline-block w-3 h-3 rounded-full bg-red-500 text-white text-center leading-3 text-[9px] font-bold">!</span>{formErrors.max_participants}</p>}
            </div>
            <InputField label="Lieu / Salle">
              <input value={form.venue} onChange={e => set('venue', e.target.value)} className={fieldCls('venue')} placeholder="Salle omnisports..." />
            </InputField>
            <InputField label="Ville">
              <input list="ci-municipalities" value={form.city} onChange={e => set('city', e.target.value)} className={fieldCls('city')} placeholder="Commune" />
            </InputField>
            <InputField label="Organisateur">
              <input value={form.organizer} onChange={e => set('organizer', e.target.value)} className={fieldCls('organizer')} placeholder="Fédération Ivoirienne de Taekwondo (FITKD)" />
            </InputField>
            <div>
              <InputField label="Email contact">
                <input type="email" value={form.contact_email} onChange={e => set('contact_email', e.target.value)} className={fieldCls('contact_email')} placeholder="fitkd@aviso.ci" />
              </InputField>
              {formErrors.contact_email && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><span className="inline-block w-3 h-3 rounded-full bg-red-500 text-white text-center leading-3 text-[9px] font-bold">!</span>{formErrors.contact_email}</p>}
            </div>
            <div>
              <InputField label="Téléphone contact">
                <input value={form.contact_phone} onChange={e => set('contact_phone', e.target.value)} className={fieldCls('contact_phone')} placeholder="+225 XX XX XX XX XX" />
              </InputField>
              {formErrors.contact_phone && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><span className="inline-block w-3 h-3 rounded-full bg-red-500 text-white text-center leading-3 text-[9px] font-bold">!</span>{formErrors.contact_phone}</p>}
            </div>
            <div className="sm:col-span-2">
              <InputField label="Description">
                <textarea value={form.description} onChange={e => set('description', e.target.value)} className={`${fieldCls('description')} resize-none`} rows={3} placeholder="Informations complémentaires..." />
              </InputField>
            </div>
          </div>
        </div>
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-navy-100 sticky bottom-0 bg-white">
          <button onClick={onClose} className="px-4 py-2 rounded-lg border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">Annuler</button>
          <button onClick={handleSave} disabled={saving} className="px-5 py-2 rounded-lg bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 transition-colors disabled:opacity-60 flex items-center gap-2">
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
            {comp ? 'Mettre à jour' : 'Créer la compétition'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Athlete Modal ────────────────────────────────────────────────────────────

function AthleteModal({ athlete, clubs, ligues, onClose, onSaved }: {
  athlete: Athlete | null; clubs: Club[]; ligues: Ligue[];
  onClose: () => void; onSaved: () => void;
}) {
  const supabase = createClient();
  const { success, error } = useToast();
  const [saving, setSaving] = useState(false);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [form, setForm] = useState<AthleteForm>(athlete ? {
    full_name: athlete.full_name, email: athlete.email || '', tkd_code: athlete.tkd_code || '',
    role: athlete.role, club_id: athlete.club_id || '', ligue_id: athlete.ligue_id || '',
    is_active: athlete.is_active,
  } : EMPTY_ATHLETE);

  const set = (k: keyof AthleteForm, v: string | boolean) => {
    setForm(f => ({ ...f, [k]: v }));
    if (typeof v === 'string') setFormErrors(fe => ({ ...fe, [k]: '' }));
  };

  const handleSave = async () => {
    const { valid, errors } = validateMemberForm({ full_name: form.full_name, email: form.email || undefined, tkd_code: form.tkd_code });
    if (!valid) { setFormErrors(errors); error('Veuillez corriger les erreurs dans le formulaire.'); return; }
    setFormErrors({});
    setSaving(true);
    try {
      const payload = {
        full_name: form.full_name.trim(),
        email: form.email.trim() || null,
        tkd_code: form.tkd_code.trim() || null,
        role: form.role,
        club_id: form.club_id || null,
        ligue_id: form.ligue_id || null,
        is_active: form.is_active,
        updated_at: new Date().toISOString(),
      };
      if (athlete) {
        const { error: err } = await supabase.from('user_profiles').update(payload).eq('id', athlete.id);
        if (err) throw err;
        success('Membre mis à jour');
      } else {
        const { error: err } = await supabase.from('user_profiles').insert({
          ...payload, created_at: new Date().toISOString(),
        });
        if (err) throw err;
        success('Membre enregistré avec succès');
      }
      setTimeout(() => { onSaved(); onClose(); }, 500);
    } catch (e: any) { error(e?.message || 'Erreur lors de la sauvegarde'); }
    finally { setSaving(false); }
  };

  const fieldCls = (field: string) =>
    `w-full border rounded-lg px-3 py-2 text-sm text-navy-900 focus:outline-none focus:ring-2 bg-white transition-colors ${formErrors[field] ? 'border-red-400 focus:ring-red-300' : 'border-navy-200 focus:ring-primary-300'}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center">
              <UserPlus size={15} className="text-blue-600" />
            </div>
            <h2 className="text-base font-700 text-navy-900">{athlete ? 'Modifier le membre' : 'Enregistrer un membre'}</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors"><X size={16} /></button>
        </div>
        <div className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <InputField label="Nom complet" required>
                <input value={form.full_name} onChange={e => set('full_name', e.target.value)} className={fieldCls('full_name')} placeholder="Prénom Nom" />
              </InputField>
              {formErrors.full_name && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><span className="inline-block w-3 h-3 rounded-full bg-red-500 text-white text-center leading-3 text-[9px] font-bold">!</span>{formErrors.full_name}</p>}
            </div>
            <div>
              <InputField label="Email">
                <input type="email" value={form.email} onChange={e => set('email', e.target.value)} className={fieldCls('email')} placeholder="athlete@email.com" />
              </InputField>
              {formErrors.email && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><span className="inline-block w-3 h-3 rounded-full bg-red-500 text-white text-center leading-3 text-[9px] font-bold">!</span>{formErrors.email}</p>}
            </div>
            <div>
              <InputField label="Code TKD" hint="Format: TKD-XXXX">
                <input value={form.tkd_code} onChange={e => set('tkd_code', e.target.value)} className={fieldCls('tkd_code')} placeholder="TKD-1234" />
              </InputField>
              {formErrors.tkd_code && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><span className="inline-block w-3 h-3 rounded-full bg-red-500 text-white text-center leading-3 text-[9px] font-bold">!</span>{formErrors.tkd_code}</p>}
            </div>
            <InputField label="Rôle">
              <select value={form.role} onChange={e => set('role', e.target.value as FederationRole)} className={fieldCls('role')}>
                {MEMBER_ROLES.map(r => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
              </select>
            </InputField>
            <InputField label="Club">
              <select value={form.club_id} onChange={e => set('club_id', e.target.value)} className={fieldCls('club_id')}>
                <option value="">— Sélectionner un club —</option>
                {clubs.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </InputField>
            <InputField label="Ligue">
              <select value={form.ligue_id} onChange={e => set('ligue_id', e.target.value)} className={fieldCls('ligue_id')}>
                <option value="">— Sélectionner une ligue —</option>
                {ligues.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </InputField>
            <div className="flex items-center gap-3 pt-1">
              <button type="button" onClick={() => set('is_active', !form.is_active)} className="flex items-center gap-2 text-sm font-600 text-navy-700">
                {form.is_active
                  ? <ToggleRight size={22} className="text-green-500" />
                  : <ToggleLeft size={22} className="text-navy-300" />}
                {form.is_active ? 'Actif' : 'Inactif'}
              </button>
            </div>
          </div>
        </div>
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-navy-100 sticky bottom-0 bg-white">
          <button onClick={onClose} className="px-4 py-2 rounded-lg border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">Annuler</button>
          <button onClick={handleSave} disabled={saving} className="px-5 py-2 rounded-lg bg-blue-600 text-white text-sm font-600 hover:bg-blue-700 transition-colors disabled:opacity-60 flex items-center gap-2">
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
            {athlete ? 'Mettre à jour' : 'Enregistrer'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Club Modal ───────────────────────────────────────────────────────────────

function ClubModal({ club, ligues, onClose, onSaved }: {
  club: Club | null; ligues: Ligue[];
  onClose: () => void; onSaved: () => void;
}) {
  const supabase = createClient();
  const { success, error } = useToast();
  const [saving, setSaving] = useState(false);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [form, setForm] = useState<ClubForm>(club ? {
    name: club.name, code: club.code, ligue_id: club.ligue_id || '',
    president: club.president || '', phone: club.phone || '',
    email: club.email || '', address: club.address || '', logo_url: club.logo_url || '', status: club.status,
  } : EMPTY_CLUB);

  const set = (k: keyof ClubForm, v: string) => {
    setForm(f => ({ ...f, [k]: v }));
    setFormErrors(fe => ({ ...fe, [k]: '' }));
  };

  const handleSave = async () => {
    const { valid, errors } = validateClubForm({ name: form.name, code: form.code, phone: form.phone, email: form.email });
    if (!valid) { setFormErrors(errors); error('Veuillez corriger les erreurs dans le formulaire.'); return; }
    const logoUrl = form.logo_url.trim();
    if (logoUrl && !isValidOrganizationLogoUrl(logoUrl)) {
      setFormErrors({ logo_url: 'Saisissez une URL d’image HTTP ou HTTPS valide.' });
      error('Le lien du logo doit être une URL HTTP ou HTTPS valide.');
      return;
    }
    setFormErrors({});
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(), code: form.code.trim().toUpperCase(),
        ligue_id: form.ligue_id || null, president: form.president.trim() || null,
        phone: form.phone.trim() || null, email: form.email.trim() || null,
        address: form.address.trim() || null,
        ...(logoUrl ? { logo_url: logoUrl } : {}),
        status: form.status,
        updated_at: new Date().toISOString(),
      };
      if (club) {
        const { error: err } = await supabase.from('clubs').update(payload).eq('id', club.id);
        if (err) throw err;
        success('Club mis à jour');
      } else {
        const { error: err } = await supabase.from('clubs').insert({ ...payload, created_at: new Date().toISOString() });
        if (err) throw err;
        success('Club enregistré avec succès');
      }
      setTimeout(() => { onSaved(); onClose(); }, 500);
    } catch (e: any) { error(e?.message || 'Erreur lors de la sauvegarde'); }
    finally { setSaving(false); }
  };

  const fieldCls = (field: string) =>
    `w-full border rounded-lg px-3 py-2 text-sm text-navy-900 focus:outline-none focus:ring-2 bg-white transition-colors ${formErrors[field] ? 'border-red-400 focus:ring-red-300' : 'border-navy-200 focus:ring-primary-300'}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-secondary-100 flex items-center justify-center">
              <Building2 size={15} className="text-secondary-600" />
            </div>
            <h2 className="text-base font-700 text-navy-900">{club ? 'Modifier le club' : 'Enregistrer un club'}</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors"><X size={16} /></button>
        </div>
        <div className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <InputField label="Nom du club" required>
                <input value={form.name} onChange={e => set('name', e.target.value)} className={fieldCls('name')} placeholder="Club Sportif de..." />
              </InputField>
              {formErrors.name && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><span className="inline-block w-3 h-3 rounded-full bg-red-500 text-white text-center leading-3 text-[9px] font-bold">!</span>{formErrors.name}</p>}
            </div>
            <div>
              <InputField label="Code" required hint="Ex: CLB-01, TKD-CIV">
                <input value={form.code} onChange={e => set('code', e.target.value)} className={`${fieldCls('code')} uppercase`} placeholder="CLB-01" />
              </InputField>
              {formErrors.code && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><span className="inline-block w-3 h-3 rounded-full bg-red-500 text-white text-center leading-3 text-[9px] font-bold">!</span>{formErrors.code}</p>}
            </div>
            <InputField label="Ligue">
              <select value={form.ligue_id} onChange={e => set('ligue_id', e.target.value)} className={fieldCls('ligue_id')}>
                <option value="">— Sélectionner une ligue —</option>
                {ligues.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </InputField>
            <InputField label="Président">
              <input value={form.president} onChange={e => set('president', e.target.value)} className={fieldCls('president')} placeholder="Nom du président" />
            </InputField>
            <InputField label="Statut">
              <select value={form.status} onChange={e => set('status', e.target.value as EntityStatus)} className={fieldCls('status')}>
                {(['actif', 'inactif', 'suspendu'] as EntityStatus[]).map(s => (
                  <option key={s} value={s}>{ENTITY_STATUS_CONFIG[s].label}</option>
                ))}
              </select>
            </InputField>
            <div>
              <InputField label="Téléphone">
                <input value={form.phone} onChange={e => set('phone', e.target.value)} className={fieldCls('phone')} placeholder="+225 XX XX XX XX XX" />
              </InputField>
              {formErrors.phone && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><span className="inline-block w-3 h-3 rounded-full bg-red-500 text-white text-center leading-3 text-[9px] font-bold">!</span>{formErrors.phone}</p>}
            </div>
            <div>
              <InputField label="Email">
                <input type="email" value={form.email} onChange={e => set('email', e.target.value)} className={fieldCls('email')} placeholder="club@email.com" />
              </InputField>
              {formErrors.email && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><span className="inline-block w-3 h-3 rounded-full bg-red-500 text-white text-center leading-3 text-[9px] font-bold">!</span>{formErrors.email}</p>}
            </div>
            <div className="sm:col-span-2">
              <InputField label="Adresse">
                <input value={form.address} onChange={e => set('address', e.target.value)} className={fieldCls('address')} placeholder="Adresse complète..." />
              </InputField>
            </div>
            <div className="sm:col-span-2">
              <OrganizationLogoField
                entityType="club"
                value={form.logo_url}
                onChange={value => set('logo_url', value)}
                error={formErrors.logo_url}
                disabled={saving}
              />
            </div>
          </div>
        </div>
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-navy-100 sticky bottom-0 bg-white">
          <button onClick={onClose} className="px-4 py-2 rounded-lg border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">Annuler</button>
          <button onClick={handleSave} disabled={saving} className="px-5 py-2 rounded-lg bg-secondary-600 text-white text-sm font-600 hover:bg-secondary-700 transition-colors disabled:opacity-60 flex items-center gap-2">
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
            {club ? 'Mettre à jour' : 'Enregistrer'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function CompetitionRegistrationHub() {
  const { isAuthorized, isLoading: guardLoading } = useClubGuard(ALLOWED_ROLES);
  const { profile, isSuperAdmin } = useAuth();
  const { error: toastError, toasts, removeToast } = useToast();

  const [activeTab, setActiveTab] = useState<ActiveTab>('competitions');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);

  // Data
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [clubs, setClubs] = useState<Club[]>([]);
  const [ligues, setLigues] = useState<Ligue[]>([]);
  const [coaches, setCoaches] = useState<Athlete[]>([]);

  // Modals
  const [compModal, setCompModal] = useState<{ open: boolean; item: Competition | null }>({ open: false, item: null });
  const [athleteModal, setAthleteModal] = useState<{ open: boolean; item: Athlete | null }>({ open: false, item: null });
  const [clubModal, setClubModal] = useState<{ open: boolean; item: Club | null }>({ open: false, item: null });
  const [coachModal, setCoachModal] = useState<{ open: boolean; item: Athlete | null }>({ open: false, item: null });

  const supabase = createClient();

  // ── Fetch helpers ──────────────────────────────────────────────────────────

  const fetchCompetitions = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('competitions')
        .select('id, name, discipline:comp_type, level, date_start, date_end, registration_deadline, venue, city, organizer, status, max_participants:capacity, contact_email, contact_phone, description:instance_notes, created_at')
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      setCompetitions(data || []);
    } catch (e: any) { toastError(e?.message || 'Erreur chargement compétitions'); }
    finally { setLoading(false); }
  }, []);

  const fetchAthletes = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('user_profiles')
        .select('id, full_name, email, tkd_code, role, club_id, ligue_id, is_active, created_at')
        .in('role', ['athlete', 'maitre', 'arbitre'])
        .order('full_name', { ascending: true })
        .limit(200);
      if (error) throw error;
      setAthletes(data || []);
    } catch (e: any) { toastError(e?.message || 'Erreur chargement athlètes'); }
    finally { setLoading(false); }
  }, []);

  const fetchCoaches = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('user_profiles')
        .select('id, full_name, email, tkd_code, role, club_id, ligue_id, is_active, created_at')
        .eq('role', 'coach')
        .order('full_name', { ascending: true })
        .limit(200);
      if (error) throw error;
      setCoaches(data || []);
    } catch (e: any) { toastError(e?.message || 'Erreur chargement coachs'); }
    finally { setLoading(false); }
  }, []);

  const fetchClubs = useCallback(async () => {
    setLoading(true);
    try {
      const resultWithLogo = await supabase
        .from('clubs')
        .select('id, name, code, ligue_id, president, phone, email, address, logo_url, status, created_at')
        .order('name', { ascending: true })
        .limit(200);
      const missingLogoColumn = resultWithLogo.error &&
        (resultWithLogo.error.code === '42703' ||
          (resultWithLogo.error.message.includes('logo_url') && /column|schema cache|does not exist/i.test(resultWithLogo.error.message)));
      let error = resultWithLogo.error;
      let clubsData = (resultWithLogo.data || []) as Club[];
      if (missingLogoColumn) {
        const resultWithoutLogo = await supabase
          .from('clubs')
          .select('id, name, code, ligue_id, president, phone, email, address, status, created_at')
          .order('name', { ascending: true })
          .limit(200);
        error = resultWithoutLogo.error;
        clubsData = (resultWithoutLogo.data || []) as Club[];
      }
      if (error) throw error;
      setClubs(clubsData);
    } catch (e: any) { toastError(e?.message || 'Erreur chargement clubs'); }
    finally { setLoading(false); }
  }, []);

  const fetchLigues = useCallback(async () => {
    try {
      const { data } = await supabase.from('ligues').select('id, name, code').order('name');
      setLigues(data || []);
    } catch {}
  }, []);

  useEffect(() => {
    if (!isAuthorized) return;
    fetchLigues();
    fetchClubs();
    if (activeTab === 'competitions') fetchCompetitions();
    else if (activeTab === 'athletes') fetchAthletes();
    else if (activeTab === 'clubs') fetchClubs();
    else if (activeTab === 'coaches') fetchCoaches();
  }, [isAuthorized, activeTab]);

  // ── Delete helpers ─────────────────────────────────────────────────────────

  const deleteComp = async (id: string) => {
    if (!confirm('Supprimer cette compétition ?')) return;
    const { error } = await supabase.from('competitions').delete().eq('id', id);
    if (error) { toastError(error.message); return; }
    setCompetitions(prev => prev.filter(c => c.id !== id));
  };

  const deleteAthlete = async (id: string) => {
    if (!confirm('Supprimer ce membre ?')) return;
    const { error } = await supabase.from('user_profiles').delete().eq('id', id);
    if (error) { toastError(error.message); return; }
    setAthletes(prev => prev.filter(a => a.id !== id));
  };

  const deleteClub = async (id: string) => {
    if (!confirm('Supprimer ce club ?')) return;
    const { error } = await supabase.from('clubs').delete().eq('id', id);
    if (error) { toastError(error.message); return; }
    setClubs(prev => prev.filter(c => c.id !== id));
  };

  const deleteCoach = async (id: string) => {
    if (!confirm('Supprimer ce coach ?')) return;
    const { error } = await supabase.from('user_profiles').delete().eq('id', id);
    if (error) { toastError(error.message); return; }
    setCoaches(prev => prev.filter(c => c.id !== id));
  };

  // ── Filtered lists ─────────────────────────────────────────────────────────

  const q = search.toLowerCase();
  const filteredComps = competitions.filter(c =>
    c.name.toLowerCase().includes(q) || c.city?.toLowerCase().includes(q) || c.discipline.toLowerCase().includes(q)
  );
  const filteredAthletes = athletes.filter(a =>
    a.full_name.toLowerCase().includes(q) || a.email?.toLowerCase().includes(q) || a.tkd_code?.toLowerCase().includes(q)
  );
  const filteredClubs = clubs.filter(c =>
    c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q)
  );
  const filteredCoaches = coaches.filter(c =>
    c.full_name.toLowerCase().includes(q) || c.email?.toLowerCase().includes(q) || c.tkd_code?.toLowerCase().includes(q)
  );

  // ── Guard ──────────────────────────────────────────────────────────────────

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-[hsl(var(--background))]">
        <TopBar />
        <div className="flex items-center justify-center h-64">
          <RefreshCw size={24} className="animate-spin text-primary-500" />
        </div>
      </div>
    );
  }
  if (!isAuthorized) return null;

  // ── Tab config ─────────────────────────────────────────────────────────────

  const tabs: { key: ActiveTab; label: string; icon: React.ReactNode; count: number; color: string }[] = [
    { key: 'competitions', label: 'Compétitions', icon: <Trophy size={16} />, count: competitions.length, color: 'text-primary-600' },
    { key: 'athletes',     label: 'Athlètes',     icon: <Users size={16} />,   count: athletes.length,     color: 'text-blue-600' },
    { key: 'clubs',        label: 'Clubs',         icon: <Building2 size={16} />, count: clubs.length,     color: 'text-secondary-600' },
    { key: 'coaches',      label: 'Coachs',        icon: <UserCheck size={16} />, count: coaches.length,   color: 'text-purple-600' },
  ];

  return (
    <div className="min-h-screen bg-[hsl(var(--background))]">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Modals */}
      {compModal.open && (
        <CompetitionModal comp={compModal.item} onClose={() => setCompModal({ open: false, item: null })} onSaved={fetchCompetitions} />
      )}
      {athleteModal.open && (
        <AthleteModal athlete={athleteModal.item} clubs={clubs} ligues={ligues} onClose={() => setAthleteModal({ open: false, item: null })} onSaved={fetchAthletes} />
      )}
      {clubModal.open && (
        <ClubModal club={clubModal.item} ligues={ligues} onClose={() => setClubModal({ open: false, item: null })} onSaved={fetchClubs} />
      )}
      {coachModal.open && (
        <AthleteModal athlete={coachModal.item} clubs={clubs} ligues={ligues} onClose={() => setCoachModal({ open: false, item: null })} onSaved={fetchCoaches} />
      )}

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-800 text-navy-900">Compétitions & Inscriptions</h1>
            <p className="text-sm text-navy-500 mt-0.5">Créez des compétitions et enregistrez athlètes, clubs et coachs</p>
          </div>
          <div className="flex items-center gap-2">
            {activeTab === 'competitions' && (
              <button onClick={() => setCompModal({ open: true, item: null })} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 transition-colors shadow-sm">
                <Plus size={15} /> Nouvelle compétition
              </button>
            )}
            {activeTab === 'athletes' && (
              <button onClick={() => setAthleteModal({ open: true, item: null })} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-600 hover:bg-blue-700 transition-colors shadow-sm">
                <UserPlus size={15} /> Enregistrer un athlète
              </button>
            )}
            {activeTab === 'clubs' && (
              <button onClick={() => setClubModal({ open: true, item: null })} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-secondary-600 text-white text-sm font-600 hover:bg-secondary-700 transition-colors shadow-sm">
                <Plus size={15} /> Enregistrer un club
              </button>
            )}
            {activeTab === 'coaches' && (
              <button onClick={() => setCoachModal({ open: true, item: null })} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-purple-600 text-white text-sm font-600 hover:bg-purple-700 transition-colors shadow-sm">
                <UserPlus size={15} /> Enregistrer un coach
              </button>
            )}
          </div>
        </div>

        {/* KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {tabs.map(t => (
            <div key={t.key} className="bg-white rounded-xl border border-navy-100 px-4 py-3 flex items-center gap-3 shadow-sm">
              <div className={`w-9 h-9 rounded-lg bg-navy-50 flex items-center justify-center ${t.color}`}>{t.icon}</div>
              <div>
                <p className="text-xl font-800 text-navy-900">{t.count}</p>
                <p className="text-xs text-navy-500">{t.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Tabs + Search */}
        <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-4 pt-4 pb-0 border-b border-navy-100">
            <div className="flex gap-1 overflow-x-auto pb-0">
              {tabs.map(t => (
                <button
                  key={t.key}
                  onClick={() => { setActiveTab(t.key); setSearch(''); }}
                  className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-600 border-b-2 whitespace-nowrap transition-colors ${
                    activeTab === t.key
                      ? `border-primary-500 ${t.color}`
                      : 'border-transparent text-navy-500 hover:text-navy-700'
                  }`}
                >
                  {t.icon} {t.label}
                  <span className={`ml-1 px-1.5 py-0.5 rounded-full text-xs font-700 ${activeTab === t.key ? 'bg-primary-100 text-primary-700' : 'bg-navy-100 text-navy-500'}`}>{t.count}</span>
                </button>
              ))}
            </div>
            <div className="relative pb-3 sm:pb-0 sm:pr-4">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Rechercher..."
                className="pl-8 pr-3 py-2 border border-navy-200 rounded-lg text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-primary-300 w-full sm:w-52"
              />
            </div>
          </div>

          {/* Tab Content */}
          <div className="p-4">
            {loading ? (
              <div className="flex items-center justify-center py-16">
                <RefreshCw size={22} className="animate-spin text-primary-400" />
              </div>
            ) : (
              <>
                {/* ── Competitions Tab ── */}
                {activeTab === 'competitions' && (
                  <div className="space-y-3">
                    {filteredComps.length === 0 ? (
                      <div className="text-center py-16 text-navy-400">
                        <Trophy size={36} className="mx-auto mb-3 opacity-30" />
                        <p className="text-sm font-600">Aucune compétition trouvée</p>
                        <p className="text-xs mt-1">Créez votre première compétition</p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                        {filteredComps.map(comp => (
                          <div key={comp.id} className="border border-navy-100 rounded-xl p-4 hover:border-primary-200 hover:shadow-sm transition-all bg-white group">
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap mb-1">
                                  <span className={`text-xs font-600 px-2 py-0.5 rounded-full border ${DISCIPLINE_COLORS[comp.discipline as Discipline] || 'bg-gray-50 border-gray-200 text-gray-600'}`}>{comp.discipline}</span>
                                  <StatusBadge status={comp.status} type="comp" />
                                  <span className="text-xs text-navy-400 font-500">{comp.level}</span>
                                </div>
                                <h3 className="font-700 text-navy-900 text-sm truncate">{comp.name}</h3>
                                <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs text-navy-500">
                                  <span className="flex items-center gap-1"><Calendar size={11} />{formatDate(comp.date_start)}</span>
                                  {comp.city && <span className="flex items-center gap-1"><MapPin size={11} />{comp.city}</span>}
                                  {comp.max_participants && <span className="flex items-center gap-1"><Users size={11} />Max {comp.max_participants}</span>}
                                </div>
                              </div>
                              <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                                <button onClick={() => setCompModal({ open: true, item: comp })} className="p-1.5 rounded-lg hover:bg-primary-50 text-navy-400 hover:text-primary-600 transition-colors">
                                  <Edit2 size={13} />
                                </button>
                                {(isSuperAdmin || profile?.role === 'federation') && (
                                  <button onClick={() => deleteComp(comp.id)} className="p-1.5 rounded-lg hover:bg-red-50 text-navy-400 hover:text-red-500 transition-colors">
                                    <Trash2 size={13} />
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* ── Athletes Tab ── */}
                {activeTab === 'athletes' && (
                  <div className="overflow-x-auto">
                    {filteredAthletes.length === 0 ? (
                      <div className="text-center py-16 text-navy-400">
                        <Users size={36} className="mx-auto mb-3 opacity-30" />
                        <p className="text-sm font-600">Aucun athlète trouvé</p>
                        <p className="text-xs mt-1">Enregistrez votre premier athlète</p>
                      </div>
                    ) : (
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-navy-100">
                            <th className="text-left py-2.5 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Nom</th>
                            <th className="text-left py-2.5 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide hidden sm:table-cell">Code TKD</th>
                            <th className="text-left py-2.5 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Rôle</th>
                            <th className="text-left py-2.5 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide hidden md:table-cell">Email</th>
                            <th className="text-left py-2.5 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Statut</th>
                            <th className="py-2.5 px-3"></th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-navy-50">
                          {filteredAthletes.map(a => (
                            <tr key={a.id} className="hover:bg-navy-50/50 transition-colors group">
                              <td className="py-2.5 px-3 font-600 text-navy-900">{a.full_name}</td>
                              <td className="py-2.5 px-3 text-navy-500 hidden sm:table-cell font-mono text-xs">{a.tkd_code || '—'}</td>
                              <td className="py-2.5 px-3">
                                <span className="text-xs font-600 px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-700">{ROLE_LABELS[a.role]}</span>
                              </td>
                              <td className="py-2.5 px-3 text-navy-500 hidden md:table-cell">{a.email || '—'}</td>
                              <td className="py-2.5 px-3">
                                <span className={`text-xs font-600 px-2 py-0.5 rounded-full border ${a.is_active ? 'bg-green-50 border-green-200 text-green-700' : 'bg-navy-50 border-navy-200 text-navy-500'}`}>
                                  {a.is_active ? 'Actif' : 'Inactif'}
                                </span>
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                  <button onClick={() => setAthleteModal({ open: true, item: a })} className="p-1.5 rounded-lg hover:bg-blue-50 text-navy-400 hover:text-blue-600 transition-colors"><Edit2 size={13} /></button>
                                  {(isSuperAdmin || profile?.role === 'federation') && (
                                    <button onClick={() => deleteAthlete(a.id)} className="p-1.5 rounded-lg hover:bg-red-50 text-navy-400 hover:text-red-500 transition-colors"><Trash2 size={13} /></button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}

                {/* ── Clubs Tab ── */}
                {activeTab === 'clubs' && (
                  <div className="space-y-3">
                    {filteredClubs.length === 0 ? (
                      <div className="text-center py-16 text-navy-400">
                        <Building2 size={36} className="mx-auto mb-3 opacity-30" />
                        <p className="text-sm font-600">Aucun club trouvé</p>
                        <p className="text-xs mt-1">Enregistrez votre premier club</p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {filteredClubs.map(club => (
                          <div key={club.id} className="border border-navy-100 rounded-xl p-4 hover:border-secondary-200 hover:shadow-sm transition-all bg-white group">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex flex-1 min-w-0 items-start gap-3">
                                <EntityVisual kind="club" name={club.name} imageUrl={club.logo_url} className="h-10 w-10 shrink-0 border border-navy-100 bg-secondary-50" />
                                <div className="min-w-0">
                                <div className="flex items-center gap-2 mb-1">
                                  <span className="text-xs font-700 text-navy-400 font-mono">{club.code}</span>
                                  <StatusBadge status={club.status} type="entity" />
                                </div>
                                <h3 className="font-700 text-navy-900 text-sm truncate">{club.name}</h3>
                                {club.president && <p className="text-xs text-navy-500 mt-1 truncate">{club.president}</p>}
                                <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2 text-xs text-navy-400">
                                  {club.phone && <span className="flex items-center gap-1"><Phone size={10} />{club.phone}</span>}
                                  {club.email && <span className="flex items-center gap-1 truncate"><Mail size={10} />{club.email}</span>}
                                </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                                <button onClick={() => setClubModal({ open: true, item: club })} className="p-1.5 rounded-lg hover:bg-secondary-50 text-navy-400 hover:text-secondary-600 transition-colors"><Edit2 size={13} /></button>
                                {(isSuperAdmin || profile?.role === 'federation') && (
                                  <button onClick={() => deleteClub(club.id)} className="p-1.5 rounded-lg hover:bg-red-50 text-navy-400 hover:text-red-500 transition-colors"><Trash2 size={13} /></button>
                                )}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* ── Coaches Tab ── */}
                {activeTab === 'coaches' && (
                  <div className="overflow-x-auto">
                    {filteredCoaches.length === 0 ? (
                      <div className="text-center py-16 text-navy-400">
                        <UserCheck size={36} className="mx-auto mb-3 opacity-30" />
                        <p className="text-sm font-600">Aucun coach trouvé</p>
                        <p className="text-xs mt-1">Enregistrez votre premier coach</p>
                      </div>
                    ) : (
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-navy-100">
                            <th className="text-left py-2.5 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Nom</th>
                            <th className="text-left py-2.5 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide hidden sm:table-cell">Code TKD</th>
                            <th className="text-left py-2.5 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide hidden md:table-cell">Email</th>
                            <th className="text-left py-2.5 px-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Statut</th>
                            <th className="py-2.5 px-3"></th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-navy-50">
                          {filteredCoaches.map(c => (
                            <tr key={c.id} className="hover:bg-navy-50/50 transition-colors group">
                              <td className="py-2.5 px-3 font-600 text-navy-900">{c.full_name}</td>
                              <td className="py-2.5 px-3 text-navy-500 hidden sm:table-cell font-mono text-xs">{c.tkd_code || '—'}</td>
                              <td className="py-2.5 px-3 text-navy-500 hidden md:table-cell">{c.email || '—'}</td>
                              <td className="py-2.5 px-3">
                                <span className={`text-xs font-600 px-2 py-0.5 rounded-full border ${c.is_active ? 'bg-green-50 border-green-200 text-green-700' : 'bg-navy-50 border-navy-200 text-navy-500'}`}>
                                  {c.is_active ? 'Actif' : 'Inactif'}
                                </span>
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                  <button onClick={() => setCoachModal({ open: true, item: c })} className="p-1.5 rounded-lg hover:bg-purple-50 text-navy-400 hover:text-purple-600 transition-colors"><Edit2 size={13} /></button>
                                  {(isSuperAdmin || profile?.role === 'federation') && (
                                    <button onClick={() => deleteCoach(c.id)} className="p-1.5 rounded-lg hover:bg-red-50 text-navy-400 hover:text-red-500 transition-colors"><Trash2 size={13} /></button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
