'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Plus, Search, RefreshCw, X, Save, Edit3, Trash2, Building2, Globe, MapPin, CheckCircle2, XCircle, AlertCircle, Shield, BarChart2, ArrowRight, Layers, User, LayoutGrid, List,  } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';
import OrganizationLogoField, { isValidOrganizationLogoUrl } from '@/components/OrganizationLogoField';


// ─── Types ────────────────────────────────────────────────────────────────────

type EntityStatus = 'actif' | 'inactif' | 'suspendu';

interface Ligue {
  id: string;
  name: string;
  code: string;
  region: string;
  district: string;
  capacity_quota: number;
  president: string;
  phone: string;
  email: string;
  address: string;
  logo_url: string | null;
  status: EntityStatus;
  clubs_count: number;
  members_count: number;
  description: string;
  created_at: string;
}

interface Club {
  id: string;
  name: string;
  code: string;
  ligue_id: string | null;
  ligue_name: string;
  district: string;
  city: string;
  capacity_quota: number;
  president: string;
  phone: string;
  email: string;
  address: string;
  logo_url: string | null;
  status: EntityStatus;
  members_count: number;
  athletes_count: number;
  disciplines: string[];
  created_at: string;
}

type ViewTab = 'ligues' | 'clubs' | 'assign';
type ViewMode = 'grid' | 'list';

const EMPTY_LIGUE = {
  name: '', code: '', region: '', district: '', capacity_quota: '', president: '',
  phone: '', email: '', address: '', logo_url: '', status: 'actif' as EntityStatus, description: '',
};

const EMPTY_CLUB = {
  name: '', code: '', ligue_id: '', district: '', city: '', capacity_quota: '',
  president: '', phone: '', email: '', address: '', logo_url: '', status: 'actif' as EntityStatus,
  disciplines: [] as string[],
};

const STATUS_CONFIG: Record<EntityStatus, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  actif:    { label: 'Actif',    color: 'text-green-700',  bg: 'bg-green-100',  icon: CheckCircle2 },
  inactif:  { label: 'Inactif',  color: 'text-slate-600',  bg: 'bg-slate-100',  icon: XCircle },
  suspendu: { label: 'Suspendu', color: 'text-red-700',    bg: 'bg-red-100',    icon: AlertCircle },
};

const DISCIPLINES = ['Kyorugi', 'Poomsae', 'Cassé'];
const DISTRICTS = ['District Nord', 'District Centre', 'District Côtier', 'District Nord-Ouest', 'District Sud', 'District Est', 'District Ouest'];

