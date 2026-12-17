'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Building2, Plus, Search, X, RefreshCw, Edit2, Ban, CheckCircle2, Save, ChevronDown, Filter, Users, Phone, Mail, MapPin, Globe, Shield, Bookmark, BookmarkCheck, Link2 } from 'lucide-react';
import { useSuperAdminGuard } from '@/hooks/useSuperAdminGuard';
import OrganizationLogoField, { isValidOrganizationLogoUrl } from '@/components/OrganizationLogoField';

// ─── Types ────────────────────────────────────────────────────────────────────

type EntityStatus = 'actif' | 'inactif' | 'suspendu';
type EntityType = 'club' | 'ligue';

interface Club {
  id: string;
  name: string;
  code: string;
  ligueId: string | null;
  ligueName: string;
  status: EntityStatus;
  membersCount: number;
  athletesCount: number;
  coachesCount: number;
  arbitresCount: number;
  president: string;
  phone: string;
  email: string;
  address: string;
  logo_url: string | null;
  founded: string;
  disciplines: string[];
  createdAt: string;
}

interface Ligue {
  id: string;
  name: string;
  code: string;
  region: string;
  status: EntityStatus;
  clubsCount: number;
  membersCount: number;
  president: string;
  phone: string;
  email: string;
  address: string;
  logo_url: string | null;
  createdAt: string;
}

interface ClubFormData {
  name: string;
  code: string;
  ligueId: string;
  president: string;
  phone: string;
  email: string;
  address: string;
  logo_url: string;
  founded: string;
  disciplines: string[];
  status: EntityStatus;
}

interface LigueFormData {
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

interface SavedFilter {
  id: string;
  name: string;
  search: string;
  statusFilter: EntityStatus | 'all';
  ligueFilter: string;
  entityType: EntityType | 'all';
}

// ─── Constants ────────────────────────────────────────────────────────────────

const STATUS_OPTIONS: { value: EntityStatus | 'all'; label: string; color: string }[] = [
  { value: 'all', label: 'Tous les statuts', color: '' },
  { value: 'actif', label: 'Actif', color: 'bg-green-50 text-green-700 border-green-200' },
  { value: 'inactif', label: 'Inactif', color: 'bg-navy-50 text-navy-500 border-navy-200' },
  { value: 'suspendu', label: 'Suspendu', color: 'bg-red-50 text-red-600 border-red-200' },
];

const DISCIPLINES = ['Kyorugi', 'Poomsae', 'Casse'];

function getStatusConfig(status: EntityStatus) {
  return STATUS_OPTIONS.find((s) => s.value === status) || STATUS_OPTIONS[1];
}

function formatDate(d?: string | null) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

// ─── Club Form Modal ──────────────────────────────────────────────────────────

interface ClubModalProps {
  club: Club | null;
  ligues: Ligue[];
  onClose: () => void;
  onSaved: () => void;
}

function ClubModal({ club, ligues, onClose, onSaved }: ClubModalProps) {
  const supabase = createClient();
  const { success, error, toasts, removeToast } = useToast();
  const [saving, setSaving] = useState(false);
  const isEdit = !!club;

  const [form, setForm] = useState<ClubFormData>({
    name: club?.name || '',
    code: club?.code || '',
    ligueId: club?.ligueId || '',
    president: club?.president || '',
    phone: club?.phone || '',
    email: club?.email || '',
    address: club?.address || '',
    logo_url: club?.logo_url || '',
    founded: club?.founded || '',
    disciplines: club?.disciplines || [],
    status: club?.status || 'actif',
  });

  const toggleDiscipline = (d: string) => {
    setForm((f) => ({
      ...f,
      disciplines: f.disciplines.includes(d)
        ? f.disciplines.filter((x) => x !== d)
        : [...f.disciplines, d],
    }));
  };

  const handleSave = async () => {
    if (!form.name.trim() || !form.code.trim()) {
      error('Le nom et le code sont requis.');
      return;
    }
    const logoUrl = form.logo_url.trim();
    if (!isEdit && !logoUrl) {
      error('Le logo est obligatoire pour créer un club.');
      return;
    }
    if (logoUrl && !isValidOrganizationLogoUrl(logoUrl)) {
      error('Le logo doit être une image accessible par une URL HTTP ou HTTPS.');
      return;
    }
    setSaving(true);
    try {
      const selectedLigue = ligues.find((l) => l.id === form.ligueId);
      const payload = {
        name: form.name.trim(),
        code: form.code.trim().toUpperCase(),
        ligue_id: form.ligueId || null,
        ligue_name: selectedLigue?.name || '',
        president: form.president.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        address: form.address.trim(),
        logo_url: logoUrl || null,
        founded: form.founded.trim(),
        disciplines: form.disciplines,
        status: form.status,
        updated_at: new Date().toISOString(),
      };

      if (isEdit) {
        const { error: err } = await supabase.from('clubs').update(payload).eq('id', club.id);
        if (err) throw err;
        success('Club mis à jour avec succès');
      } else {
        const { error: err } = await supabase.from('clubs').insert({ ...payload, created_at: new Date().toISOString() });
        if (err) throw err;
        success('Club créé avec succès');
      }
      setTimeout(() => { onSaved(); onClose(); }, 700);
    } catch (e: any) {
      error(e?.message || 'Erreur lors de la sauvegarde');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-secondary-100 flex items-center justify-center">
              <Building2 size={15} className="text-secondary-600" />
            </div>
            <h2 className="text-base font-700 text-navy-900">{isEdit ? 'Modifier le club' : 'Créer un club'}</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors">
            <X size={16} />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Identity */}
          <div>
            <h3 className="text-xs font-700 text-navy-500 uppercase tracking-wide mb-3">Identité</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-600 text-navy-700 mb-1.5">Nom du club <span className="text-red-500">*</span></label>
                <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Nom du club" className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-700 mb-1.5">Code <span className="text-red-500">*</span></label>
                <input value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                  placeholder="CTT-001" className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-primary-300" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-700 mb-1.5">Ligue affiliée</label>
                <select value={form.ligueId} onChange={(e) => setForm((f) => ({ ...f, ligueId: e.target.value }))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300">
                  <option value="">— Aucune ligue —</option>
                  {ligues.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.code})</option>)}
                </select>
              </div>
              <div className="sm:col-span-2">
                <OrganizationLogoField
                  entityType="club"
                  value={form.logo_url}
                  onChange={(value) => setForm((current) => ({ ...current, logo_url: value }))}
                  required={!isEdit}
                  disabled={saving}
                />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-700 mb-1.5">Fondé en</label>
                <input value={form.founded} onChange={(e) => setForm((f) => ({ ...f, founded: e.target.value }))}
                  placeholder="2005" className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
              </div>
            </div>
          </div>

