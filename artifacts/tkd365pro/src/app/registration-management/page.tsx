'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useClubGuard } from '@/hooks/useClubGuard';
import type { FederationRole } from '@/contexts/AuthContext';
import { Building2, Users, MapPin, Plus, Search, X, Save, RefreshCw, Edit2, CheckCircle2, AlertCircle, Clock, Filter, Phone, Mail, Shield, ToggleLeft, ToggleRight, Globe } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';
import { validateLigueForm, validateClubForm, validateMemberForm } from '@/lib/validation';
import OrganizationLogoField, { isValidOrganizationLogoUrl } from '@/components/OrganizationLogoField';


// ─── Types ────────────────────────────────────────────────────────────────────

type ActiveTab = 'ligues' | 'clubs' | 'athletes';
type EntityStatus = 'actif' | 'inactif' | 'suspendu';
type RegistrationStatus = 'pending' | 'approved' | 'rejected';

interface Ligue {
  id: string;
  name: string;
  code: string;
  region: string;
  president: string;
  phone: string;
  email: string;
  address: string;
  logo_url: string | null;
  status: EntityStatus;
  clubs_count?: number;
  created_at: string;
}

interface Club {
  id: string;
  name: string;
  code: string;
  ligue_id: string | null;
  ligue_name: string;
  president: string;
  phone: string;
  email: string;
  address: string;
  logo_url: string | null;
  status: EntityStatus;
  disciplines: string[];
  founded: string;
  created_at: string;
}

interface Athlete {
  id: string;
  full_name: string;
  email: string;
  tkd_code: string | null;
  role: FederationRole;
  club_id: string | null;
  club_name?: string;
  ligue_id: string | null;
  ligue_name?: string;
  is_active: boolean;
  created_at: string;
}

interface LigueForm {
  name: string;
  code: string;
  region: string;
  president: string;
  phone: string;
  email: string;
  address: string;
  logo_url: string;
  status: EntityStatus;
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
  founded: string;
  disciplines: string[];
  status: EntityStatus;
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

// ─── Constants ────────────────────────────────────────────────────────────────

const ALLOWED_ROLES: FederationRole[] = ['federation', 'ligue', 'club'];
const DISCIPLINES = ['Kyorugi', 'Poomsae', 'Casse'];
const ATHLETE_ROLES: FederationRole[] = ['athlete', 'coach', 'arbitre', 'maitre'];

const STATUS_CONFIG: Record<EntityStatus, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  actif:    { label: 'Actif',     color: 'text-green-700',  bg: 'bg-green-50 border border-green-200',  icon: CheckCircle2 },
  inactif:  { label: 'Inactif',   color: 'text-navy-500',   bg: 'bg-navy-50 border border-navy-200',    icon: Clock },
  suspendu: { label: 'Suspendu',  color: 'text-red-700',    bg: 'bg-red-50 border border-red-200',      icon: AlertCircle },
};

const ROLE_LABELS: Record<FederationRole, string> = {
  federation: 'Fédération', ligue: 'Ligue', club: 'Club',
  coach: 'Coach', arbitre: 'Arbitre', maitre: 'Maître', athlete: 'Athlète',
};

const EMPTY_LIGUE: LigueForm = { name: '', code: '', region: '', president: '', phone: '', email: '', address: '', logo_url: '', status: 'actif' };
const EMPTY_CLUB: ClubForm = { name: '', code: '', ligue_id: '', president: '', phone: '', email: '', address: '', logo_url: '', founded: '', disciplines: [], status: 'actif' };
const EMPTY_ATHLETE: AthleteForm = { full_name: '', email: '', tkd_code: '', role: 'athlete', club_id: '', ligue_id: '', is_active: true };

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDate(d?: string | null) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

