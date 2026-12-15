'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { Users, Search, X, RefreshCw, Download, CheckSquare, Square, Minus, Filter, ChevronDown, ChevronUp, Shield, Building2, CheckCircle2, Clock, AlertCircle, UserCheck, UserX, Ban, MoreHorizontal, Eye, Pencil, FileText, ChevronLeft, ChevronRight, SlidersHorizontal, ArrowUpDown,  } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import Link from '@/lib/next-compat/link';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type BeltId = 'blanche' | 'jaune' | 'orange' | 'verte' | 'bleue' | 'rouge' | '1dan' | '2dan' | '3dan' | '4dan' | '5dan' | '6dan';
type AthleteStatus = 'actif' | 'inactif' | 'suspendu';
type LicenseStatus = 'valide' | 'expiree' | 'suspendue' | 'non_licencie';
type BulkAction = 'activate' | 'deactivate' | 'suspend' | 'export' | 'verify_license' | 'revoke_license';
type SortField = 'name' | 'club' | 'ligue' | 'belt' | 'status' | 'created_at';
type SortDir = 'asc' | 'desc';

interface Athlete {
  id: string;
  name: string;
  license_no: string | null;
  club: string;
  ligue: string;
  belt: BeltId;
  status: AthleteStatus;
  age: number | null;
  gender: string | null;
  coach: string | null;
  category: string | null;
  email: string | null;
  national_ranking: number | null;
  created_at: string;
  updated_at: string;
}

interface Filters {
  search: string;
  status: AthleteStatus | '';
  belt: BeltId | '';
  ligue: string;
  club: string;
  gender: string;
  licenseStatus: LicenseStatus | '';
}

// ─── Config ───────────────────────────────────────────────────────────────────

const BELT_CONFIG: Record<BeltId, { label: string; dot: string; bg: string; border: string; text: string }> = {
  blanche: { label: 'Blanche',  dot: '#94a3b8', bg: 'bg-slate-50',   border: 'border-slate-300',  text: 'text-slate-700' },
  jaune:   { label: 'Jaune',    dot: '#ca8a04', bg: 'bg-yellow-50',  border: 'border-yellow-300', text: 'text-yellow-800' },
  orange:  { label: 'Orange',   dot: '#ea580c', bg: 'bg-orange-50',  border: 'border-orange-300', text: 'text-orange-800' },
  verte:   { label: 'Verte',    dot: '#16a34a', bg: 'bg-green-50',   border: 'border-green-300',  text: 'text-green-800' },
  bleue:   { label: 'Bleue',    dot: '#2563eb', bg: 'bg-blue-50',    border: 'border-blue-300',   text: 'text-blue-800' },
  rouge:   { label: 'Rouge',    dot: '#dc2626', bg: 'bg-red-50',     border: 'border-red-300',    text: 'text-red-800' },
  '1dan':  { label: '1er Dan',  dot: '#1e293b', bg: 'bg-slate-800',  border: 'border-slate-700',  text: 'text-white' },
  '2dan':  { label: '2e Dan',   dot: '#1e293b', bg: 'bg-slate-800',  border: 'border-slate-700',  text: 'text-white' },
  '3dan':  { label: '3e Dan',   dot: '#1e293b', bg: 'bg-slate-800',  border: 'border-slate-700',  text: 'text-white' },
  '4dan':  { label: '4e Dan',   dot: '#1e293b', bg: 'bg-slate-800',  border: 'border-slate-700',  text: 'text-white' },
  '5dan':  { label: '5e Dan',   dot: '#eab308', bg: 'bg-slate-900',  border: 'border-yellow-500', text: 'text-yellow-300' },
  '6dan':  { label: '6e Dan',   dot: '#eab308', bg: 'bg-slate-900',  border: 'border-yellow-500', text: 'text-yellow-300' },
};

const STATUS_CONFIG: Record<AthleteStatus, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  actif:    { label: 'Actif',    color: 'text-green-700',  bg: 'bg-green-50 border border-green-200',  icon: CheckCircle2 },
  inactif:  { label: 'Inactif',  color: 'text-slate-600',  bg: 'bg-slate-50 border border-slate-200',  icon: Clock },
  suspendu: { label: 'Suspendu', color: 'text-red-700',    bg: 'bg-red-50 border border-red-200',      icon: AlertCircle },
};