          {/* Contact */}
          <div>
            <h3 className="text-xs font-700 text-navy-500 uppercase tracking-wide mb-3">Contact & Responsable</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-600 text-navy-700 mb-1.5">Président / Responsable</label>
                <input value={form.president} onChange={(e) => setForm((f) => ({ ...f, president: e.target.value }))}
                  placeholder="Nom du président" className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-700 mb-1.5">Téléphone</label>
                <div className="relative">
                  <Phone size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                    placeholder="+225 XX XX XX XX XX" className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-700 mb-1.5">Email</label>
                <div className="relative">
                  <Mail size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                    placeholder="contact@club.ci" className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-700 mb-1.5">Adresse</label>
                <div className="relative">
                  <MapPin size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input value={form.address} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                    placeholder="Adresse du club" className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
                </div>
              </div>
            </div>
          </div>

          {/* Disciplines */}
          <div>
            <h3 className="text-xs font-700 text-navy-500 uppercase tracking-wide mb-3">Disciplines pratiquées</h3>
            <div className="flex gap-2 flex-wrap">
              {DISCIPLINES.map((d) => (
                <button key={d} onClick={() => toggleDiscipline(d)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-600 transition-all ${form.disciplines.includes(d) ? 'gradient-orange text-white border-transparent' : 'border-navy-200 text-navy-600 hover:border-primary-300'}`}>
                  {d}
                </button>
              ))}
            </div>
          </div>

          {/* Status */}
          <div>
            <h3 className="text-xs font-700 text-navy-500 uppercase tracking-wide mb-3">Statut</h3>
            <div className="flex gap-2">
              {(['actif', 'inactif', 'suspendu'] as EntityStatus[]).map((s) => {
                const cfg = getStatusConfig(s);
                return (
                  <button key={s} onClick={() => setForm((f) => ({ ...f, status: s }))}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-600 transition-all ${form.status === s ? cfg.color + ' ring-2 ring-offset-1 ring-primary-300' : 'border-navy-200 text-navy-500 hover:border-navy-300'}`}>
                    {cfg.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex gap-3 px-6 py-4 border-t border-navy-100 sticky bottom-0 bg-white">
          <button onClick={onClose} className="flex-1 px-4 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">Annuler</button>
          <button onClick={handleSave} disabled={saving}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60">
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
            {saving ? 'Enregistrement...' : isEdit ? 'Mettre à jour' : 'Créer le club'}
          </button>
        </div>
      </div>
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}

// ─── Ligue Form Modal ─────────────────────────────────────────────────────────

interface LigueModalProps {
  ligue: Ligue | null;
  onClose: () => void;
  onSaved: () => void;
}

function LigueModal({ ligue, onClose, onSaved }: LigueModalProps) {
  const supabase = createClient();
  const { success, error, toasts, removeToast } = useToast();
  const [saving, setSaving] = useState(false);
  const isEdit = !!ligue;

  const [form, setForm] = useState<LigueFormData>({
    name: ligue?.name || '',
    code: ligue?.code || '',
    region: ligue?.region || '',
    president: ligue?.president || '',
    phone: ligue?.phone || '',
    email: ligue?.email || '',
    address: ligue?.address || '',
    logo_url: ligue?.logo_url || '',
    status: ligue?.status || 'actif',
  });

  const handleSave = async () => {
    if (!form.name.trim() || !form.code.trim()) {
      error('Le nom et le code sont requis.');
      return;
    }
    const logoUrl = form.logo_url.trim();
    if (!isEdit && !logoUrl) {
      error('Le logo est obligatoire pour créer une ligue.');
      return;
    }
    if (logoUrl && !isValidOrganizationLogoUrl(logoUrl)) {
      error('Le logo doit être une image accessible par une URL HTTP ou HTTPS.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        code: form.code.trim().toUpperCase(),
        region: form.region.trim(),
        president: form.president.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        address: form.address.trim(),
        logo_url: logoUrl || null,
        status: form.status,
        updated_at: new Date().toISOString(),
      };

      if (isEdit) {
        const { error: err } = await supabase.from('ligues').update(payload).eq('id', ligue.id);
        if (err) throw err;
        success('Ligue mise à jour avec succès');
      } else {
        const { error: err } = await supabase.from('ligues').insert({ ...payload, created_at: new Date().toISOString() });
        if (err) throw err;
        success('Ligue créée avec succès');
      }
      setTimeout(() => { onSaved(); onClose(); }, 700);
    } catch (e: any) {
      error(e?.message || 'Erreur lors de la sauvegarde');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center">
              <Globe size={15} className="text-blue-600" />
            </div>
            <h2 className="text-base font-700 text-navy-900">{isEdit ? 'Modifier la ligue' : 'Créer une ligue'}</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors">
            <X size={16} />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-600 text-navy-700 mb-1.5">Nom de la ligue <span className="text-red-500">*</span></label>
              <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Nom de la ligue" className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-700 mb-1.5">Code <span className="text-red-500">*</span></label>
              <input value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                placeholder="LIG-TUN" className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-primary-300" />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-700 mb-1.5">Région</label>
              <input value={form.region} onChange={(e) => setForm((f) => ({ ...f, region: e.target.value }))}
                list="ci-regions"
                placeholder="Région" className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-700 mb-1.5">Président</label>
              <input value={form.president} onChange={(e) => setForm((f) => ({ ...f, president: e.target.value }))}
                placeholder="Nom du président" className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-700 mb-1.5">Téléphone</label>
              <div className="relative">
                <Phone size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                <input value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                  placeholder="+225 XX XX XX XX XX" className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-700 mb-1.5">Email</label>
              <div className="relative">
                <Mail size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                <input type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  placeholder="contact@ligue.ci" className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
              </div>
            </div>
          </div>
          <div>
            <label className="block text-xs font-600 text-navy-700 mb-1.5">Adresse</label>
            <div className="relative">
              <MapPin size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
              <input value={form.address} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                placeholder="Adresse de la ligue" className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-600 text-navy-700 mb-1.5">Statut</label>
            <div className="flex gap-2">
              {(['actif', 'inactif', 'suspendu'] as EntityStatus[]).map((s) => {
                const cfg = getStatusConfig(s);
                return (
                  <button key={s} onClick={() => setForm((f) => ({ ...f, status: s }))}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-600 transition-all ${form.status === s ? cfg.color + ' ring-2 ring-offset-1 ring-primary-300' : 'border-navy-200 text-navy-500 hover:border-navy-300'}`}>
                    {cfg.label}
                  </button>
                );
              })}
            </div>
          </div>
          <OrganizationLogoField
            entityType="ligue"
            value={form.logo_url}
            onChange={(value) => setForm((current) => ({ ...current, logo_url: value }))}
            required={!isEdit}
            disabled={saving}
          />
        </div>

        <div className="flex gap-3 px-6 py-4 border-t border-navy-100">
          <button onClick={onClose} className="flex-1 px-4 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">Annuler</button>
          <button onClick={handleSave} disabled={saving}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all disabled:opacity-60">
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
            {saving ? 'Enregistrement...' : isEdit ? 'Mettre à jour' : 'Créer la ligue'}
          </button>
        </div>
      </div>
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}

// ─── Deactivate Modal ─────────────────────────────────────────────────────────

function DeactivateModal({ name, isActive, onClose, onConfirm }: { name: string; isActive: boolean; onClose: () => void; onConfirm: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${isActive ? 'bg-red-100' : 'bg-green-100'}`}>
            {isActive ? <Ban size={18} className="text-red-600" /> : <CheckCircle2 size={18} className="text-green-600" />}
          </div>
          <div>
            <h3 className="text-base font-700 text-navy-900">{isActive ? 'Désactiver' : 'Réactiver'}</h3>
            <p className="text-xs text-navy-400">{name}</p>
          </div>
        </div>
        <p className="text-sm text-navy-600 mb-5">
          {isActive ? `Désactiver ${name} empêchera toute activité liée.` : `Réactiver ${name} permettra de reprendre les activités.`}
        </p>
        <div className="flex gap-3">
          <button onClick={onClose} className="flex-1 px-4 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">Annuler</button>
          <button onClick={onConfirm} className={`flex-1 px-4 py-2.5 rounded-xl text-white text-sm font-600 transition-colors ${isActive ? 'bg-red-500 hover:bg-red-600' : 'bg-green-500 hover:bg-green-600'}`}>
            {isActive ? 'Désactiver' : 'Réactiver'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function SuperAdminClubsPage() {
  const { isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useSuperAdminGuard();
  const { success, error, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [clubs, setClubs] = useState<Club[]>([]);
  const [ligues, setLigues] = useState<Ligue[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<EntityType>('club');

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<EntityStatus | 'all'>('all');
  const [ligueFilter, setLigueFilter] = useState('');
  const [savedFilters, setSavedFilters] = useState<SavedFilter[]>([]);
  const [saveFilterName, setSaveFilterName] = useState('');
  const [showSaveFilter, setShowSaveFilter] = useState(false);

  // Modals
  const [clubModal, setClubModal] = useState<{ open: boolean; club: Club | null }>({ open: false, club: null });
  const [ligueModal, setLigueModal] = useState<{ open: boolean; ligue: Ligue | null }>({ open: false, ligue: null });
  const [deactivateTarget, setDeactivateTarget] = useState<{ id: string; name: string; isActive: boolean; type: EntityType } | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [clubsRes, liguesRes] = await Promise.all([
        supabase.from('clubs').select('*').order('name'),
        supabase.from('ligues').select('*').order('name'),
      ]);
      if (clubsRes.error) throw clubsRes.error;
      if (liguesRes.error) throw liguesRes.error;

      setClubs((clubsRes.data || []).map((c: any) => ({
        id: c.id,
        name: c.name,
        code: c.code,
        ligueId: c.ligue_id,
        ligueName: c.ligue_name || '',
        status: c.status as EntityStatus,
        membersCount: c.members_count || 0,
        athletesCount: c.athletes_count || 0,
        coachesCount: c.coaches_count || 0,
        arbitresCount: c.arbitres_count || 0,
        president: c.president || '',
        phone: c.phone || '',
        email: c.email || '',
        address: c.address || '',
        logo_url: c.logo_url || null,
        founded: c.founded || '',
        disciplines: c.disciplines || [],
        createdAt: c.created_at,
      })));

      setLigues((liguesRes.data || []).map((l: any) => ({
        id: l.id,
        name: l.name,
        code: l.code,
        region: l.region || '',
        status: l.status as EntityStatus,
        clubsCount: l.clubs_count || 0,
        membersCount: l.members_count || 0,
        president: l.president || '',
        phone: l.phone || '',
        email: l.email || '',
        address: l.address || '',
        logo_url: l.logo_url || null,
        createdAt: l.created_at,
      })));
    } catch (e: any) {
      error(e?.message || 'Erreur lors du chargement');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Load saved filters from localStorage
  useEffect(() => {
    try {
      const stored = localStorage.getItem('super-admin-clubs-filters');
      if (stored) setSavedFilters(JSON.parse(stored));
    } catch { /* ignore */ }
  }, []);

  const handleToggleStatus = async () => {
    if (!deactivateTarget) return;
    try {
      const table = deactivateTarget.type === 'club' ? 'clubs' : 'ligues';
      const newStatus: EntityStatus = deactivateTarget.isActive ? 'inactif' : 'actif';
      const { error: err } = await supabase.from(table).update({ status: newStatus }).eq('id', deactivateTarget.id);
      if (err) throw err;
      success(`${deactivateTarget.name} ${newStatus === 'actif' ? 'réactivé(e)' : 'désactivé(e)'}`);
      fetchData();
    } catch (e: any) {
      error(e?.message || 'Erreur lors de la mise à jour');
    } finally {
      setDeactivateTarget(null);
    }
  };

  const saveCurrentFilter = () => {
    if (!saveFilterName.trim()) return;
    const newFilter: SavedFilter = {
      id: Date.now().toString(),
      name: saveFilterName.trim(),
      search,
      statusFilter,
      ligueFilter,
      entityType: activeTab,
    };
    const updated = [...savedFilters, newFilter];
    setSavedFilters(updated);
    localStorage.setItem('super-admin-clubs-filters', JSON.stringify(updated));
    setSaveFilterName('');
    setShowSaveFilter(false);
    success('Filtre sauvegardé');
  };

  const applyFilter = (f: SavedFilter) => {
    setSearch(f.search);
    setStatusFilter(f.statusFilter);
    setLigueFilter(f.ligueFilter);
    if (f.entityType !== 'all') setActiveTab(f.entityType);
  };

  const deleteFilter = (id: string) => {
    const updated = savedFilters.filter((f) => f.id !== id);
    setSavedFilters(updated);
    localStorage.setItem('super-admin-clubs-filters', JSON.stringify(updated));
  };

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setLigueFilter('');
  };

  const hasActiveFilters = search || statusFilter !== 'all' || ligueFilter;

  // Filtered data
  const filteredClubs = clubs.filter((c) => {
    const matchSearch = !search ||
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.code.toLowerCase().includes(search.toLowerCase()) ||
      c.president.toLowerCase().includes(search.toLowerCase()) ||
      c.ligueName.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === 'all' || c.status === statusFilter;
    const matchLigue = !ligueFilter || c.ligueId === ligueFilter;
    return matchSearch && matchStatus && matchLigue;
  });

  const filteredLigues = ligues.filter((l) => {
    const matchSearch = !search ||
      l.name.toLowerCase().includes(search.toLowerCase()) ||
      l.code.toLowerCase().includes(search.toLowerCase()) ||
      l.president.toLowerCase().includes(search.toLowerCase()) ||
      l.region.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === 'all' || l.status === statusFilter;
    return matchSearch && matchStatus;
  });

  const stats = {
    totalClubs: clubs.length,
    activeClubs: clubs.filter((c) => c.status === 'actif').length,
    totalLigues: ligues.length,
    activeLigues: ligues.filter((l) => l.status === 'actif').length,
    totalMembers: clubs.reduce((s, c) => s + c.membersCount, 0),
  };

  if (!isSuperAdmin) {
    return (
      <div className="min-h-screen bg-navy-50">
        <TopBar />
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="text-center p-8">
            <div className="w-16 h-16 rounded-2xl bg-red-100 flex items-center justify-center mx-auto mb-4">
              <Shield size={28} className="text-red-500" />
            </div>
            <h2 className="text-xl font-700 text-navy-900 mb-2">Accès refusé</h2>
            <p className="text-navy-500 text-sm">Cette page est réservée aux Super Administrateurs.</p>
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div className="min-h-screen bg-navy-50">
        <TopBar />
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="text-center p-8">
            <div className="w-16 h-16 rounded-2xl bg-red-100 flex items-center justify-center mx-auto mb-4">
              <Shield size={28} className="text-red-500" />
            </div>
            <h2 className="text-xl font-700 text-navy-900 mb-2">Accès refusé</h2>
            <p className="text-navy-500 text-sm">Vous n'avez pas accès à cette page.</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <div className="max-w-7xl mx-auto px-4 py-8 lg:px-8">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl gradient-orange flex items-center justify-center">
              <Building2 size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-800 text-navy-900">Clubs & Ligues</h1>
              <p className="text-sm text-navy-500">Gestion des entités fédérales — création, édition, désactivation</p>
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={fetchData} className="flex items-center gap-2 px-4 py-2 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              Actualiser
            </button>
            <button
              onClick={() => activeTab === 'club' ? setClubModal({ open: true, club: null }) : setLigueModal({ open: true, ligue: null })}
              className="flex items-center gap-2 px-4 py-2 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all"
            >
              <Plus size={14} />
              {activeTab === 'club' ? 'Nouveau club' : 'Nouvelle ligue'}
            </button>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-6">
          {[
            { label: 'Clubs total', value: stats.totalClubs, color: 'text-navy-700', bg: 'bg-navy-100' },
            { label: 'Clubs actifs', value: stats.activeClubs, color: 'text-green-700', bg: 'bg-green-100' },
            { label: 'Ligues total', value: stats.totalLigues, color: 'text-blue-700', bg: 'bg-blue-100' },
            { label: 'Ligues actives', value: stats.activeLigues, color: 'text-primary-700', bg: 'bg-primary-100' },
            { label: 'Membres total', value: stats.totalMembers, color: 'text-secondary-700', bg: 'bg-secondary-100' },
          ].map((s) => (
            <div key={s.label} className="bg-white rounded-xl border border-navy-100 p-3.5 card-shadow-sm">
              <p className={`text-2xl font-800 ${s.color}`}>{s.value}</p>
              <p className="text-xs text-navy-500 mt-0.5">{s.label}</p>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex gap-1 p-1 bg-navy-100 rounded-xl w-fit mb-5">
          {(['club', 'ligue'] as EntityType[]).map((t) => (
            <button key={t} onClick={() => setActiveTab(t)}
              className={`px-5 py-2 rounded-lg text-sm font-600 transition-all ${activeTab === t ? 'bg-white text-navy-900 shadow-sm' : 'text-navy-500 hover:text-navy-700'}`}>
              {t === 'club' ? `Clubs (${clubs.length})` : `Ligues (${ligues.length})`}
            </button>
          ))}
        </div>

        {/* Filter Bar */}
        <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm p-4 mb-5">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-navy-400" />
              <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
                placeholder={activeTab === 'club' ? 'Rechercher par nom, code, président, ligue...' : 'Rechercher par nom, code, région, président...'}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all" />
              {search && (
                <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 hover:text-navy-600">
                  <X size={14} />
                </button>
              )}
            </div>
            <div className="flex gap-2 flex-wrap">
              <div className="relative">
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as EntityStatus | 'all')}
                  className="appearance-none pl-3.5 pr-8 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white">
                  {STATUS_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
                <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
              </div>
              {activeTab === 'club' && (
                <div className="relative">
                  <select value={ligueFilter} onChange={(e) => setLigueFilter(e.target.value)}
                    className="appearance-none pl-3.5 pr-8 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white">
                    <option value="">Toutes les ligues</option>
                    {ligues.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                  <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
                </div>
              )}
              <button onClick={() => setShowSaveFilter((v) => !v)}
                className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50 transition-colors">
                <Bookmark size={13} />
                Sauvegarder
              </button>
            </div>
          </div>

          {/* Save filter input */}
          {showSaveFilter && (
            <div className="flex gap-2 mt-3 pt-3 border-t border-navy-100">
              <input value={saveFilterName} onChange={(e) => setSaveFilterName(e.target.value)}
                placeholder="Nom du filtre sauvegardé..."
                className="flex-1 px-3.5 py-2 rounded-xl border border-navy-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                onKeyDown={(e) => e.key === 'Enter' && saveCurrentFilter()} />
              <button onClick={saveCurrentFilter} className="px-4 py-2 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all">
                <BookmarkCheck size={14} />
              </button>
              <button onClick={() => setShowSaveFilter(false)} className="px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-500 hover:bg-navy-50">
                <X size={14} />
              </button>
            </div>
          )}

          {/* Saved filters */}
          {savedFilters.length > 0 && (
            <div className="flex items-center gap-2 mt-3 pt-3 border-t border-navy-100 flex-wrap">
              <span className="text-xs text-navy-400 font-600 flex items-center gap-1"><BookmarkCheck size={12} /> Filtres sauvegardés :</span>
              {savedFilters.map((f) => (
                <div key={f.id} className="flex items-center gap-1 bg-primary-50 border border-primary-200 rounded-lg px-2 py-1">
                  <button onClick={() => applyFilter(f)} className="text-xs font-600 text-primary-700 hover:text-primary-900">{f.name}</button>
                  <button onClick={() => deleteFilter(f.id)} className="text-primary-400 hover:text-red-500 transition-colors">
                    <X size={11} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {hasActiveFilters && (
            <div className="flex items-center gap-2 mt-3 pt-3 border-t border-navy-100">
              <Filter size={13} className="text-navy-400" />
              <span className="text-xs text-navy-500">
                {activeTab === 'club' ? filteredClubs.length : filteredLigues.length} résultat(s) sur {activeTab === 'club' ? clubs.length : ligues.length}
              </span>
              <button onClick={resetFilters} className="ml-auto text-xs text-primary-600 hover:underline font-600">Réinitialiser</button>
            </div>
          )}
        </div>

        {/* Content */}
        <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm overflow-hidden">
          {loading ? (
            <div className="flex items-center justify-center py-16">
              <RefreshCw size={24} className="animate-spin text-primary-500" />
            </div>
          ) : activeTab === 'club' ? (
            filteredClubs.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <div className="w-14 h-14 rounded-2xl bg-navy-100 flex items-center justify-center mb-3">
                  <Building2 size={24} className="text-navy-400" />
                </div>
                <p className="text-sm font-600 text-navy-600">Aucun club trouvé</p>
                <p className="text-xs text-navy-400 mt-1">Modifiez vos filtres ou créez un nouveau club</p>
              </div>
            ) : (
              <>
                {/* Desktop table */}
                <div className="hidden lg:block overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-navy-100 bg-navy-50/50">
                        <th className="text-left px-5 py-3.5 text-xs font-700 uppercase tracking-wider text-navy-500">Club</th>
                        <th className="text-left px-4 py-3.5 text-xs font-700 uppercase tracking-wider text-navy-500">Ligue</th>
                        <th className="text-left px-4 py-3.5 text-xs font-700 uppercase tracking-wider text-navy-500">Contact</th>
                        <th className="text-left px-4 py-3.5 text-xs font-700 uppercase tracking-wider text-navy-500">Membres</th>
                        <th className="text-left px-4 py-3.5 text-xs font-700 uppercase tracking-wider text-navy-500">Statut</th>
                        <th className="text-right px-5 py-3.5 text-xs font-700 uppercase tracking-wider text-navy-500">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-50">
                      {filteredClubs.map((c) => {
                        const sc = getStatusConfig(c.status);
                        return (
                          <tr key={c.id} className={`hover:bg-navy-50/40 transition-colors ${c.status !== 'actif' ? 'opacity-70' : ''}`}>
                            <td className="px-5 py-4">
                              <div className="flex items-center gap-3">
                                <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${c.status === 'actif' ? 'gradient-orange' : 'bg-navy-200'}`}>
                                  {c.logo_url
                                    ? <img src={c.logo_url} alt={`Logo ${c.name}`} className="h-full w-full rounded-xl object-contain bg-white" />
                                    : <Building2 size={16} className="text-white" />}
                                </div>
                                <div className="min-w-0">
                                  <p className="text-sm font-600 text-navy-800 truncate">{c.name}</p>
                                  <p className="text-xs font-mono text-navy-400">{c.code}</p>
                                  {c.disciplines.length > 0 && (
                                    <div className="flex items-center gap-2 mt-1">
                                      {c.disciplines.map((d) => (
                                        <span key={d} className="text-[10px] px-1.5 py-0.5 rounded bg-navy-100 text-navy-500">{d}</span>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-4">
                              {c.ligueName ? (
                                <div className="flex items-center gap-1.5 text-xs text-navy-600">
                                  <Link2 size={11} className="text-blue-400 shrink-0" />
                                  <span>{c.ligueName}</span>
                                </div>
                              ) : <span className="text-xs text-navy-300">—</span>}
                            </td>
                            <td className="px-4 py-4">
                              <div className="space-y-0.5">
                                {c.president && <p className="text-xs font-500 text-navy-700">{c.president}</p>}
                                {c.phone && <div className="flex items-center gap-1 text-xs text-navy-500"><Phone size={10} />{c.phone}</div>}
                                {c.email && <div className="flex items-center gap-1 text-xs text-navy-500"><Mail size={10} /><span className="truncate max-w-[130px]">{c.email}</span></div>}
                              </div>
                            </td>
                            <td className="px-4 py-4">
                              <div className="space-y-0.5">
                                <div className="flex items-center gap-1.5 text-xs text-navy-600">
                                  <Users size={11} className="text-navy-400" />
                                  <span className="font-600">{c.membersCount}</span> membres
                                </div>
                                <div className="text-xs text-navy-400">{c.athletesCount} athlètes · {c.coachesCount} coachs</div>
                              </div>
                            </td>
                            <td className="px-4 py-4">
                              <span className={`inline-flex items-center gap-1.5 text-xs font-600 px-2.5 py-1 rounded-lg border ${sc.color}`}>
                                {c.status === 'actif' ? <CheckCircle2 size={11} /> : <Ban size={11} />}
                                {sc.label}
                              </span>
                            </td>
                            <td className="px-5 py-4">
                              <div className="flex items-center justify-end gap-2">
                                <button onClick={() => setClubModal({ open: true, club: c })}
                                  className="p-1.5 rounded-lg hover:bg-blue-50 text-navy-400 hover:text-blue-600 transition-colors" title="Modifier">
                                  <Edit2 size={14} />
                                </button>
                                <button
                                  onClick={() => setDeactivateTarget({ id: c.id, name: c.name, isActive: c.status === 'actif', type: 'club' })}
                                  className={`p-1.5 rounded-lg transition-colors ${c.status === 'actif' ? 'hover:bg-red-50 text-navy-400 hover:text-red-600' : 'hover:bg-green-50 text-navy-400 hover:text-green-600'}`}
                                  title={c.status === 'actif' ? 'Désactiver' : 'Réactiver'}>
                                  {c.status === 'actif' ? <Ban size={14} /> : <CheckCircle2 size={14} />}
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile cards */}
                <div className="lg:hidden divide-y divide-navy-100">
                  {filteredClubs.map((c) => {
                    const sc = getStatusConfig(c.status);
                    return (
                      <div key={c.id} className={`p-4 ${c.status !== 'actif' ? 'opacity-70' : ''}`}>
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${c.status === 'actif' ? 'gradient-orange' : 'bg-navy-200'}`}>
                              {c.logo_url
                                ? <img src={c.logo_url} alt={`Logo ${c.name}`} className="h-full w-full rounded-xl object-contain bg-white" />
                                : <Building2 size={16} className="text-white" />}
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-600 text-navy-800 truncate">{c.name}</p>
                              <p className="text-xs font-mono text-navy-400">{c.code}</p>
                              <div className="flex items-center gap-2 mt-1">
                                <span className={`text-xs font-600 px-2 py-0.5 rounded-md border ${sc.color}`}>{sc.label}</span>
                                {c.ligueName && <span className="text-xs text-navy-500 flex items-center gap-1"><Link2 size={9} />{c.ligueName}</span>}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button onClick={() => setClubModal({ open: true, club: c })} className="p-2 rounded-lg hover:bg-blue-50 text-navy-400 hover:text-blue-600 transition-colors">
                              <Edit2 size={15} />
                            </button>
                            <button onClick={() => setDeactivateTarget({ id: c.id, name: c.name, isActive: c.status === 'actif', type: 'club' })}
                              className={`p-2 rounded-lg transition-colors ${c.status === 'actif' ? 'hover:bg-red-50 text-navy-400 hover:text-red-600' : 'hover:bg-green-50 text-navy-400 hover:text-green-600'}`}>
                              {c.status === 'actif' ? <Ban size={15} /> : <CheckCircle2 size={15} />}
                            </button>
                          </div>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 pl-13">
                          {c.president && <span className="text-xs text-navy-600">{c.president}</span>}
                          {c.phone && <span className="text-xs text-navy-500 flex items-center gap-1"><Phone size={10} />{c.phone}</span>}
                          <span className="text-xs text-navy-500 flex items-center gap-1"><Users size={10} />{c.membersCount} membres</span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="px-5 py-3.5 border-t border-navy-100 bg-navy-50/30">
                  <p className="text-xs text-navy-500">
                    Affichage de <span className="font-600 text-navy-700">{filteredClubs.length}</span> clubs sur <span className="font-600 text-navy-700">{clubs.length}</span>
                  </p>
                </div>
              </>
            )
          ) : (
            // Ligues tab
            filteredLigues.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <div className="w-14 h-14 rounded-2xl bg-navy-100 flex items-center justify-center mb-3">
                  <Globe size={24} className="text-navy-400" />
                </div>
                <p className="text-sm font-600 text-navy-600">Aucune ligue trouvée</p>
                <p className="text-xs text-navy-400 mt-1">Modifiez vos filtres ou créez une nouvelle ligue</p>
              </div>
            ) : (
              <>
                <div className="hidden lg:block overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-navy-100 bg-navy-50/50">
                        <th className="text-left px-5 py-3.5 text-xs font-700 uppercase tracking-wider text-navy-500">Ligue</th>
                        <th className="text-left px-4 py-3.5 text-xs font-700 uppercase tracking-wider text-navy-500">Région</th>
                        <th className="text-left px-4 py-3.5 text-xs font-700 uppercase tracking-wider text-navy-500">Contact</th>
                        <th className="text-left px-4 py-3.5 text-xs font-700 uppercase tracking-wider text-navy-500">Clubs / Membres</th>
                        <th className="text-left px-4 py-3.5 text-xs font-700 uppercase tracking-wider text-navy-500">Statut</th>
                        <th className="text-right px-5 py-3.5 text-xs font-700 uppercase tracking-wider text-navy-500">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-50">
                      {filteredLigues.map((l) => {
                        const sc = getStatusConfig(l.status);
                        const ligueClubs = clubs.filter((c) => c.ligueId === l.id);
                        return (
                          <tr key={l.id} className={`hover:bg-navy-50/40 transition-colors ${l.status !== 'actif' ? 'opacity-70' : ''}`}>
                            <td className="px-5 py-4">
                              <div className="flex items-center gap-3">
                                <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${l.status === 'actif' ? 'bg-blue-500' : 'bg-navy-200'}`}>
                                  {l.logo_url
                                    ? <img src={l.logo_url} alt={`Logo ${l.name}`} className="h-full w-full rounded-xl bg-white object-contain" />
                                    : <Globe size={16} className="text-white" />}
                                </div>
                                <div>
                                  <p className="text-sm font-600 text-navy-800">{l.name}</p>
                                  <p className="text-xs font-mono text-navy-400">{l.code}</p>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-4 text-sm text-navy-600">{l.region || '—'}</td>
                            <td className="px-4 py-4">
                              <div className="space-y-0.5">
                                {l.president && <p className="text-xs font-500 text-navy-700">{l.president}</p>}
                                {l.phone && <div className="flex items-center gap-1 text-xs text-navy-500"><Phone size={10} />{l.phone}</div>}
                                {l.email && <div className="flex items-center gap-1 text-xs text-navy-500"><Mail size={10} /><span className="truncate max-w-[130px]">{l.email}</span></div>}
                              </div>
                            </td>
                            <td className="px-4 py-4">
                              <div className="space-y-0.5">
                                <div className="flex items-center gap-1.5 text-xs text-navy-600">
                                  <Building2 size={11} className="text-navy-400" />
                                  <span className="font-600">{ligueClubs.length}</span> clubs affiliés
                                </div>
                                <div className="text-xs text-navy-400">{l.membersCount} membres</div>
                              </div>
                            </td>
                            <td className="px-4 py-4">
                              <span className={`inline-flex items-center gap-1.5 text-xs font-600 px-2.5 py-1 rounded-lg border ${sc.color}`}>
                                {l.status === 'actif' ? <CheckCircle2 size={11} /> : <Ban size={11} />}
                                {sc.label}
                              </span>
                            </td>
                            <td className="px-5 py-4">
                              <div className="flex items-center justify-end gap-2">
                                <button onClick={() => setLigueModal({ open: true, ligue: l })}
                                  className="p-1.5 rounded-lg hover:bg-blue-50 text-navy-400 hover:text-blue-600 transition-colors" title="Modifier">
                                  <Edit2 size={14} />
                                </button>
                                <button
                                  onClick={() => setDeactivateTarget({ id: l.id, name: l.name, isActive: l.status === 'actif', type: 'ligue' })}
                                  className={`p-1.5 rounded-lg transition-colors ${l.status === 'actif' ? 'hover:bg-red-50 text-navy-400 hover:text-red-600' : 'hover:bg-green-50 text-navy-400 hover:text-green-600'}`}>
                                  {l.status === 'actif' ? <Ban size={14} /> : <CheckCircle2 size={14} />}
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile ligues */}
                <div className="lg:hidden divide-y divide-navy-100">
                  {filteredLigues.map((l) => {
                    const sc = getStatusConfig(l.status);
                    const ligueClubs = clubs.filter((c) => c.ligueId === l.id);
                    return (
                      <div key={l.id} className={`p-4 ${l.status !== 'actif' ? 'opacity-70' : ''}`}>
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${l.status === 'actif' ? 'bg-blue-500' : 'bg-navy-200'}`}>
                              {l.logo_url
                                ? <img src={l.logo_url} alt={`Logo ${l.name}`} className="h-full w-full rounded-xl bg-white object-contain" />
                                : <Globe size={16} className="text-white" />}
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-600 text-navy-800 truncate">{l.name}</p>
                              <p className="text-xs font-mono text-navy-400">{l.code} · {l.region}</p>
                              <span className={`text-xs font-600 px-2 py-0.5 rounded-md border ${sc.color}`}>{sc.label}</span>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button onClick={() => setLigueModal({ open: true, ligue: l })} className="p-2 rounded-lg hover:bg-blue-50 text-navy-400 hover:text-blue-600 transition-colors">
                              <Edit2 size={15} />
                            </button>
                            <button onClick={() => setDeactivateTarget({ id: l.id, name: l.name, isActive: l.status === 'actif', type: 'ligue' })}
                              className={`p-2 rounded-lg transition-colors ${l.status === 'actif' ? 'hover:bg-red-50 text-navy-400 hover:text-red-600' : 'hover:bg-green-50 text-navy-400 hover:text-green-600'}`}>
                              {l.status === 'actif' ? <Ban size={15} /> : <CheckCircle2 size={15} />}
                            </button>
                          </div>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 pl-13">
                          {l.president && <span className="text-xs text-navy-600">{l.president}</span>}
                          <span className="text-xs text-navy-500 flex items-center gap-1"><Building2 size={10} />{ligueClubs.length} clubs</span>
                          <span className="text-xs text-navy-500 flex items-center gap-1"><Users size={10} />{l.membersCount} membres</span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="px-5 py-3.5 border-t border-navy-100 bg-navy-50/30">
                  <p className="text-xs text-navy-500">
                    Affichage de <span className="font-600 text-navy-700">{filteredLigues.length}</span> ligues sur <span className="font-600 text-navy-700">{ligues.length}</span>
                  </p>
                </div>
              </>
            )
          )}
        </div>
      </div>

      {/* Modals */}
      {clubModal.open && (
        <ClubModal club={clubModal.club} ligues={ligues} onClose={() => setClubModal({ open: false, club: null })} onSaved={fetchData} />
      )}
      {ligueModal.open && (
        <LigueModal ligue={ligueModal.ligue} onClose={() => setLigueModal({ open: false, ligue: null })} onSaved={fetchData} />
      )}
      {deactivateTarget && (
        <DeactivateModal
          name={deactivateTarget.name}
          isActive={deactivateTarget.isActive}
          onClose={() => setDeactivateTarget(null)}
          onConfirm={handleToggleStatus}
        />
      )}

      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}