function StatusBadge({ status }: { status: EntityStatus }) {
  const cfg = STATUS_CONFIG[status] ?? STATUS_CONFIG.inactif;
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${cfg.color} ${cfg.bg}`}>
      <Icon size={11} />
      {cfg.label}
    </span>
  );
}

// ─── Ligue Form Modal ─────────────────────────────────────────────────────────

interface LigueModalProps {
  ligue?: Ligue | null;
  onClose: () => void;
  onSaved: () => void;
}

function LigueModal({ ligue, onClose, onSaved }: LigueModalProps) {
  const supabase = createClient();
  const { user } = useAuth();
  const { success: toastSuccess, error: toastError } = useToast();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(() =>
    ligue
      ? { name: ligue.name, code: ligue.code, region: ligue.region, district: ligue.district ?? '',
          capacity_quota: String(ligue.capacity_quota ?? 0), president: ligue.president,
          phone: ligue.phone ?? '', email: ligue.email ?? '', address: ligue.address ?? '',
          logo_url: ligue.logo_url ?? '', status: ligue.status, description: ligue.description ?? '' }
      : { ...EMPTY_LIGUE }
  );

  const set = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }));

  const handleSave = async () => {
    if (!form.name.trim() || !form.code.trim()) {
      toastError('Nom et code sont requis');
      return;
    }
    const logoUrl = form.logo_url.trim();
    if (!ligue && !logoUrl) {
      toastError('Le logo est obligatoire pour créer une ligue.');
      return;
    }
    if (logoUrl && !isValidOrganizationLogoUrl(logoUrl)) {
      toastError('Le logo doit être une image accessible par une URL HTTP ou HTTPS.');
      return;
    }
    setSaving(true);
    const payload = {
      name: form.name.trim(),
      code: form.code.trim().toUpperCase(),
      region: form.region.trim(),
      district: form.district,
      capacity_quota: parseInt(form.capacity_quota) || 0,
      president: form.president.trim(),
      phone: form.phone.trim(),
      email: form.email.trim(),
      address: form.address.trim(),
      logo_url: logoUrl || null,
      status: form.status,
      description: form.description.trim(),
      updated_at: new Date().toISOString(),
    };
    const { error } = ligue
      ? await supabase.from('ligues').update(payload).eq('id', ligue.id)
      : await supabase.from('ligues').insert({ ...payload, created_by: user?.id });
    setSaving(false);
    if (error) { toastError(error.message); return; }
    toastSuccess(ligue ? 'Ligue mise à jour' : 'Ligue créée');
    onSaved();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-6 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-100 flex items-center justify-center">
              <Globe size={20} className="text-blue-600" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-800">{ligue ? 'Modifier la Ligue' : 'Créer une Ligue'}</h2>
              <p className="text-xs text-slate-500">Informations, district et quota de capacité</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors">
            <X size={18} />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Nom de la Ligue *</label>
              <input value={form.name} onChange={e => set('name', e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
                placeholder="Nom de la ligue" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Code *</label>
              <input value={form.code} onChange={e => set('code', e.target.value.toUpperCase())}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
                placeholder="ex: LT" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Statut</label>
              <select value={form.status} onChange={e => set('status', e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400">
                <option value="actif">Actif</option>
                <option value="inactif">Inactif</option>
                <option value="suspendu">Suspendu</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Région</label>
              <input value={form.region} onChange={e => set('region', e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
                list="ci-regions"
                placeholder="Région" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">District</label>
              <select value={form.district} onChange={e => set('district', e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400">
                <option value="">— Sélectionner —</option>
                {DISTRICTS.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Quota de Capacité (clubs)</label>
              <input type="number" min={0} value={form.capacity_quota} onChange={e => set('capacity_quota', e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
                placeholder="ex: 120" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Président</label>
              <input value={form.president} onChange={e => set('president', e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
                placeholder="Nom du président" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Téléphone</label>
              <input value={form.phone} onChange={e => set('phone', e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
                placeholder="+225 XX XX XX XX XX" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Email</label>
              <input type="email" value={form.email} onChange={e => set('email', e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
                placeholder="contact@ligue.ci" />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Adresse</label>
              <input value={form.address} onChange={e => set('address', e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
                placeholder="Adresse complète" />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Description</label>
              <textarea value={form.description} onChange={e => set('description', e.target.value)} rows={2}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 resize-none"
                placeholder="Description optionnelle..." />
            </div>
            <div className="col-span-2">
              <OrganizationLogoField
                entityType="ligue"
                value={form.logo_url}
                onChange={value => set('logo_url', value)}
                required={!ligue}
                disabled={saving}
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 p-6 border-t border-slate-100">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-xl transition-colors">Annuler</button>
          <button onClick={handleSave} disabled={saving}
            className="flex items-center gap-2 px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-xl transition-colors disabled:opacity-50">
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
            {ligue ? 'Mettre à jour' : 'Créer la Ligue'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Club Form Modal ──────────────────────────────────────────────────────────

interface ClubModalProps {
  club?: Club | null;
  ligues: Ligue[];
  onClose: () => void;
  onSaved: () => void;
}

function ClubModal({ club, ligues, onClose, onSaved }: ClubModalProps) {
  const supabase = createClient();
  const { user } = useAuth();
  const { success: toastSuccess, error: toastError } = useToast();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(() =>
    club
      ? { name: club.name, code: club.code, ligue_id: club.ligue_id ?? '', district: club.district ?? '',
          city: club.city ?? '', capacity_quota: String(club.capacity_quota ?? 0), president: club.president,
          phone: club.phone ?? '', email: club.email ?? '', address: club.address ?? '', logo_url: club.logo_url ?? '',
          status: club.status, disciplines: club.disciplines ?? [] }
      : { ...EMPTY_CLUB }
  );

  const set = (k: string, v: string | string[]) => setForm(f => ({ ...f, [k]: v }));

  const toggleDiscipline = (d: string) => {
    setForm(f => ({
      ...f,
      disciplines: f.disciplines.includes(d) ? f.disciplines.filter(x => x !== d) : [...f.disciplines, d],
    }));
  };

  const handleSave = async () => {
    if (!form.name.trim() || !form.code.trim()) {
      toastError('Nom et code sont requis');
      return;
    }
    const logoUrl = form.logo_url.trim();
    if (!club && !logoUrl) {
      toastError('Le logo est obligatoire pour créer un club.');
      return;
    }
    if (logoUrl && !isValidOrganizationLogoUrl(logoUrl)) {
      toastError('Le logo doit être une image accessible par une URL HTTP ou HTTPS.');
      return;
    }
    setSaving(true);
    const selectedLigue = ligues.find(l => l.id === form.ligue_id);
    const payload = {
      name: form.name.trim(),
      code: form.code.trim().toUpperCase(),
      ligue_id: form.ligue_id || null,
      ligue_name: selectedLigue?.name ?? '',
      district: form.district,
      city: form.city.trim(),
      capacity_quota: parseInt(form.capacity_quota) || 0,
      president: form.president.trim(),
      phone: form.phone.trim(),
      email: form.email.trim(),
      address: form.address.trim(),
      logo_url: logoUrl || null,
      status: form.status,
      disciplines: form.disciplines,
      updated_at: new Date().toISOString(),
    };
    const { error } = club
      ? await supabase.from('clubs').update(payload).eq('id', club.id)
      : await supabase.from('clubs').insert({ ...payload, created_by: user?.id });
    setSaving(false);
    if (error) { toastError(error.message); return; }
    toastSuccess(club ? 'Club mis à jour' : 'Club créé');
    onSaved();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-6 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-green-100 flex items-center justify-center">
              <Building2 size={20} className="text-green-600" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-800">{club ? 'Modifier le Club' : 'Créer un Club'}</h2>
              <p className="text-xs text-slate-500">Informations, ligue, district et quota</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors">
            <X size={18} />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Nom du Club *</label>
              <input value={form.name} onChange={e => set('name', e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-500/30 focus:border-green-400"
                placeholder="Nom du club" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Code *</label>
              <input value={form.code} onChange={e => set('code', e.target.value.toUpperCase())}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-green-500/30 focus:border-green-400"
                placeholder="ex: CTT" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Statut</label>
              <select value={form.status} onChange={e => set('status', e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-500/30 focus:border-green-400">
                <option value="actif">Actif</option>
                <option value="inactif">Inactif</option>
                <option value="suspendu">Suspendu</option>
              </select>
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Ligue d&apos;appartenance</label>
              <select value={form.ligue_id} onChange={e => set('ligue_id', e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-500/30 focus:border-green-400">
                <option value="">— Non assigné —</option>
                {ligues.map(l => <option key={l.id} value={l.id}>{l.name} ({l.code})</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">District</label>
              <select value={form.district} onChange={e => set('district', e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-500/30 focus:border-green-400">
                <option value="">— Sélectionner —</option>
                {DISTRICTS.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Ville</label>
              <input value={form.city} onChange={e => set('city', e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-500/30 focus:border-green-400"
                list="ci-municipalities"
                placeholder="Commune" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Quota de Capacité (membres)</label>
              <input type="number" min={0} value={form.capacity_quota} onChange={e => set('capacity_quota', e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-500/30 focus:border-green-400"
                placeholder="ex: 50" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Président</label>
              <input value={form.president} onChange={e => set('president', e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-500/30 focus:border-green-400"
                placeholder="Nom du président" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Téléphone</label>
              <input value={form.phone} onChange={e => set('phone', e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-500/30 focus:border-green-400"
                placeholder="+225 XX XX XX XX XX" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Email</label>
              <input type="email" value={form.email} onChange={e => set('email', e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-500/30 focus:border-green-400"
                placeholder="contact@club.ci" />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Adresse</label>
              <input value={form.address} onChange={e => set('address', e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-500/30 focus:border-green-400"
                placeholder="Adresse complète" />
            </div>
            <div className="col-span-2">
              <OrganizationLogoField
                entityType="club"
                value={form.logo_url}
                onChange={value => set('logo_url', value)}
                required={!club}
                disabled={saving}
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Disciplines</label>
              <div className="flex gap-2 flex-wrap">
                {DISCIPLINES.map(d => (
                  <button key={d} type="button" onClick={() => toggleDiscipline(d)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      form.disciplines.includes(d)
                        ? 'bg-green-600 text-white border-green-600' :'bg-white text-slate-600 border-slate-200 hover:border-green-400'
                    }`}>
                    {d === 'Cassé' ? 'Casse' : d}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 p-6 border-t border-slate-100">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-xl transition-colors">Annuler</button>
          <button onClick={handleSave} disabled={saving}
            className="flex items-center gap-2 px-5 py-2 bg-green-600 hover:bg-green-700 text-white text-sm font-medium rounded-xl transition-colors disabled:opacity-50">
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
            {club ? 'Mettre à jour' : 'Créer le Club'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Assign Modal ─────────────────────────────────────────────────────────────

interface AssignModalProps {
  club: Club;
  ligues: Ligue[];
  onClose: () => void;
  onSaved: () => void;
}

function AssignModal({ club, ligues, onClose, onSaved }: AssignModalProps) {
  const supabase = createClient();
  const { success: toastSuccess, error: toastError } = useToast();
  const [saving, setSaving] = useState(false);
  const [selectedLigueId, setSelectedLigueId] = useState(club.ligue_id ?? '');
  const [selectedDistrict, setSelectedDistrict] = useState(club.district ?? '');
  const [capacityQuota, setCapacityQuota] = useState(String(club.capacity_quota ?? 0));

  const handleAssign = async () => {
    setSaving(true);
    const selectedLigue = ligues.find(l => l.id === selectedLigueId);
    const { error } = await supabase.from('clubs').update({
      ligue_id: selectedLigueId || null,
      ligue_name: selectedLigue?.name ?? '',
      district: selectedDistrict,
      capacity_quota: parseInt(capacityQuota) || 0,
      updated_at: new Date().toISOString(),
    }).eq('id', club.id);
    setSaving(false);
    if (error) { toastError(error.message); return; }
    toastSuccess('Club assigné avec succès');
    onSaved();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between p-6 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-violet-100 flex items-center justify-center">
              <ArrowRight size={20} className="text-violet-600" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-800">Assigner à une Ligue</h2>
              <p className="text-xs text-slate-500 truncate max-w-[200px]">{club.name}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors">
            <X size={18} />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">Ligue</label>
            <select value={selectedLigueId} onChange={e => setSelectedLigueId(e.target.value)}
              className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-400">
              <option value="">— Non assigné —</option>
              {ligues.map(l => (
                <option key={l.id} value={l.id}>
                  {l.name} ({l.code}) — {l.district || 'Aucun district'}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">District</label>
            <select value={selectedDistrict} onChange={e => setSelectedDistrict(e.target.value)}
              className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-400">
              <option value="">— Sélectionner —</option>
              {DISTRICTS.map(d => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">Quota de Capacité (membres)</label>
            <input type="number" min={0} value={capacityQuota} onChange={e => setCapacityQuota(e.target.value)}
              className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-400"
              placeholder="ex: 50" />
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 p-6 border-t border-slate-100">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-xl transition-colors">Annuler</button>
          <button onClick={handleAssign} disabled={saving}
            className="flex items-center gap-2 px-5 py-2 bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium rounded-xl transition-colors disabled:opacity-50">
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <ArrowRight size={14} />}
            Assigner
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function FederationLeagueClubAdminPage() {
  const supabase = createClient();
  const { success: toastSuccess, error: toastError, toasts, removeToast } = useToast();

  const [tab, setTab] = useState<ViewTab>('ligues');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [ligues, setLigues] = useState<Ligue[]>([]);
  const [clubs, setClubs] = useState<Club[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterDistrict, setFilterDistrict] = useState('');
  const [filterStatus, setFilterStatus] = useState<EntityStatus | ''>('');
  const [filterLigue, setFilterLigue] = useState('');

  // Modals
  const [ligueModal, setLigueModal] = useState<{ open: boolean; ligue?: Ligue | null }>({ open: false });
  const [clubModal, setClubModal] = useState<{ open: boolean; club?: Club | null }>({ open: false });
  const [assignModal, setAssignModal] = useState<{ open: boolean; club?: Club }>({ open: false });
  const [deleteConfirm, setDeleteConfirm] = useState<{ type: 'ligue' | 'club'; id: string; name: string } | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    const [liguesResult, clubsResult] = await Promise.all([
      supabase.from('ligues').select('*').order('name'),
      supabase.from('clubs').select('*').order('name'),
    ]);
    setLigues((liguesResult.data as Ligue[]) ?? []);
    setClubs((clubsResult.data as Club[]) ?? []);
    setLoading(false);
  }, [supabase]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleDelete = async () => {
    if (!deleteConfirm) return;
    const { error } = deleteConfirm.type === 'ligue' ? await supabase.from('ligues').delete().eq('id', deleteConfirm.id)
      : await supabase.from('clubs').delete().eq('id', deleteConfirm.id);
    if (error) { toastError(error.message); }
    else { toastSuccess(`${deleteConfirm.type === 'ligue' ? 'Ligue' : 'Club'} supprimé(e)`); fetchData(); }
    setDeleteConfirm(null);
  };

  // Filtered data
  const filteredLigues = ligues.filter(l => {
    const q = search.toLowerCase();
    const matchSearch = !q || l.name.toLowerCase().includes(q) || l.code.toLowerCase().includes(q) || (l.region ?? '').toLowerCase().includes(q);
    const matchDistrict = !filterDistrict || l.district === filterDistrict;
    const matchStatus = !filterStatus || l.status === filterStatus;
    return matchSearch && matchDistrict && matchStatus;
  });

  const filteredClubs = clubs.filter(c => {
    const q = search.toLowerCase();
    const matchSearch = !q || c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q) || (c.city ?? '').toLowerCase().includes(q);
    const matchDistrict = !filterDistrict || c.district === filterDistrict;
    const matchStatus = !filterStatus || c.status === filterStatus;
    const matchLigue = !filterLigue || c.ligue_id === filterLigue;
    return matchSearch && matchDistrict && matchStatus && matchLigue;
  });

  // Stats
  const totalCapacityLigues = ligues.reduce((s, l) => s + (l.capacity_quota ?? 0), 0);
  const totalCapacityClubs = clubs.reduce((s, c) => s + (c.capacity_quota ?? 0), 0);
  const unassignedClubs = clubs.filter(c => !c.ligue_id).length;
  const activeClubs = clubs.filter(c => c.status === 'actif').length;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Header */}
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-600 to-violet-600 flex items-center justify-center shadow-lg">
                <Shield size={22} className="text-white" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-slate-900">Admin Fédéral — Ligues & Clubs</h1>
                <p className="text-sm text-slate-500 mt-0.5">Créer, organiser et assigner des clubs aux ligues avec quotas et districts</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={fetchData} className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-500 transition-colors">
                <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
              </button>
              {tab === 'ligues' && (
                <button onClick={() => setLigueModal({ open: true, ligue: null })}
                  className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-xl transition-colors">
                  <Plus size={16} /> Nouvelle Ligue
                </button>
              )}
              {tab === 'clubs' && (
                <button onClick={() => setClubModal({ open: true, club: null })}
                  className="flex items-center gap-2 px-4 py-2 bg-green-600 hover:bg-green-700 text-white text-sm font-medium rounded-xl transition-colors">
                  <Plus size={16} /> Nouveau Club
                </button>
              )}
            </div>
          </div>

          {/* KPI Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5">
            {[
              { label: 'Ligues', value: ligues.length, icon: Globe, color: 'text-blue-600', bg: 'bg-blue-50' },
              { label: 'Clubs Actifs', value: activeClubs, icon: Building2, color: 'text-green-600', bg: 'bg-green-50' },
              { label: 'Non Assignés', value: unassignedClubs, icon: AlertCircle, color: 'text-amber-600', bg: 'bg-amber-50' },
              { label: 'Quota Total Clubs', value: totalCapacityClubs, icon: BarChart2, color: 'text-violet-600', bg: 'bg-violet-50' },
            ].map(kpi => (
              <div key={kpi.label} className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3">
                <div className={`w-9 h-9 rounded-lg ${kpi.bg} flex items-center justify-center flex-shrink-0`}>
                  <kpi.icon size={18} className={kpi.color} />
                </div>
                <div>
                  <div className="text-xl font-bold text-slate-800">{kpi.value}</div>
                  <div className="text-xs text-slate-500">{kpi.label}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-5">
        <div className="flex items-center gap-1 bg-white rounded-xl border border-slate-200 p-1 w-fit">
          {([
            { key: 'ligues', label: 'Ligues', icon: Globe, count: ligues.length },
            { key: 'clubs', label: 'Clubs', icon: Building2, count: clubs.length },
            { key: 'assign', label: 'Assignation', icon: ArrowRight, count: unassignedClubs },
          ] as const).map(t => (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                tab === t.key ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'
              }`}>
              <t.icon size={15} />
              {t.label}
              <span className={`text-xs px-1.5 py-0.5 rounded-full ${tab === t.key ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'}`}>
                {t.count}
              </span>
            </button>
          ))}
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3 mt-4">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Rechercher..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400" />
          </div>
          <select value={filterDistrict} onChange={e => setFilterDistrict(e.target.value)}
            className="border border-slate-200 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 text-slate-600">
            <option value="">Tous les districts</option>
            {DISTRICTS.map(d => <option key={d} value={d}>{d}</option>)}
          </select>
          <select value={filterStatus} onChange={e => setFilterStatus(e.target.value as EntityStatus | '')}
            className="border border-slate-200 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 text-slate-600">
            <option value="">Tous les statuts</option>
            <option value="actif">Actif</option>
            <option value="inactif">Inactif</option>
            <option value="suspendu">Suspendu</option>
          </select>
          {tab === 'clubs' && (
            <select value={filterLigue} onChange={e => setFilterLigue(e.target.value)}
              className="border border-slate-200 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 text-slate-600">
              <option value="">Toutes les ligues</option>
              {ligues.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          )}
          <div className="flex items-center gap-1 ml-auto">
            <button onClick={() => setViewMode('grid')}
              className={`p-2 rounded-lg transition-colors ${viewMode === 'grid' ? 'bg-slate-900 text-white' : 'text-slate-400 hover:bg-slate-100'}`}>
              <LayoutGrid size={15} />
            </button>
            <button onClick={() => setViewMode('list')}
              className={`p-2 rounded-lg transition-colors ${viewMode === 'list' ? 'bg-slate-900 text-white' : 'text-slate-400 hover:bg-slate-100'}`}>
              <List size={15} />
            </button>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5">

        {/* ── LIGUES TAB ── */}
        {tab === 'ligues' && (
          loading ? (
            <div className="flex items-center justify-center py-20 text-slate-400">
              <RefreshCw size={24} className="animate-spin mr-3" /> Chargement...
            </div>
          ) : filteredLigues.length === 0 ? (
            <div className="text-center py-20 text-slate-400">
              <Globe size={40} className="mx-auto mb-3 opacity-30" />
              <p className="font-medium">Aucune ligue trouvée</p>
              <p className="text-sm mt-1">Créez votre première ligue</p>
            </div>
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredLigues.map(ligue => {
                const clubsInLigue = clubs.filter(c => c.ligue_id === ligue.id);
                const usedCapacity = clubsInLigue.length;
                const quota = ligue.capacity_quota ?? 0;
                const pct = quota > 0 ? Math.min(100, Math.round((usedCapacity / quota) * 100)) : 0;
                return (
                  <div key={ligue.id} className="bg-white rounded-2xl border border-slate-200 p-5 hover:shadow-md transition-shadow">
                    <div className="flex items-start justify-between mb-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-blue-100 flex items-center justify-center flex-shrink-0">
                          {ligue.logo_url
                            ? <img src={ligue.logo_url} alt={`Logo ${ligue.name}`} className="h-full w-full rounded-xl bg-white object-contain" />
                            : <Globe size={18} className="text-blue-600" />}
                        </div>
                        <div>
                          <h3 className="font-semibold text-slate-800 text-sm leading-tight">{ligue.name}</h3>
                          <span className="text-xs font-mono text-slate-400">{ligue.code}</span>
                        </div>
                      </div>
                      <StatusBadge status={ligue.status} />
                    </div>

                    <div className="space-y-2 mb-4">
                      {ligue.district && (
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <MapPin size={12} className="text-slate-400" />
                          <span>{ligue.district}</span>
                        </div>
                      )}
                      {ligue.region && (
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <Layers size={12} className="text-slate-400" />
                          <span>{ligue.region}</span>
                        </div>
                      )}
                      {ligue.president && (
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <User size={12} className="text-slate-400" />
                          <span>{ligue.president}</span>
                        </div>
                      )}
                    </div>

                    {/* Capacity bar */}
                    <div className="mb-4">
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="text-slate-500">Clubs assignés</span>
                        <span className="font-medium text-slate-700">{usedCapacity} / {quota > 0 ? quota : '∞'}</span>
                      </div>
                      {quota > 0 && (
                        <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div className={`h-full rounded-full transition-all ${pct >= 90 ? 'bg-red-500' : pct >= 70 ? 'bg-amber-500' : 'bg-blue-500'}`}
                            style={{ width: `${pct}%` }} />
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 pt-3 border-t border-slate-100">
                      <button onClick={() => setLigueModal({ open: true, ligue })}
                        className="flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs text-slate-600 hover:bg-slate-50 rounded-lg transition-colors border border-slate-200">
                        <Edit3 size={12} /> Modifier
                      </button>
                      <button onClick={() => setDeleteConfirm({ type: 'ligue', id: ligue.id, name: ligue.name })}
                        className="p-1.5 text-red-400 hover:bg-red-50 rounded-lg transition-colors border border-slate-200">
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    {['Ligue', 'Code', 'District', 'Région', 'Président', 'Clubs', 'Quota', 'Statut', ''].map(h => (
                      <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLigues.map(ligue => {
                    const clubsInLigue = clubs.filter(c => c.ligue_id === ligue.id).length;
                    return (
                      <tr key={ligue.id} className="hover:bg-slate-50 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <div className="h-8 w-8 shrink-0 overflow-hidden rounded-lg border border-slate-100 bg-blue-50 flex items-center justify-center">
                              {ligue.logo_url
                                ? <img src={ligue.logo_url} alt={`Logo ${ligue.name}`} className="h-full w-full object-contain" />
                                : <Globe size={14} className="text-blue-500" />}
                            </div>
                            <span className="font-medium text-slate-800">{ligue.name}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-500 text-xs">{ligue.code}</td>
                        <td className="px-4 py-3 text-slate-600">{ligue.district || '—'}</td>
                        <td className="px-4 py-3 text-slate-600">{ligue.region || '—'}</td>
                        <td className="px-4 py-3 text-slate-600">{ligue.president || '—'}</td>
                        <td className="px-4 py-3 text-slate-700 font-medium">{clubsInLigue}</td>
                        <td className="px-4 py-3 text-slate-700">{ligue.capacity_quota ?? 0}</td>
                        <td className="px-4 py-3"><StatusBadge status={ligue.status} /></td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1">
                            <button onClick={() => setLigueModal({ open: true, ligue })} className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"><Edit3 size={14} /></button>
                            <button onClick={() => setDeleteConfirm({ type: 'ligue', id: ligue.id, name: ligue.name })} className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"><Trash2 size={14} /></button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}

        {/* ── CLUBS TAB ── */}
        {tab === 'clubs' && (
          loading ? (
            <div className="flex items-center justify-center py-20 text-slate-400">
              <RefreshCw size={24} className="animate-spin mr-3" /> Chargement...
            </div>
          ) : filteredClubs.length === 0 ? (
            <div className="text-center py-20 text-slate-400">
              <Building2 size={40} className="mx-auto mb-3 opacity-30" />
              <p className="font-medium">Aucun club trouvé</p>
              <p className="text-sm mt-1">Créez votre premier club</p>
            </div>
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredClubs.map(club => {
                const ligue = ligues.find(l => l.id === club.ligue_id);
                const quota = club.capacity_quota ?? 0;
                const used = club.members_count ?? 0;
                const pct = quota > 0 ? Math.min(100, Math.round((used / quota) * 100)) : 0;
                return (
                  <div key={club.id} className="bg-white rounded-2xl border border-slate-200 p-5 hover:shadow-md transition-shadow">
                    <div className="flex items-start justify-between mb-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-green-100 flex items-center justify-center flex-shrink-0">
                          {club.logo_url
                            ? <img src={club.logo_url} alt={`Logo ${club.name}`} className="h-full w-full rounded-xl object-contain bg-white" />
                            : <Building2 size={18} className="text-green-600" />}
                        </div>
                        <div>
                          <h3 className="font-semibold text-slate-800 text-sm leading-tight">{club.name}</h3>
                          <span className="text-xs font-mono text-slate-400">{club.code}</span>
                        </div>
                      </div>
                      <StatusBadge status={club.status} />
                    </div>

                    <div className="space-y-1.5 mb-3">
                      {ligue ? (
                        <div className="flex items-center gap-2 text-xs">
                          <Globe size={11} className="text-blue-500" />
                          <span className="text-blue-600 font-medium">{ligue.name}</span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 text-xs text-amber-600">
                          <AlertCircle size={11} />
                          <span>Non assigné à une ligue</span>
                        </div>
                      )}
                      {club.district && (
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <MapPin size={11} className="text-slate-400" />
                          <span>{club.district}</span>
                          {club.city && <span className="text-slate-400">· {club.city}</span>}
                        </div>
                      )}
                      {club.president && (
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <User size={11} className="text-slate-400" />
                          <span>{club.president}</span>
                        </div>
                      )}
                      {club.disciplines && club.disciplines.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {club.disciplines.map(d => (
                            <span key={d} className="px-1.5 py-0.5 bg-slate-100 text-slate-600 rounded text-xs">{d}</span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Capacity bar */}
                    <div className="mb-4">
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="text-slate-500">Membres</span>
                        <span className="font-medium text-slate-700">{used} / {quota > 0 ? quota : '∞'}</span>
                      </div>
                      {quota > 0 && (
                        <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div className={`h-full rounded-full transition-all ${pct >= 90 ? 'bg-red-500' : pct >= 70 ? 'bg-amber-500' : 'bg-green-500'}`}
                            style={{ width: `${pct}%` }} />
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 pt-3 border-t border-slate-100">
                      <button onClick={() => setAssignModal({ open: true, club })}
                        className="flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs text-violet-600 hover:bg-violet-50 rounded-lg transition-colors border border-violet-200">
                        <ArrowRight size={12} /> Assigner
                      </button>
                      <button onClick={() => setClubModal({ open: true, club })}
                        className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors border border-slate-200">
                        <Edit3 size={12} />
                      </button>
                      <button onClick={() => setDeleteConfirm({ type: 'club', id: club.id, name: club.name })}
                        className="p-1.5 text-red-400 hover:bg-red-50 rounded-lg transition-colors border border-slate-200">
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    {['Club', 'Code', 'Ligue', 'District', 'Ville', 'Membres', 'Quota', 'Disciplines', 'Statut', ''].map(h => (
                      <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredClubs.map(club => {
                    const ligue = ligues.find(l => l.id === club.ligue_id);
                    return (
                      <tr key={club.id} className="hover:bg-slate-50 transition-colors">
                        <td className="px-4 py-3 font-medium text-slate-800">{club.name}</td>
                        <td className="px-4 py-3 font-mono text-slate-500 text-xs">{club.code}</td>
                        <td className="px-4 py-3">
                          {ligue ? <span className="text-blue-600 text-xs font-medium">{ligue.name}</span>
                            : <span className="text-amber-600 text-xs">Non assigné</span>}
                        </td>
                        <td className="px-4 py-3 text-slate-600">{club.district || '—'}</td>
                        <td className="px-4 py-3 text-slate-600">{club.city || '—'}</td>
                        <td className="px-4 py-3 text-slate-700">{club.members_count ?? 0}</td>
                        <td className="px-4 py-3 text-slate-700">{club.capacity_quota ?? 0}</td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {(club.disciplines ?? []).map(d => (
                              <span key={d} className="px-1.5 py-0.5 bg-slate-100 text-slate-600 rounded text-xs">{d}</span>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3"><StatusBadge status={club.status} /></td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1">
                            <button onClick={() => setAssignModal({ open: true, club })} className="p-1.5 text-slate-400 hover:text-violet-600 hover:bg-violet-50 rounded-lg transition-colors"><ArrowRight size={14} /></button>
                            <button onClick={() => setClubModal({ open: true, club })} className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"><Edit3 size={14} /></button>
                            <button onClick={() => setDeleteConfirm({ type: 'club', id: club.id, name: club.name })} className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"><Trash2 size={14} /></button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}

        {/* ── ASSIGN TAB ── */}
        {tab === 'assign' && (
          <div className="space-y-6">
            {/* Unassigned clubs */}
            <div>
              <div className="flex items-center gap-2 mb-3">
                <AlertCircle size={16} className="text-amber-500" />
                <h2 className="font-semibold text-slate-800">Clubs non assignés ({unassignedClubs})</h2>
              </div>
              {unassignedClubs === 0 ? (
                <div className="bg-green-50 border border-green-200 rounded-2xl p-6 text-center">
                  <CheckCircle2 size={32} className="mx-auto mb-2 text-green-500" />
                  <p className="font-medium text-green-700">Tous les clubs sont assignés à une ligue</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {clubs.filter(c => !c.ligue_id).map(club => (
                    <div key={club.id} className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-amber-100 flex items-center justify-center flex-shrink-0">
                          <Building2 size={15} className="text-amber-600" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium text-slate-800 text-sm truncate">{club.name}</p>
                          <p className="text-xs text-slate-500">{club.code} · {club.city || 'Ville inconnue'}</p>
                        </div>
                      </div>
                      <button onClick={() => setAssignModal({ open: true, club })}
                        className="flex-shrink-0 flex items-center gap-1.5 px-3 py-1.5 bg-violet-600 hover:bg-violet-700 text-white text-xs font-medium rounded-lg transition-colors">
                        <ArrowRight size={12} /> Assigner
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Ligues with their clubs */}
            <div>
              <div className="flex items-center gap-2 mb-3">
                <Globe size={16} className="text-blue-500" />
                <h2 className="font-semibold text-slate-800">Ligues et leurs clubs</h2>
              </div>
              <div className="space-y-3">
                {ligues.map(ligue => {
                  const ligueClubs = clubs.filter(c => c.ligue_id === ligue.id);
                  const quota = ligue.capacity_quota ?? 0;
                  const pct = quota > 0 ? Math.min(100, Math.round((ligueClubs.length / quota) * 100)) : 0;
                  return (
                    <div key={ligue.id} className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                      <div className="flex items-center justify-between p-4 bg-slate-50 border-b border-slate-200">
                        <div className="flex items-center gap-3">
                          <Globe size={16} className="text-blue-600" />
                          <div>
                            <span className="font-semibold text-slate-800">{ligue.name}</span>
                            <span className="ml-2 text-xs font-mono text-slate-400">{ligue.code}</span>
                            {ligue.district && <span className="ml-2 text-xs text-slate-500">· {ligue.district}</span>}
                          </div>
                        </div>
                        <div className="flex items-center gap-4">
                          <div className="text-right">
                            <div className="text-sm font-semibold text-slate-700">{ligueClubs.length} / {quota > 0 ? quota : '∞'}</div>
                            <div className="text-xs text-slate-400">clubs</div>
                          </div>
                          {quota > 0 && (
                            <div className="w-24">
                              <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                                <div className={`h-full rounded-full ${pct >= 90 ? 'bg-red-500' : pct >= 70 ? 'bg-amber-500' : 'bg-blue-500'}`}
                                  style={{ width: `${pct}%` }} />
                              </div>
                              <div className="text-xs text-slate-400 text-right mt-0.5">{pct}%</div>
                            </div>
                          )}
                        </div>
                      </div>
                      {ligueClubs.length === 0 ? (
                        <div className="p-4 text-center text-sm text-slate-400">Aucun club assigné</div>
                      ) : (
                        <div className="divide-y divide-slate-100">
                          {ligueClubs.map(club => (
                            <div key={club.id} className="flex items-center justify-between px-4 py-3 hover:bg-slate-50 transition-colors">
                              <div className="flex items-center gap-3">
                                <Building2 size={14} className="text-green-500" />
                                <div>
                                  <span className="text-sm font-medium text-slate-700">{club.name}</span>
                                  <span className="ml-2 text-xs font-mono text-slate-400">{club.code}</span>
                                  {club.district && <span className="ml-2 text-xs text-slate-400">· {club.district}</span>}
                                </div>
                              </div>
                              <div className="flex items-center gap-3">
                                <StatusBadge status={club.status} />
                                <span className="text-xs text-slate-500">Quota: {club.capacity_quota ?? 0}</span>
                                <button onClick={() => setAssignModal({ open: true, club })}
                                  className="p-1.5 text-slate-400 hover:text-violet-600 hover:bg-violet-50 rounded-lg transition-colors">
                                  <Edit3 size={13} />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Delete Confirm */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-red-100 flex items-center justify-center">
                <Trash2 size={18} className="text-red-600" />
              </div>
              <div>
                <h3 className="font-semibold text-slate-800">Confirmer la suppression</h3>
                <p className="text-xs text-slate-500">Cette action est irréversible</p>
              </div>
            </div>
            <p className="text-sm text-slate-600 mb-5">
              Supprimer <strong>{deleteConfirm.name}</strong> ?
            </p>
            <div className="flex gap-3">
              <button onClick={() => setDeleteConfirm(null)} className="flex-1 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-xl transition-colors border border-slate-200">Annuler</button>
              <button onClick={handleDelete} className="flex-1 py-2 text-sm bg-red-600 hover:bg-red-700 text-white rounded-xl transition-colors font-medium">Supprimer</button>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      {ligueModal.open && (
        <LigueModal ligue={ligueModal.ligue} onClose={() => setLigueModal({ open: false })} onSaved={() => { setLigueModal({ open: false }); fetchData(); }} />
      )}
      {clubModal.open && (
        <ClubModal club={clubModal.club} ligues={ligues} onClose={() => setClubModal({ open: false })} onSaved={() => { setClubModal({ open: false }); fetchData(); }} />
      )}
      {assignModal.open && assignModal.club && (
        <AssignModal club={assignModal.club} ligues={ligues} onClose={() => setAssignModal({ open: false })} onSaved={() => { setAssignModal({ open: false }); fetchData(); }} />
      )}
    </div>
  );
}