const LICENSE_CONFIG: Record<LicenseStatus, { label: string; color: string; bg: string }> = {
  valide:       { label: 'Valide',       color: 'text-emerald-700', bg: 'bg-emerald-50 border border-emerald-200' },
  expiree:      { label: 'Expirée',      color: 'text-amber-700',   bg: 'bg-amber-50 border border-amber-200' },
  suspendue:    { label: 'Suspendue',    color: 'text-red-700',     bg: 'bg-red-50 border border-red-200' },
  non_licencie: { label: 'Non licencié', color: 'text-slate-500',   bg: 'bg-slate-50 border border-slate-200' },
};

const BELT_IDS: BeltId[] = ['blanche', 'jaune', 'orange', 'verte', 'bleue', 'rouge', '1dan', '2dan', '3dan', '4dan', '5dan', '6dan'];
const PAGE_SIZE = 20;

function getLicenseStatus(athlete: Athlete): LicenseStatus {
  if (!athlete.license_no) return 'non_licencie';
  if (athlete.status === 'suspendu') return 'suspendue';
  // Simulate expiry: licenses with "2023" in them are expired
  if (athlete.license_no.includes('2023') || athlete.license_no.includes('2022')) return 'expiree';
  return 'valide';
}

function formatDate(d?: string | null) {
  if (!d) return '—';
  return new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d));
}

// ─── Belt Badge ───────────────────────────────────────────────────────────────

function BeltBadge({ belt }: { belt: BeltId }) {
  const cfg = BELT_CONFIG[belt];
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-semibold border ${cfg.bg} ${cfg.border} ${cfg.text}`}>
      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: cfg.dot }} />
      {cfg.label}
    </span>
  );
}

// ─── Status Badge ─────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: AthleteStatus }) {
  const cfg = STATUS_CONFIG[status];
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${cfg.bg} ${cfg.color}`}>
      <Icon size={11} />
      {cfg.label}
    </span>
  );
}

// ─── License Badge ────────────────────────────────────────────────────────────