function StatusBadge({ status }: { status: EntityStatus }) {
  const cfg = STATUS_CONFIG[status];
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 border ${cfg.bg} ${cfg.color}`}>
      <Icon size={10} />
      {cfg.label}
    </span>
  );
}

// ─── Ligue Modal ──────────────────────────────────────────────────────────────

function LigueModal({ ligue, onClose, onSaved }: { ligue: Ligue | null; onClose: () => void; onSaved: () => void }) {
  const supabase = createClient();
  const { success, error } = useToast();
  const [saving, setSaving] = useState(false);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [form, setForm] = useState<LigueForm>(ligue ? {
    name: ligue.name, code: ligue.code, region: ligue.region,
    president: ligue.president, phone: ligue.phone, email: ligue.email,
    address: ligue.address, logo_url: ligue.logo_url ?? '', status: ligue.status,
  } : EMPTY_LIGUE);

  const set = (k: keyof LigueForm, v: string) => {
    setForm(f => ({ ...f, [k]: v }));
    setFormErrors(fe => ({ ...fe, [k]: '' }));
  };

  const handleSave = async () => {
    const { valid, errors } = validateLigueForm({ name: form.name, code: form.code, phone: form.phone, email: form.email });
    if (!valid) { setFormErrors(errors); error('Veuillez corriger les erreurs dans le formulaire.'); return; }
    const logoUrl = form.logo_url.trim();
    if (!ligue && !logoUrl) {
      setFormErrors({ logo_url: 'Le logo est obligatoire pour créer une ligue.' });
      error('Ajoutez le logo de la ligue avant de continuer.');
      return;
    }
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
        region: form.region.trim(), president: form.president.trim(),
        phone: form.phone.trim(), email: form.email.trim(),
        address: form.address.trim(), logo_url: logoUrl || null, status: form.status,
        updated_at: new Date().toISOString(),
      };
      if (ligue) {
        const { error: err } = await supabase.from('ligues').update(payload).eq('id', ligue.id);
        if (err) throw err;
        success('Ligue mise à jour avec succès');
      } else {
        const { error: err } = await supabase.from('ligues').insert({ ...payload, created_at: new Date().toISOString() });
        if (err) throw err;
        success('Ligue créée avec succès');
      }
      setTimeout(() => { onSaved(); onClose(); }, 600);
    } catch (e: any) { error(e?.message || 'Erreur lors de la sauvegarde'); }
    finally { setSaving(false); }
  };

  const inputCls = (field: string) =>
    `w-full border rounded-lg px-3 py-2 text-sm text-navy-900 focus:outline-none focus:ring-2 transition-colors ${formErrors[field] ? 'border-red-400 focus:ring-red-300' : 'border-navy-200 focus:ring-primary-300'}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center">
              <MapPin size={15} className="text-blue-600" />
            </div>
            <h2 className="text-base font-700 text-navy-900">{ligue ? 'Modifier la ligue' : 'Créer une ligue'}</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors"><X size={16} /></button>
        </div>
        <div className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1">Nom de la ligue *</label>
              <input value={form.name} onChange={e => set('name', e.target.value)} className={inputCls('name')} placeholder="Ligue Régionale..." />
              {formErrors.name && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{formErrors.name}</p>}
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1">Code *</label>
              <input value={form.code} onChange={e => set('code', e.target.value)} className={`${inputCls('code')} uppercase`} placeholder="LIG-01" />
              {formErrors.code && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{formErrors.code}</p>}
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1">Région</label>
              <input value={form.region} onChange={e => set('region', e.target.value)} className={inputCls('region')} placeholder="Nord, Sud..." />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1">Président</label>
              <input value={form.president} onChange={e => set('president', e.target.value)} className={inputCls('president')} placeholder="Nom du président" />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1">Téléphone</label>
              <input value={form.phone} onChange={e => set('phone', e.target.value)} className={inputCls('phone')} placeholder="+225 XX XX XX XX XX" />
              {formErrors.phone && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{formErrors.phone}</p>}
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1">Email</label>
              <input type="email" value={form.email} onChange={e => set('email', e.target.value)} className={inputCls('email')} placeholder="contact@ligue.ci" />
              {formErrors.email && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{formErrors.email}</p>}
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-600 text-navy-600 mb-1">Adresse</label>
              <input value={form.address} onChange={e => set('address', e.target.value)} className={inputCls('address')} placeholder="Adresse complète" />
            </div>
            <div className="sm:col-span-2">
              <OrganizationLogoField
                entityType="ligue"
                value={form.logo_url}
                onChange={value => set('logo_url', value)}
                required={!ligue}
                error={formErrors.logo_url}
                disabled={saving}
              />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1">Statut</label>
              <select value={form.status} onChange={e => set('status', e.target.value as EntityStatus)} className={inputCls('status')}>
                <option value="actif">Actif</option>
                <option value="inactif">Inactif</option>
                <option value="suspendu">Suspendu</option>
              </select>
            </div>
          </div>
        </div>
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-navy-100 bg-navy-50/50">
          <button onClick={onClose} className="px-4 py-2 text-sm font-600 text-navy-600 hover:bg-navy-100 rounded-lg transition-colors">Annuler</button>
          <button onClick={handleSave} disabled={saving} className="flex items-center gap-2 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white text-sm font-600 rounded-lg transition-colors disabled:opacity-60">
            <Save size={14} />{saving ? 'Enregistrement...' : 'Enregistrer'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Club Modal ───────────────────────────────────────────────────────────────

function ClubModal({ club, ligues, onClose, onSaved }: { club: Club | null; ligues: Ligue[]; onClose: () => void; onSaved: () => void }) {
  const supabase = createClient();
  const { success, error } = useToast();
  const [saving, setSaving] = useState(false);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [form, setForm] = useState<ClubForm>(club ? {
    name: club.name, code: club.code, ligue_id: club.ligue_id || '',
    president: club.president, phone: club.phone, email: club.email,
    address: club.address, logo_url: club.logo_url ?? '', founded: club.founded, disciplines: club.disciplines, status: club.status,
  } : EMPTY_CLUB);

  const set = (k: keyof ClubForm, v: string) => {
    setForm(f => ({ ...f, [k]: v }));
    setFormErrors(fe => ({ ...fe, [k]: '' }));
  };
  const toggleDisc = (d: string) => setForm(f => ({ ...f, disciplines: f.disciplines.includes(d) ? f.disciplines.filter(x => x !== d) : [...f.disciplines, d] }));

  const handleSave = async () => {
    const { valid, errors } = validateClubForm({ name: form.name, code: form.code, phone: form.phone, email: form.email, founded: form.founded });
    if (!valid) { setFormErrors(errors); error('Veuillez corriger les erreurs dans le formulaire.'); return; }
    const logoUrl = form.logo_url.trim();
    if (!club && !logoUrl) {
      setFormErrors({ logo_url: 'Le logo est obligatoire pour créer un club.' });
      error('Ajoutez le logo du club avant de continuer.');
      return;
    }
    if (logoUrl && !isValidOrganizationLogoUrl(logoUrl)) {
      setFormErrors({ logo_url: 'Saisissez une URL d’image HTTP ou HTTPS valide.' });
      error('Le lien du logo doit être une URL HTTP ou HTTPS valide.');
      return;
    }
    setFormErrors({});
    setSaving(true);
    try {
      const selectedLigue = ligues.find(l => l.id === form.ligue_id);
      const payload = {
        name: form.name.trim(), code: form.code.trim().toUpperCase(),
        ligue_id: form.ligue_id || null, ligue_name: selectedLigue?.name || '',
        president: form.president.trim(), phone: form.phone.trim(),
        email: form.email.trim(), address: form.address.trim(), logo_url: logoUrl || null,
        founded: form.founded.trim(), disciplines: form.disciplines,
        status: form.status, updated_at: new Date().toISOString(),
      };
      if (club) {
        const { error: err } = await supabase.from('clubs').update(payload).eq('id', club.id);
        if (err) throw err;
        success('Club mis à jour avec succès');
      } else {
        const { error: err } = await supabase.from('clubs').insert({ ...payload, created_at: new Date().toISOString() });
        if (err) throw err;
        success('Club créé avec succès');
      }
      setTimeout(() => { onSaved(); onClose(); }, 600);
    } catch (e: any) { error(e?.message || 'Erreur lors de la sauvegarde'); }
    finally { setSaving(false); }
  };

  const inputCls = (field: string) =>
    `w-full border rounded-lg px-3 py-2 text-sm text-navy-900 focus:outline-none focus:ring-2 transition-colors ${formErrors[field] ? 'border-red-400 focus:ring-red-300' : 'border-navy-200 focus:ring-primary-300'}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-secondary-100 flex items-center justify-center">
              <Building2 size={15} className="text-secondary-600" />
            </div>
            <h2 className="text-base font-700 text-navy-900">{club ? 'Modifier le club' : 'Créer un club'}</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors"><X size={16} /></button>
        </div>
        <div className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1">Nom du club *</label>
              <input value={form.name} onChange={e => set('name', e.target.value)} className={inputCls('name')} placeholder="Club Taekwondo..." />
              {formErrors.name && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{formErrors.name}</p>}
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1">Code *</label>
              <input value={form.code} onChange={e => set('code', e.target.value)} className={`${inputCls('code')} uppercase`} placeholder="CLB-01" />
              {formErrors.code && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{formErrors.code}</p>}
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1">Ligue</label>
              <select value={form.ligue_id} onChange={e => set('ligue_id', e.target.value)} className={inputCls('ligue_id')}>
                <option value="">— Sélectionner une ligue —</option>
                {ligues.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1">Président</label>
              <input value={form.president} onChange={e => set('president', e.target.value)} className={inputCls('president')} placeholder="Nom du président" />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1">Téléphone</label>
              <input value={form.phone} onChange={e => set('phone', e.target.value)} className={inputCls('phone')} placeholder="+225 XX XX XX XX XX" />
              {formErrors.phone && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{formErrors.phone}</p>}
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1">Email</label>
              <input type="email" value={form.email} onChange={e => set('email', e.target.value)} className={inputCls('email')} placeholder="contact@club.ci" />
              {formErrors.email && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{formErrors.email}</p>}
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1">Adresse</label>
              <input value={form.address} onChange={e => set('address', e.target.value)} className={inputCls('address')} placeholder="Adresse complète" />
            </div>
            <div className="sm:col-span-2">
              <OrganizationLogoField
                entityType="club"
                value={form.logo_url}
                onChange={value => set('logo_url', value)}
                required={!club}
                error={formErrors.logo_url}
                disabled={saving}
              />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1">Année de fondation</label>
              <input value={form.founded} onChange={e => set('founded', e.target.value)} className={inputCls('founded')} placeholder="2010" />
              {formErrors.founded && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{formErrors.founded}</p>}
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-600 text-navy-600 mb-2">Disciplines</label>
              <div className="flex flex-wrap gap-2">
                {DISCIPLINES.map(d => (
                  <button key={d} onClick={() => toggleDisc(d)} className={`px-3 py-1.5 rounded-lg text-xs font-600 border transition-colors ${form.disciplines.includes(d) ? 'bg-primary-600 text-white border-primary-600' : 'bg-white text-navy-600 border-navy-200 hover:border-primary-300'}`}>{d}</button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1">Statut</label>
              <select value={form.status} onChange={e => set('status', e.target.value as EntityStatus)} className={inputCls('status')}>
                <option value="actif">Actif</option>
                <option value="inactif">Inactif</option>
                <option value="suspendu">Suspendu</option>
              </select>
            </div>
          </div>
        </div>
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-navy-100 bg-navy-50/50">
          <button onClick={onClose} className="px-4 py-2 text-sm font-600 text-navy-600 hover:bg-navy-100 rounded-lg transition-colors">Annuler</button>
          <button onClick={handleSave} disabled={saving} className="flex items-center gap-2 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white text-sm font-600 rounded-lg transition-colors disabled:opacity-60">
            <Save size={14} />{saving ? 'Enregistrement...' : 'Enregistrer'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Athlete Modal ────────────────────────────────────────────────────────────

function AthleteModal({ athlete, clubs, ligues, onClose, onSaved }: { athlete: Athlete | null; clubs: Club[]; ligues: Ligue[]; onClose: () => void; onSaved: () => void }) {
  const supabase = createClient();
  const { success, error } = useToast();
  const [saving, setSaving] = useState(false);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [form, setForm] = useState<AthleteForm>(athlete ? {
    full_name: athlete.full_name, email: athlete.email, tkd_code: athlete.tkd_code || '',
    role: athlete.role, club_id: athlete.club_id || '', ligue_id: athlete.ligue_id || '',
    is_active: athlete.is_active,
  } : EMPTY_ATHLETE);

  const set = (k: keyof AthleteForm, v: string | boolean) => {
    setForm(f => ({ ...f, [k]: v }));
    if (typeof v === 'string') setFormErrors(fe => ({ ...fe, [k]: '' }));
  };

  const handleSave = async () => {
    const { valid, errors } = validateMemberForm({ full_name: form.full_name, email: form.email, tkd_code: form.tkd_code });
    if (!valid) { setFormErrors(errors); error('Veuillez corriger les erreurs dans le formulaire.'); return; }
    setFormErrors({});
    setSaving(true);
    try {
      const payload = {
        full_name: form.full_name.trim(),
        email: form.email.trim().toLowerCase(),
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
        success('Profil mis à jour avec succès');
      } else {
        error('La création de compte nécessite une invitation via le module Comptes.');
        setSaving(false);
        return;
      }
      setTimeout(() => { onSaved(); onClose(); }, 600);
    } catch (e: any) { error(e?.message || 'Erreur lors de la sauvegarde'); }
    finally { setSaving(false); }
  };

  const inputCls = (field: string) =>
    `w-full border rounded-lg px-3 py-2 text-sm text-navy-900 focus:outline-none focus:ring-2 transition-colors ${formErrors[field] ? 'border-red-400 focus:ring-red-300' : 'border-navy-200 focus:ring-primary-300'}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-purple-100 flex items-center justify-center">
              <Users size={15} className="text-purple-600" />
            </div>
            <h2 className="text-base font-700 text-navy-900">{athlete ? 'Modifier le profil' : 'Inscrire un membre'}</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors"><X size={16} /></button>
        </div>
        <div className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-600 text-navy-600 mb-1">Nom complet *</label>
              <input value={form.full_name} onChange={e => set('full_name', e.target.value)} className={inputCls('full_name')} placeholder="Prénom Nom" />
              {formErrors.full_name && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{formErrors.full_name}</p>}
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1">Email *</label>
              <input type="email" value={form.email} onChange={e => set('email', e.target.value)} className={inputCls('email')} placeholder="email@exemple.ci" />
              {formErrors.email && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{formErrors.email}</p>}
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1">Code TKD</label>
              <input value={form.tkd_code} onChange={e => set('tkd_code', e.target.value)} className={inputCls('tkd_code')} placeholder="TKD-1234" />
              {formErrors.tkd_code && <p className="text-xs text-red-600 mt-1 flex items-center gap-1"><AlertCircle size={11} />{formErrors.tkd_code}</p>}
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1">Rôle</label>
              <select value={form.role} onChange={e => set('role', e.target.value as FederationRole)} className={inputCls('role')}>
                {ATHLETE_ROLES.map(r => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1">Club</label>
              <select value={form.club_id} onChange={e => set('club_id', e.target.value)} className={inputCls('club_id')}>
                <option value="">— Aucun club —</option>
                {clubs.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1">Ligue</label>
              <select value={form.ligue_id} onChange={e => set('ligue_id', e.target.value)} className={inputCls('ligue_id')}>
                <option value="">— Aucune ligue —</option>
                {ligues.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2 flex items-center gap-3">
              <button onClick={() => set('is_active', !form.is_active)} className="flex items-center gap-2 text-sm font-600 text-navy-700">
                {form.is_active ? <ToggleRight size={22} className="text-green-600" /> : <ToggleLeft size={22} className="text-navy-400" />}
                Compte actif
              </button>
            </div>
          </div>
          {!athlete && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg">
              <p className="text-xs text-amber-700 font-500">
                <strong>Note :</strong> Pour créer un nouveau compte, utilisez le module <strong>Gestion des Comptes</strong> qui envoie une invitation par email. Ici vous pouvez modifier les profils existants.
              </p>
            </div>
          )}
        </div>
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-navy-100 bg-navy-50/50">
          <button onClick={onClose} className="px-4 py-2 text-sm font-600 text-navy-600 hover:bg-navy-100 rounded-lg transition-colors">Annuler</button>
          {athlete && (
            <button onClick={handleSave} disabled={saving} className="flex items-center gap-2 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white text-sm font-600 rounded-lg transition-colors disabled:opacity-60">
              <Save size={14} />{saving ? 'Enregistrement...' : 'Enregistrer'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function RegistrationManagementPage() {
  const supabase = createClient();
  const { profile, isSuperAdmin } = useAuth();
  const { toasts, addToast, removeToast, success, error } = useToast();
  const { isAuthorized, isLoading } = useClubGuard(['federation', 'ligue', 'club']);

  const [activeTab, setActiveTab] = useState<ActiveTab>('ligues');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<EntityStatus | 'all'>('all');
  const [loading, setLoading] = useState(false);

  const [ligues, setLigues] = useState<Ligue[]>([]);
  const [clubs, setClubs] = useState<Club[]>([]);
  const [athletes, setAthletes] = useState<Athlete[]>([]);

  const [showLigueModal, setShowLigueModal] = useState(false);
  const [showClubModal, setShowClubModal] = useState(false);
  const [showAthleteModal, setShowAthleteModal] = useState(false);
  const [editingLigue, setEditingLigue] = useState<Ligue | null>(null);
  const [editingClub, setEditingClub] = useState<Club | null>(null);
  const [editingAthlete, setEditingAthlete] = useState<Athlete | null>(null);

  // Role-based tab visibility
  const canManageLigues = isSuperAdmin || profile?.role === 'federation';
  const canManageClubs = isSuperAdmin || profile?.role === 'federation' || profile?.role === 'ligue';
  const canManageAthletes = isSuperAdmin || ['federation', 'ligue', 'club'].includes(profile?.role || '');

  // ── Fetch data ──────────────────────────────────────────────────────────────

  const fetchLigues = useCallback(async () => {
    setLoading(true);
    const { data, error: err } = await supabase.from('ligues').select('*').order('name');
    if (err) addToast({ type: 'error', message: err.message });
    else setLigues((data || []) as Ligue[]);
    setLoading(false);
  }, []);

  const fetchClubs = useCallback(async () => {
    setLoading(true);
    let query = supabase.from('clubs').select('*').order('name');
    // Club admins only see their own club
    if (!isSuperAdmin && profile?.role === 'club' && profile?.clubId) {
      query = query.eq('id', profile.clubId);
    }
    // Ligue admins only see clubs in their ligue
    if (!isSuperAdmin && profile?.role === 'ligue' && profile?.ligueId) {
      query = query.eq('ligue_id', profile.ligueId);
    }
    const { data, error: err } = await query;
    if (err) addToast({ type: 'error', message: err.message });
    else setClubs((data || []) as Club[]);
    setLoading(false);
  }, [isSuperAdmin, profile]);

  const fetchAthletes = useCallback(async () => {
    setLoading(true);
    let query = supabase.from('user_profiles').select('*').in('role', ['athlete', 'coach', 'arbitre', 'maitre']).order('full_name');
    if (!isSuperAdmin && profile?.role === 'club' && profile?.clubId) {
      query = query.eq('club_id', profile.clubId);
    }
    if (!isSuperAdmin && profile?.role === 'ligue' && profile?.ligueId) {
      query = query.eq('ligue_id', profile.ligueId);
    }
    const { data, error: err } = await query;
    if (err) addToast({ type: 'error', message: err.message });
    else setAthletes((data || []) as Athlete[]);
    setLoading(false);
  }, [isSuperAdmin, profile]);

  useEffect(() => {
    if (!isAuthorized && !isSuperAdmin) return;
    if (activeTab === 'ligues') fetchLigues();
    else if (activeTab === 'clubs') { fetchLigues(); fetchClubs(); }
    else if (activeTab === 'athletes') { fetchLigues(); fetchClubs(); fetchAthletes(); }
  }, [activeTab, isAuthorized, isSuperAdmin]);

  // ── Filtered data ───────────────────────────────────────────────────────────

  const filteredLigues = ligues.filter(l => {
    const matchSearch = !search || l.name.toLowerCase().includes(search.toLowerCase()) || l.code.toLowerCase().includes(search.toLowerCase()) || l.region.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === 'all' || l.status === statusFilter;
    return matchSearch && matchStatus;
  });

  const filteredClubs = clubs.filter(c => {
    const matchSearch = !search || c.name.toLowerCase().includes(search.toLowerCase()) || c.code.toLowerCase().includes(search.toLowerCase()) || c.ligue_name.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === 'all' || c.status === statusFilter;
    return matchSearch && matchStatus;
  });

  const filteredAthletes = athletes.filter(a => {
    const matchSearch = !search || a.full_name.toLowerCase().includes(search.toLowerCase()) || (a.email || '').toLowerCase().includes(search.toLowerCase()) || (a.tkd_code || '').toLowerCase().includes(search.toLowerCase());
    return matchSearch;
  });

  // ── Toggle status ───────────────────────────────────────────────────────────

  const toggleLigueStatus = async (ligue: Ligue) => {
    const newStatus: EntityStatus = ligue.status === 'actif' ? 'inactif' : 'actif';
    const { error: err } = await supabase.from('ligues').update({ status: newStatus }).eq('id', ligue.id);
    if (err) addToast({ type: 'error', message: err.message });
    else { addToast({ type: 'success', message: `Ligue ${newStatus === 'actif' ? 'activée' : 'désactivée'}` }); fetchLigues(); }
  };

  const toggleClubStatus = async (club: Club) => {
    const newStatus: EntityStatus = club.status === 'actif' ? 'inactif' : 'actif';
    const { error: err } = await supabase.from('clubs').update({ status: newStatus }).eq('id', club.id);
    if (err) addToast({ type: 'error', message: err.message });
    else { addToast({ type: 'success', message: `Club ${newStatus === 'actif' ? 'activé' : 'désactivé'}` }); fetchClubs(); }
  };

  const toggleAthleteStatus = async (athlete: Athlete) => {
    const { error: err } = await supabase.from('user_profiles').update({ is_active: !athlete.is_active }).eq('id', athlete.id);
    if (err) addToast({ type: 'error', message: err.message });
    else { addToast({ type: 'success', message: `Compte ${!athlete.is_active ? 'activé' : 'désactivé'}` }); fetchAthletes(); }
  };

  // ── Loading / Auth guard ────────────────────────────────────────────────────

  if (isLoading) {
    return (
      <div className="min-h-screen bg-navy-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-primary-200 border-t-primary-600 rounded-full animate-spin" />
          <p className="text-sm text-navy-500 font-500">Chargement...</p>
        </div>
      </div>
    );
  }

  if (!isAuthorized && !isSuperAdmin) return null;

  // ── Tab definitions ─────────────────────────────────────────────────────────

  const tabs: { key: ActiveTab; label: string; icon: React.ElementType; count: number; visible: boolean }[] = [
    { key: 'ligues',   label: 'Ligues',   icon: MapPin,     count: ligues.length,   visible: canManageLigues },
    { key: 'clubs',    label: 'Clubs',    icon: Building2,  count: clubs.length,    visible: canManageClubs },
    { key: 'athletes', label: 'Membres',  icon: Users,      count: athletes.length, visible: canManageAthletes },
  ];

  const visibleTabs = tabs.filter(t => t.visible);

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Header */}
      <div className="bg-white border-b border-navy-100 px-4 sm:px-6 lg:px-8 py-5">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary-100 flex items-center justify-center shrink-0">
                <Shield size={20} className="text-primary-600" />
              </div>
              <div>
                <h1 className="text-xl font-700 text-navy-900">Gestion des Inscriptions</h1>
                <p className="text-sm text-navy-500 mt-0.5">Inscription et gestion des ligues, clubs et membres</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {activeTab === 'ligues' && canManageLigues && (
                <button onClick={() => { setEditingLigue(null); setShowLigueModal(true); }} className="flex items-center gap-2 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white text-sm font-600 rounded-lg transition-colors">
                  <Plus size={15} />Nouvelle ligue
                </button>
              )}
              {activeTab === 'clubs' && canManageClubs && (
                <button onClick={() => { setEditingClub(null); setShowClubModal(true); }} className="flex items-center gap-2 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white text-sm font-600 rounded-lg transition-colors">
                  <Plus size={15} />Nouveau club
                </button>
              )}
              {activeTab === 'athletes' && canManageAthletes && (
                <button onClick={() => { setEditingAthlete(null); setShowAthleteModal(true); }} className="flex items-center gap-2 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white text-sm font-600 rounded-lg transition-colors">
                  <Plus size={15} />Nouveau membre
                </button>
              )}
              <button onClick={() => { if (activeTab === 'ligues') fetchLigues(); else if (activeTab === 'clubs') fetchClubs(); else fetchAthletes(); }} className="p-2 rounded-lg border border-navy-200 hover:bg-navy-50 text-navy-500 transition-colors">
                <RefreshCw size={15} />
              </button>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex gap-1 mt-5 border-b border-navy-100 -mb-px">
            {visibleTabs.map(tab => {
              const Icon = tab.icon;
              return (
                <button key={tab.key} onClick={() => { setActiveTab(tab.key); setSearch(''); setStatusFilter('all'); }}
                  className={`flex items-center gap-2 px-4 py-2.5 text-sm font-600 border-b-2 transition-colors ${activeTab === tab.key ? 'border-primary-600 text-primary-700' : 'border-transparent text-navy-500 hover:text-navy-700'}`}>
                  <Icon size={15} />
                  {tab.label}
                  <span className={`px-1.5 py-0.5 rounded-full text-xs font-700 ${activeTab === tab.key ? 'bg-primary-100 text-primary-700' : 'bg-navy-100 text-navy-500'}`}>{tab.count}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Search & Filter bar */}
        <div className="flex flex-col sm:flex-row gap-3 mb-5">
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder={`Rechercher ${activeTab === 'ligues' ? 'une ligue' : activeTab === 'clubs' ? 'un club' : 'un membre'}...`}
              className="w-full pl-9 pr-4 py-2.5 border border-navy-200 rounded-lg text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white" />
          </div>
          {activeTab !== 'athletes' && (
            <select value={statusFilter} onChange={e => setStatusFilter(e.target.value as EntityStatus | 'all')} className="border border-navy-200 rounded-lg px-3 py-2.5 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white">
              <option value="all">Tous les statuts</option>
              <option value="actif">Actif</option>
              <option value="inactif">Inactif</option>
              <option value="suspendu">Suspendu</option>
            </select>
          )}
        </div>

        {/* Loading state */}
        {loading && (
          <div className="flex items-center justify-center py-16">
            <div className="w-8 h-8 border-4 border-primary-200 border-t-primary-600 rounded-full animate-spin" />
          </div>
        )}

        {/* ── Ligues Tab ── */}
        {!loading && activeTab === 'ligues' && (
          <div className="space-y-3">
            {filteredLigues.length === 0 ? (
              <div className="text-center py-16 bg-white rounded-xl border border-navy-100">
                <MapPin size={32} className="mx-auto text-navy-300 mb-3" />
                <p className="text-navy-500 font-500">Aucune ligue trouvée</p>
                {canManageLigues && <button onClick={() => { setEditingLigue(null); setShowLigueModal(true); }} className="mt-3 text-sm text-primary-600 hover:underline font-600">+ Créer la première ligue</button>}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredLigues.map(ligue => (
                  <div key={ligue.id} className="bg-white rounded-xl border border-navy-100 p-5 hover:shadow-md transition-shadow">
                    <div className="flex items-start justify-between mb-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-lg bg-blue-100 flex items-center justify-center shrink-0">
                          <MapPin size={16} className="text-blue-600" />
                        </div>
                        <div>
                          <h3 className="text-sm font-700 text-navy-900 leading-tight">{ligue.name}</h3>
                          <span className="text-xs text-navy-400 font-500">{ligue.code}</span>
                        </div>
                      </div>
                      <StatusBadge status={ligue.status} />
                    </div>
                    <div className="space-y-1.5 text-xs text-navy-500 mb-4">
                      {ligue.region && <div className="flex items-center gap-1.5"><Globe size={11} />{ligue.region}</div>}
                      {ligue.president && <div className="flex items-center gap-1.5"><Users size={11} />{ligue.president}</div>}
                      {ligue.email && <div className="flex items-center gap-1.5"><Mail size={11} />{ligue.email}</div>}
                      {ligue.phone && <div className="flex items-center gap-1.5"><Phone size={11} />{ligue.phone}</div>}
                    </div>
                    <div className="flex items-center gap-2 pt-3 border-t border-navy-50">
                      <button onClick={() => { setEditingLigue(ligue); setShowLigueModal(true); }} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-600 text-primary-600 hover:bg-primary-50 rounded-lg transition-colors">
                        <Edit2 size={12} />Modifier
                      </button>
                      <button onClick={() => toggleLigueStatus(ligue)} className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-600 rounded-lg transition-colors ${ligue.status === 'actif' ? 'text-amber-600 hover:bg-amber-50' : 'text-green-600 hover:bg-green-50'}`}>
                        {ligue.status === 'actif' ? <><ToggleRight size={12} />Désactiver</> : <><ToggleLeft size={12} />Activer</>}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── Clubs Tab ── */}
        {!loading && activeTab === 'clubs' && (
          <div className="space-y-3">
            {filteredClubs.length === 0 ? (
              <div className="text-center py-16 bg-white rounded-xl border border-navy-100">
                <Building2 size={32} className="mx-auto text-navy-300 mb-3" />
                <p className="text-navy-500 font-500">Aucun club trouvé</p>
                {canManageClubs && <button onClick={() => { setEditingClub(null); setShowClubModal(true); }} className="mt-3 text-sm text-primary-600 hover:underline font-600">+ Créer le premier club</button>}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredClubs.map(club => (
                  <div key={club.id} className="bg-white rounded-xl border border-navy-100 p-5 hover:shadow-md transition-shadow">
                    <div className="flex items-start justify-between mb-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-lg bg-secondary-100 flex items-center justify-center shrink-0">
                          {club.logo_url
                            ? <img src={club.logo_url} alt={`Logo ${club.name}`} className="h-full w-full rounded-lg object-contain bg-white" />
                            : <Building2 size={16} className="text-secondary-600" />}
                        </div>
                        <div>
                          <h3 className="text-sm font-700 text-navy-900 leading-tight">{club.name}</h3>
                          <span className="text-xs text-navy-400 font-500">{club.code}</span>
                        </div>
                      </div>
                      <StatusBadge status={club.status} />
                    </div>
                    <div className="space-y-1.5 text-xs text-navy-500 mb-3">
                      {club.ligue_name && <div className="flex items-center gap-1.5"><MapPin size={11} />{club.ligue_name}</div>}
                      {club.president && <div className="flex items-center gap-1.5"><Users size={11} />{club.president}</div>}
                      {club.email && <div className="flex items-center gap-1.5"><Mail size={11} />{club.email}</div>}
                      {club.phone && <div className="flex items-center gap-1.5"><Phone size={11} />{club.phone}</div>}
                    </div>
                    {club.disciplines?.length > 0 && (
                      <div className="flex flex-wrap gap-1 mb-3">
                        {club.disciplines.map(d => <span key={d} className="px-2 py-0.5 bg-primary-50 text-primary-700 text-xs font-600 rounded-full border border-primary-100">{d}</span>)}
                      </div>
                    )}
                    <div className="flex items-center gap-2 pt-3 border-t border-navy-50">
                      <button onClick={() => { setEditingClub(club); setShowClubModal(true); }} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-600 text-primary-600 hover:bg-primary-50 rounded-lg transition-colors">
                        <Edit2 size={12} />Modifier
                      </button>
                      <button onClick={() => toggleClubStatus(club)} className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-600 rounded-lg transition-colors ${club.status === 'actif' ? 'text-amber-600 hover:bg-amber-50' : 'text-green-600 hover:bg-green-50'}`}>
                        {club.status === 'actif' ? <><ToggleRight size={12} />Désactiver</> : <><ToggleLeft size={12} />Activer</>}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── Athletes Tab ── */}
        {!loading && activeTab === 'athletes' && (
          <div className="bg-white rounded-xl border border-navy-100 overflow-hidden">
            {filteredAthletes.length === 0 ? (
              <div className="text-center py-16">
                <Users size={32} className="mx-auto text-navy-300 mb-3" />
                <p className="text-navy-500 font-500">Aucun membre trouvé</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-navy-50 border-b border-navy-100">
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Membre</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide hidden sm:table-cell">Rôle</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide hidden md:table-cell">Club / Ligue</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide hidden lg:table-cell">Code TKD</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Statut</th>
                      <th className="text-right px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-50">
                    {filteredAthletes.map(athlete => (
                      <tr key={athlete.id} className="hover:bg-navy-50/50 transition-colors">
                        <td className="px-4 py-3">
                          <div>
                            <p className="font-600 text-navy-900 text-sm">{athlete.full_name}</p>
                            <p className="text-xs text-navy-400">{athlete.email}</p>
                          </div>
                        </td>
                        <td className="px-4 py-3 hidden sm:table-cell">
                          <span className="px-2 py-0.5 bg-purple-50 text-purple-700 text-xs font-600 rounded-full border border-purple-100">{ROLE_LABELS[athlete.role]}</span>
                        </td>
                        <td className="px-4 py-3 hidden md:table-cell">
                          <p className="text-xs text-navy-600">{athlete.club_name || '—'}</p>
                          {athlete.ligue_name && <p className="text-xs text-navy-400">{athlete.ligue_name}</p>}
                        </td>
                        <td className="px-4 py-3 hidden lg:table-cell">
                          <span className="font-mono text-xs text-navy-500">{athlete.tkd_code || '—'}</span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 border ${athlete.is_active ? 'bg-green-50 text-green-700 border-green-200' : 'bg-navy-50 text-navy-500 border-navy-200'}`}>
                            {athlete.is_active ? <CheckCircle2 size={10} /> : <AlertCircle size={10} />}
                            {athlete.is_active ? 'Actif' : 'Inactif'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button onClick={() => { setEditingAthlete(athlete); setShowAthleteModal(true); }} className="p-1.5 rounded-lg hover:bg-primary-50 text-primary-600 transition-colors" title="Modifier">
                              <Edit2 size={13} />
                            </button>
                            <button onClick={() => toggleAthleteStatus(athlete)} className={`p-1.5 rounded-lg transition-colors ${athlete.is_active ? 'hover:bg-amber-50 text-amber-600' : 'hover:bg-green-50 text-green-600'}`} title={athlete.is_active ? 'Désactiver' : 'Activer'}>
                              {athlete.is_active ? <ToggleRight size={13} /> : <ToggleLeft size={13} />}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modals */}
      {showLigueModal && (
        <LigueModal ligue={editingLigue} onClose={() => setShowLigueModal(false)} onSaved={fetchLigues} />
      )}
      {showClubModal && (
        <ClubModal club={editingClub} ligues={ligues} onClose={() => setShowClubModal(false)} onSaved={fetchClubs} />
      )}
      {showAthleteModal && (
        <AthleteModal athlete={editingAthlete} clubs={clubs} ligues={ligues} onClose={() => setShowAthleteModal(false)} onSaved={fetchAthletes} />
      )}
    </div>
  );
}