function LicenseBadge({ licenseStatus }: { licenseStatus: LicenseStatus }) {
  const cfg = LICENSE_CONFIG[licenseStatus];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${cfg.bg} ${cfg.color}`}>
      {cfg.label}
    </span>
  );
}

// ─── Bulk Action Confirm Modal ────────────────────────────────────────────────

interface BulkConfirmModalProps {
  action: BulkAction;
  count: number;
  onConfirm: (notes: string) => void;
  onClose: () => void;
  loading: boolean;
}

const BULK_ACTION_CONFIG: Record<BulkAction, { label: string; desc: string; color: string; icon: React.ElementType }> = {
  activate:       { label: 'Activer',          desc: 'Les athlètes sélectionnés seront marqués comme actifs.',         color: 'text-green-700',  icon: UserCheck },
  deactivate:     { label: 'Désactiver',        desc: 'Les athlètes sélectionnés seront marqués comme inactifs.',       color: 'text-slate-600',  icon: UserX },
  suspend:        { label: 'Suspendre',         desc: 'Les athlètes sélectionnés seront suspendus.',                    color: 'text-red-700',    icon: Ban },
  export:         { label: 'Exporter CSV',      desc: 'Les profils sélectionnés seront exportés en fichier CSV.',       color: 'text-blue-700',   icon: Download },
  verify_license: { label: 'Valider licences',  desc: 'Les licences des athlètes sélectionnés seront validées.',        color: 'text-emerald-700',icon: CheckCircle2 },
  revoke_license: { label: 'Révoquer licences', desc: 'Les licences des athlètes sélectionnés seront révoquées.',       color: 'text-amber-700',  icon: AlertCircle },
};

function BulkConfirmModal({ action, count, onConfirm, onClose, loading }: BulkConfirmModalProps) {
  const [notes, setNotes] = useState('');
  const cfg = BULK_ACTION_CONFIG[action];
  const Icon = cfg.icon;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center">
              <Icon size={18} className={cfg.color} />
            </div>
            <div>
              <h2 className="text-base font-semibold text-navy-900">{cfg.label}</h2>
              <p className="text-xs text-navy-400">{count} athlète{count > 1 ? 's' : ''} sélectionné{count > 1 ? 's' : ''}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400 transition-colors">
            <X size={18} />
          </button>
        </div>
        <div className="px-6 py-5 space-y-4">
          <p className="text-sm text-navy-600">{cfg.desc}</p>
          {action !== 'export' && (
            <div>
              <label className="block text-xs font-medium text-navy-600 mb-1.5">Notes / Motif (optionnel)</label>
              <textarea
                value={notes}
                onChange={e => setNotes(e.target.value)}
                rows={3}
                placeholder="Ajouter un commentaire..."
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-400 resize-none"
              />
            </div>
          )}
        </div>
        <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 rounded-xl text-sm font-medium text-navy-600 hover:bg-slate-100 transition-colors">
            Annuler
          </button>
          <button
            onClick={() => onConfirm(notes)}
            disabled={loading}
            className="px-4 py-2 rounded-xl text-sm font-semibold bg-primary-600 text-white hover:bg-primary-700 disabled:opacity-50 transition-colors flex items-center gap-2"
          >
            {loading && <RefreshCw size={14} className="animate-spin" />}
            Confirmer
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Athlete Row Action Menu ──────────────────────────────────────────────────

interface RowMenuProps {
  athlete: Athlete;
  onStatusChange: (id: string, status: AthleteStatus) => void;
  onClose: () => void;
}

function RowMenu({ athlete, onStatusChange, onClose }: RowMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) onClose();
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [onClose]);

  return (
    <div ref={menuRef} className="absolute right-0 top-8 z-30 bg-white rounded-xl shadow-xl border border-slate-100 py-1 w-48 text-sm">
      <Link
        href={`/federation-athlete-management`}
        className="flex items-center gap-2.5 px-3 py-2 hover:bg-slate-50 text-navy-700 transition-colors"
        onClick={onClose}
      >
        <Eye size={14} className="text-navy-400" />
        Voir le profil
      </Link>
      <Link
        href={`/federation-athlete-management`}
        className="flex items-center gap-2.5 px-3 py-2 hover:bg-slate-50 text-navy-700 transition-colors"
        onClick={onClose}
      >
        <Pencil size={14} className="text-navy-400" />
        Modifier
      </Link>
      <div className="border-t border-slate-100 my-1" />
      {athlete.status !== 'actif' && (
        <button
          onClick={() => { onStatusChange(athlete.id, 'actif'); onClose(); }}
          className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-green-50 text-green-700 transition-colors"
        >
          <UserCheck size={14} />
          Activer
        </button>
      )}
      {athlete.status !== 'inactif' && (
        <button
          onClick={() => { onStatusChange(athlete.id, 'inactif'); onClose(); }}
          className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-slate-50 text-slate-600 transition-colors"
        >
          <UserX size={14} />
          Désactiver
        </button>
      )}
      {athlete.status !== 'suspendu' && (
        <button
          onClick={() => { onStatusChange(athlete.id, 'suspendu'); onClose(); }}
          className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-red-50 text-red-700 transition-colors"
        >
          <Ban size={14} />
          Suspendre
        </button>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function FederationAthletesPage() {
  useStaffGuard();
  const { user } = useAuth();
  const { addToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [loading, setLoading] = useState(true);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(0);

  const [filters, setFilters] = useState<Filters>({
    search: '', status: '', belt: '', ligue: '', club: '', gender: '', licenseStatus: '',
  });
  const [showFilters, setShowFilters] = useState(false);
  const [sortField, setSortField] = useState<SortField>('name');
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkAction, setBulkAction] = useState<BulkAction | null>(null);
  const [bulkLoading, setBulkLoading] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  // Distinct values for filter dropdowns
  const [ligues, setLigues] = useState<string[]>([]);
  const [clubs, setClubs] = useState<string[]>([]);

  // ─── Fetch ──────────────────────────────────────────────────────────────────

  const fetchAthletes = useCallback(async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('athletes')
        .select('id, name, license_no, club, ligue, belt, status, age, gender, coach, category, email, national_ranking, created_at, updated_at', { count: 'exact' });

      if (filters.search) {
        query = query.or(`name.ilike.%${filters.search}%,license_no.ilike.%${filters.search}%,club.ilike.%${filters.search}%,email.ilike.%${filters.search}%`);
      }
      if (filters.status) query = query.eq('status', filters.status);
      if (filters.belt) query = query.eq('belt', filters.belt);
      if (filters.ligue) query = query.ilike('ligue', `%${filters.ligue}%`);
      if (filters.club) query = query.ilike('club', `%${filters.club}%`);
      if (filters.gender) query = query.eq('gender', filters.gender);

      query = query.order(sortField, { ascending: sortDir === 'asc' });
      query = query.range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);

      const { data, error, count } = await query;
      if (error) throw error;

      let rows = (data ?? []) as Athlete[];

      // Client-side license status filter (derived field)
      if (filters.licenseStatus) {
        rows = rows.filter(a => getLicenseStatus(a) === filters.licenseStatus);
      }

      setAthletes(rows);
      setTotalCount(count ?? 0);
    } catch (err: any) {
      addToast({ type: 'error', message: err.message || 'Erreur lors du chargement.' });
    } finally {
      setLoading(false);
    }
  }, [filters, sortField, sortDir, page]);

  const fetchDistinctValues = useCallback(async () => {
    const { data: ligueData } = await supabase.from('athletes').select('ligue').not('ligue', 'is', null).neq('ligue', '');
    const { data: clubData } = await supabase.from('athletes').select('club').not('club', 'is', null).neq('club', '');
    const uniqueLigues: string[] = [...new Set(((ligueData as Array<{ ligue: string }> | null) ?? []).map((r) => r.ligue))].sort();
    const uniqueClubs: string[] = [...new Set(((clubData as Array<{ club: string }> | null) ?? []).map((r) => r.club))].sort();
    setLigues(uniqueLigues);
    setClubs(uniqueClubs);
  }, []);

  useEffect(() => { fetchAthletes(); }, [fetchAthletes]);
  useEffect(() => { fetchDistinctValues(); }, [fetchDistinctValues]);

  // Reset page on filter/sort change
  useEffect(() => { setPage(0); }, [filters, sortField, sortDir]);

  // ─── Selection ──────────────────────────────────────────────────────────────

  const allPageSelected = athletes.length > 0 && athletes.every(a => selectedIds.has(a.id));
  const somePageSelected = athletes.some(a => selectedIds.has(a.id)) && !allPageSelected;

  function toggleAll() {
    if (allPageSelected) {
      setSelectedIds(prev => {
        const next = new Set(prev);
        athletes.forEach(a => next.delete(a.id));
        return next;
      });
    } else {
      setSelectedIds(prev => {
        const next = new Set(prev);
        athletes.forEach(a => next.add(a.id));
        return next;
      });
    }
  }

  function toggleOne(id: string) {
    setSelectedIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  // ─── Sort ────────────────────────────────────────────────────────────────────

  function handleSort(field: SortField) {
    if (sortField === field) {
      setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  }

  function SortIcon({ field }: { field: SortField }) {
    if (sortField !== field) return <ArrowUpDown size={12} className="text-slate-300" />;
    return sortDir === 'asc'
      ? <ChevronUp size={12} className="text-primary-500" />
      : <ChevronDown size={12} className="text-primary-500" />;
  }

  // ─── Single Status Change ────────────────────────────────────────────────────

  async function handleSingleStatusChange(id: string, status: AthleteStatus) {
    const { error } = await supabase.from('athletes').update({ status, updated_at: new Date().toISOString() }).eq('id', id);
    if (error) {
      addToast({ type: 'error', message: error.message });
    } else {
      addToast({ type: 'success', message: 'Statut mis à jour.' });
      fetchAthletes();
    }
  }

  // ─── Bulk Actions ────────────────────────────────────────────────────────────

  async function executeBulkAction(notes: string) {
    if (!bulkAction) return;
    setBulkLoading(true);
    const ids = [...selectedIds];

    try {
      if (bulkAction === 'export') {
        const { data } = await supabase.from('athletes').select('*').in('id', ids);
        if (data) exportCSV(data);
        addToast({ type: 'success', message: `${ids.length} profil(s) exporté(s).` });
      } else if (bulkAction === 'activate') {
        const { error } = await supabase.from('athletes').update({ status: 'actif', updated_at: new Date().toISOString() }).in('id', ids);
        if (error) throw error;
        addToast({ type: 'success', message: `${ids.length} athlète(s) activé(s).` });
      } else if (bulkAction === 'deactivate') {
        const { error } = await supabase.from('athletes').update({ status: 'inactif', updated_at: new Date().toISOString() }).in('id', ids);
        if (error) throw error;
        addToast({ type: 'success', message: `${ids.length} athlète(s) désactivé(s).` });
      } else if (bulkAction === 'suspend') {
        const { error } = await supabase.from('athletes').update({ status: 'suspendu', updated_at: new Date().toISOString() }).in('id', ids);
        if (error) throw error;
        addToast({ type: 'success', message: `${ids.length} athlète(s) suspendu(s).` });
      } else if (bulkAction === 'verify_license' || bulkAction === 'revoke_license') {
        // Log audit entries for license actions
        const auditRows = ids.map(id => ({
          action: bulkAction === 'verify_license' ? 'license_verified' : 'license_revoked',
          performed_by: user?.id ?? null,
          target_user_id: id,
          notes: notes || null,
        }));
        await supabase.from('audit_logs').insert(auditRows.map(r => ({
          action: r.action,
          performed_by: r.performed_by,
          entity_type: 'athlete',
          entity_id: r.target_user_id,
          notes: r.notes,
        })));
        addToast({ type: 'success', message: `Licences ${bulkAction === 'verify_license' ? 'validées' : 'révoquées'} pour ${ids.length} athlète(s).` });
      }

      setSelectedIds(new Set());
      setBulkAction(null);
      fetchAthletes();
    } catch (err: any) {
      addToast({ type: 'error', message: err.message || 'Erreur lors de l\'action groupée.' });
    } finally {
      setBulkLoading(false);
    }
  }

  // ─── CSV Export ──────────────────────────────────────────────────────────────

  function exportCSV(data: any[]) {
    const headers = ['Nom', 'N° Licence', 'Club', 'Ligue', 'Ceinture', 'Statut', 'Genre', 'Âge', 'Catégorie', 'Email', 'Classement National', 'Date Inscription'];
    let rows = data.map(a => [
      a.name, a.license_no ?? '', a.club, a.ligue, a.belt, a.status,
      a.gender ?? '', a.age ?? '', a.category ?? '', a.email ?? '',
      a.national_ranking ?? '', formatDate(a.created_at),
    ]);
    const csv = [headers, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `athletes_federation_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function exportAll() {
    const { data } = await supabase.from('athletes').select('*').order('name');
    if (data) exportCSV(data);
    addToast({ type: 'success', message: 'Export complet lancé.' });
  }

  // ─── Stats ───────────────────────────────────────────────────────────────────

  const stats = {
    total: totalCount,
    actif: athletes.filter(a => a.status === 'actif').length,
    inactif: athletes.filter(a => a.status === 'inactif').length,
    suspendu: athletes.filter(a => a.status === 'suspendu').length,
    licensed: athletes.filter(a => a.license_no).length,
  };

  const totalPages = Math.ceil(totalCount / PAGE_SIZE);
  const activeFilterCount = Object.values(filters).filter(v => v !== '').length;

  // ─── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {bulkAction && (
        <BulkConfirmModal
          action={bulkAction}
          count={selectedIds.size}
          onConfirm={executeBulkAction}
          onClose={() => setBulkAction(null)}
          loading={bulkLoading}
        />
      )}

      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 py-6 space-y-5">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-navy-900 flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-primary-100 flex items-center justify-center">
                <Users size={20} className="text-primary-600" />
              </div>
              Gestion des Athlètes — Fédération
            </h1>
            <p className="text-sm text-navy-400 mt-1">Visualisez, filtrez et gérez en masse les profils athlètes</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={exportAll}
              className="flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-navy-700 hover:bg-slate-50 transition-colors"
            >
              <Download size={15} />
              Exporter tout
            </button>
            <button
              onClick={fetchAthletes}
              className="p-2.5 rounded-xl border border-slate-200 bg-white text-navy-500 hover:bg-slate-50 transition-colors"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {/* ── KPI Strip ── */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: 'Total', value: stats.total, color: 'text-navy-800', bg: 'bg-white', icon: Users },
            { label: 'Actifs', value: stats.actif, color: 'text-green-700', bg: 'bg-green-50', icon: CheckCircle2 },
            { label: 'Inactifs', value: stats.inactif, color: 'text-slate-600', bg: 'bg-slate-50', icon: Clock },
            { label: 'Suspendus', value: stats.suspendu, color: 'text-red-700', bg: 'bg-red-50', icon: AlertCircle },
            { label: 'Licenciés', value: stats.licensed, color: 'text-blue-700', bg: 'bg-blue-50', icon: FileText },
          ].map(kpi => {
            const Icon = kpi.icon;
            return (
              <div key={kpi.label} className={`${kpi.bg} rounded-xl border border-slate-100 px-4 py-3 flex items-center gap-3`}>
                <Icon size={18} className={kpi.color} />
                <div>
                  <p className="text-xs text-navy-400">{kpi.label}</p>
                  <p className={`text-xl font-bold ${kpi.color}`}>{kpi.value}</p>
                </div>
              </div>
            );
          })}
        </div>

        {/* ── Search + Filter Bar ── */}
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm">
          <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-100">
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={filters.search}
                onChange={e => setFilters(f => ({ ...f, search: e.target.value }))}
                placeholder="Rechercher par nom, licence, club, email..."
                className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-100 focus:border-primary-400 bg-slate-50"
              />
              {filters.search && (
                <button onClick={() => setFilters(f => ({ ...f, search: '' }))} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                  <X size={14} />
                </button>
              )}
            </div>
            <button
              onClick={() => setShowFilters(v => !v)}
              className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-sm font-medium transition-colors ${showFilters || activeFilterCount > 0 ? 'bg-primary-50 border-primary-200 text-primary-700' : 'border-slate-200 text-navy-600 hover:bg-slate-50'}`}
            >
              <SlidersHorizontal size={15} />
              Filtres
              {activeFilterCount > 0 && (
                <span className="w-5 h-5 rounded-full bg-primary-600 text-white text-xs flex items-center justify-center font-bold">
                  {activeFilterCount}
                </span>
              )}
            </button>
            {activeFilterCount > 0 && (
              <button
                onClick={() => setFilters({ search: '', status: '', belt: '', ligue: '', club: '', gender: '', licenseStatus: '' })}
                className="text-xs text-red-600 hover:text-red-700 font-medium px-2 py-1 rounded-lg hover:bg-red-50 transition-colors"
              >
                Réinitialiser
              </button>
            )}
          </div>

          {/* Filter Panel */}
          {showFilters && (
            <div className="px-4 py-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 border-b border-slate-100 bg-slate-50/50">
              {/* Status */}
              <div>
                <label className="block text-xs font-medium text-navy-500 mb-1.5">Statut</label>
                <select
                  value={filters.status}
                  onChange={e => setFilters(f => ({ ...f, status: e.target.value as AthleteStatus | '' }))}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs text-navy-700 bg-white focus:outline-none focus:ring-1 focus:ring-primary-300"
                >
                  <option value="">Tous</option>
                  <option value="actif">Actif</option>
                  <option value="inactif">Inactif</option>
                  <option value="suspendu">Suspendu</option>
                </select>
              </div>

              {/* Belt */}
              <div>
                <label className="block text-xs font-medium text-navy-500 mb-1.5">Ceinture</label>
                <select
                  value={filters.belt}
                  onChange={e => setFilters(f => ({ ...f, belt: e.target.value as BeltId | '' }))}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs text-navy-700 bg-white focus:outline-none focus:ring-1 focus:ring-primary-300"
                >
                  <option value="">Toutes</option>
                  {BELT_IDS.map(b => (
                    <option key={b} value={b}>{BELT_CONFIG[b].label}</option>
                  ))}
                </select>
              </div>

              {/* License Status */}
              <div>
                <label className="block text-xs font-medium text-navy-500 mb-1.5">Licence</label>
                <select
                  value={filters.licenseStatus}
                  onChange={e => setFilters(f => ({ ...f, licenseStatus: e.target.value as LicenseStatus | '' }))}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs text-navy-700 bg-white focus:outline-none focus:ring-1 focus:ring-primary-300"
                >
                  <option value="">Toutes</option>
                  <option value="valide">Valide</option>
                  <option value="expiree">Expirée</option>
                  <option value="suspendue">Suspendue</option>
                  <option value="non_licencie">Non licencié</option>
                </select>
              </div>

              {/* Ligue */}
              <div>
                <label className="block text-xs font-medium text-navy-500 mb-1.5">Ligue</label>
                <select
                  value={filters.ligue}
                  onChange={e => setFilters(f => ({ ...f, ligue: e.target.value }))}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs text-navy-700 bg-white focus:outline-none focus:ring-1 focus:ring-primary-300"
                >
                  <option value="">Toutes</option>
                  {ligues.map(l => <option key={l} value={l}>{l}</option>)}
                </select>
              </div>

              {/* Club */}
              <div>
                <label className="block text-xs font-medium text-navy-500 mb-1.5">Club</label>
                <select
                  value={filters.club}
                  onChange={e => setFilters(f => ({ ...f, club: e.target.value }))}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs text-navy-700 bg-white focus:outline-none focus:ring-1 focus:ring-primary-300"
                >
                  <option value="">Tous</option>
                  {clubs.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>

              {/* Gender */}
              <div>
                <label className="block text-xs font-medium text-navy-500 mb-1.5">Genre</label>
                <select
                  value={filters.gender}
                  onChange={e => setFilters(f => ({ ...f, gender: e.target.value }))}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs text-navy-700 bg-white focus:outline-none focus:ring-1 focus:ring-primary-300"
                >
                  <option value="">Tous</option>
                  <option value="H">Homme</option>
                  <option value="F">Femme</option>
                </select>
              </div>
            </div>
          )}

          {/* ── Bulk Action Bar ── */}
          {selectedIds.size > 0 && (
            <div className="px-4 py-3 bg-primary-50 border-b border-primary-100 flex flex-wrap items-center gap-3">
              <span className="text-sm font-semibold text-primary-700">
                {selectedIds.size} athlète{selectedIds.size > 1 ? 's' : ''} sélectionné{selectedIds.size > 1 ? 's' : ''}
              </span>
              <div className="flex flex-wrap items-center gap-2 ml-auto">
                <button
                  onClick={() => setBulkAction('activate')}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-100 text-green-700 text-xs font-semibold hover:bg-green-200 transition-colors"
                >
                  <UserCheck size={13} /> Activer
                </button>
                <button
                  onClick={() => setBulkAction('deactivate')}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 text-slate-600 text-xs font-semibold hover:bg-slate-200 transition-colors"
                >
                  <UserX size={13} /> Désactiver
                </button>
                <button
                  onClick={() => setBulkAction('suspend')}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-100 text-red-700 text-xs font-semibold hover:bg-red-200 transition-colors"
                >
                  <Ban size={13} /> Suspendre
                </button>
                <button
                  onClick={() => setBulkAction('verify_license')}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-100 text-emerald-700 text-xs font-semibold hover:bg-emerald-200 transition-colors"
                >
                  <CheckCircle2 size={13} /> Valider licences
                </button>
                <button
                  onClick={() => setBulkAction('revoke_license')}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-100 text-amber-700 text-xs font-semibold hover:bg-amber-200 transition-colors"
                >
                  <AlertCircle size={13} /> Révoquer licences
                </button>
                <button
                  onClick={() => setBulkAction('export')}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-100 text-blue-700 text-xs font-semibold hover:bg-blue-200 transition-colors"
                >
                  <Download size={13} /> Exporter
                </button>
                <button
                  onClick={() => setSelectedIds(new Set())}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 transition-colors"
                >
                  <X size={14} />
                </button>
              </div>
            </div>
          )}

          {/* ── Table ── */}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/80">
                  <th className="px-4 py-3 w-10">
                    <button onClick={toggleAll} className="flex items-center justify-center text-slate-400 hover:text-primary-600 transition-colors">
                      {allPageSelected ? (
                        <CheckSquare size={16} className="text-primary-600" />
                      ) : somePageSelected ? (
                        <Minus size={16} className="text-primary-400" />
                      ) : (
                        <Square size={16} />
                      )}
                    </button>
                  </th>
                  <th className="px-4 py-3 text-left">
                    <button onClick={() => handleSort('name')} className="flex items-center gap-1.5 text-xs font-semibold text-navy-500 uppercase tracking-wide hover:text-navy-800 transition-colors">
                      Athlète <SortIcon field="name" />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-left">
                    <span className="text-xs font-semibold text-navy-500 uppercase tracking-wide">N° Licence</span>
                  </th>
                  <th className="px-4 py-3 text-left">
                    <button onClick={() => handleSort('belt')} className="flex items-center gap-1.5 text-xs font-semibold text-navy-500 uppercase tracking-wide hover:text-navy-800 transition-colors">
                      Ceinture <SortIcon field="belt" />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-left">
                    <span className="text-xs font-semibold text-navy-500 uppercase tracking-wide">Licence</span>
                  </th>
                  <th className="px-4 py-3 text-left">
                    <button onClick={() => handleSort('club')} className="flex items-center gap-1.5 text-xs font-semibold text-navy-500 uppercase tracking-wide hover:text-navy-800 transition-colors">
                      Club <SortIcon field="club" />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-left">
                    <button onClick={() => handleSort('ligue')} className="flex items-center gap-1.5 text-xs font-semibold text-navy-500 uppercase tracking-wide hover:text-navy-800 transition-colors">
                      Ligue <SortIcon field="ligue" />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-left">
                    <button onClick={() => handleSort('status')} className="flex items-center gap-1.5 text-xs font-semibold text-navy-500 uppercase tracking-wide hover:text-navy-800 transition-colors">
                      Statut <SortIcon field="status" />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-left">
                    <span className="text-xs font-semibold text-navy-500 uppercase tracking-wide">Catégorie</span>
                  </th>
                  <th className="px-4 py-3 text-left">
                    <button onClick={() => handleSort('created_at')} className="flex items-center gap-1.5 text-xs font-semibold text-navy-500 uppercase tracking-wide hover:text-navy-800 transition-colors">
                      Inscription <SortIcon field="created_at" />
                    </button>
                  </th>
                  <th className="px-4 py-3 w-12" />
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  Array.from({ length: 8 }).map((_, i) => (
                    <tr key={i} className="border-b border-slate-50">
                      {Array.from({ length: 11 }).map((_, j) => (
                        <td key={j} className="px-4 py-3">
                          <div className="h-4 bg-slate-100 rounded animate-pulse" style={{ width: j === 0 ? 16 : j === 1 ? 120 : 80 }} />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : athletes.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="px-4 py-16 text-center">
                      <div className="flex flex-col items-center gap-3">
                        <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center">
                          <Users size={22} className="text-slate-300" />
                        </div>
                        <p className="text-sm font-medium text-navy-500">Aucun athlète trouvé</p>
                        <p className="text-xs text-navy-300">Modifiez vos filtres ou ajoutez des athlètes</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  athletes.map(athlete => {
                    const licenseStatus = getLicenseStatus(athlete);
                    const isSelected = selectedIds.has(athlete.id);
                    return (
                      <tr
                        key={athlete.id}
                        className={`border-b border-slate-50 hover:bg-slate-50/60 transition-colors ${isSelected ? 'bg-primary-50/40' : ''}`}
                      >
                        <td className="px-4 py-3">
                          <button onClick={() => toggleOne(athlete.id)} className="flex items-center justify-center text-slate-400 hover:text-primary-600 transition-colors">
                            {isSelected ? <CheckSquare size={16} className="text-primary-600" /> : <Square size={16} />}
                          </button>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-full bg-primary-100 flex items-center justify-center shrink-0">
                              <span className="text-xs font-bold text-primary-700">
                                {athlete.name?.split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase()}
                              </span>
                            </div>
                            <div>
                              <p className="text-sm font-semibold text-navy-800 leading-tight">{athlete.name}</p>
                              <p className="text-xs text-navy-400">{athlete.gender === 'H' ? 'Homme' : athlete.gender === 'F' ? 'Femme' : '—'}{athlete.age ? ` · ${athlete.age} ans` : ''}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-mono text-xs text-navy-600 bg-slate-100 px-2 py-0.5 rounded">
                            {athlete.license_no || '—'}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <BeltBadge belt={athlete.belt} />
                        </td>
                        <td className="px-4 py-3">
                          <LicenseBadge licenseStatus={licenseStatus} />
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <Building2 size={12} className="text-slate-400 shrink-0" />
                            <span className="text-xs text-navy-700 truncate max-w-[120px]">{athlete.club || '—'}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <Shield size={12} className="text-slate-400 shrink-0" />
                            <span className="text-xs text-navy-600 truncate max-w-[100px]">{athlete.ligue || '—'}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={athlete.status} />
                        </td>
                        <td className="px-4 py-3">
                          <span className="text-xs text-navy-500 truncate max-w-[100px] block">{athlete.category || '—'}</span>
                        </td>
                        <td className="px-4 py-3">
                          <span className="text-xs text-navy-400">{formatDate(athlete.created_at)}</span>
                        </td>
                        <td className="px-4 py-3 relative">
                          <button
                            onClick={() => setOpenMenuId(openMenuId === athlete.id ? null : athlete.id)}
                            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-navy-700 transition-colors"
                          >
                            <MoreHorizontal size={15} />
                          </button>
                          {openMenuId === athlete.id && (
                            <RowMenu
                              athlete={athlete}
                              onStatusChange={handleSingleStatusChange}
                              onClose={() => setOpenMenuId(null)}
                            />
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* ── Pagination ── */}
          {totalPages > 1 && (
            <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between">
              <p className="text-xs text-navy-400">
                {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, totalCount)} sur {totalCount} athlètes
              </p>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setPage(p => Math.max(0, p - 1))}
                  disabled={page === 0}
                  className="p-1.5 rounded-lg border border-slate-200 text-navy-500 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronLeft size={15} />
                </button>
                {Array.from({ length: Math.min(totalPages, 7) }).map((_, i) => {
                  const p = totalPages <= 7 ? i : page < 4 ? i : page > totalPages - 4 ? totalPages - 7 + i : page - 3 + i;
                  return (
                    <button
                      key={p}
                      onClick={() => setPage(p)}
                      className={`w-8 h-8 rounded-lg text-xs font-medium transition-colors ${page === p ? 'bg-primary-600 text-white' : 'border border-slate-200 text-navy-600 hover:bg-slate-50'}`}
                    >
                      {p + 1}
                    </button>
                  );
                })}
                <button
                  onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))}
                  disabled={page >= totalPages - 1}
                  className="p-1.5 rounded-lg border border-slate-200 text-navy-500 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronRight size={15} />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
