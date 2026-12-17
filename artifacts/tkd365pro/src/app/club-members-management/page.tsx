'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useClubGuard } from '@/hooks/useClubGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Users, Search, Edit2, Trash2, X, Save, Upload, Download, CheckCircle2, Clock, AlertCircle, XCircle, RefreshCw, FileText, Eye, Shield, Phone, Mail, Award, Calendar, AlertTriangle, CheckSquare, Square, Loader2, UserPlus, CreditCard } from 'lucide-react';


// ─── Types ────────────────────────────────────────────────────────────────────

type MemberStatus = 'actif' | 'inactif' | 'suspendu' | 'en_attente';
type SubscriptionInvoiceStatus = 'en_attente' | 'paye' | 'en_retard' | 'annule';
type ActiveView = 'list' | 'add' | 'edit' | 'csv';

interface ClubMember {
  id: string;
  club_id: string | null;
  user_id: string | null;
  full_name: string;
  email: string | null;
  phone: string | null;
  belt_grade: string | null;
  member_status: MemberStatus;
  license_no: string | null;
  date_of_birth: string | null;
  gender: string | null;
  joined_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface MemberSubscriptionInfo {
  payment_status: SubscriptionInvoiceStatus | null;
  last_paid_at: string | null;
  due_date: string | null;
}

interface MemberFormData {
  full_name: string;
  email: string;
  phone: string;
  belt_grade: string;
  member_status: MemberStatus;
  license_no: string;
  date_of_birth: string;
  gender: string;
  joined_at: string;
  notes: string;
}

interface CSVRow {
  rowIndex: number;
  full_name: string;
  email: string;
  phone: string;
  belt_grade: string;
  member_status: string;
  license_no: string;
  date_of_birth: string;
  gender: string;
  joined_at: string;
  notes: string;
  errors: string[];
  selected: boolean;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const statusConfig: Record<MemberStatus, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  actif:      { label: 'Actif',      color: 'text-green-700',  bg: 'bg-green-100',  icon: CheckCircle2 },
  inactif:    { label: 'Inactif',    color: 'text-slate-600',  bg: 'bg-slate-100',  icon: XCircle },
  suspendu:   { label: 'Suspendu',   color: 'text-red-700',    bg: 'bg-red-100',    icon: AlertCircle },
  en_attente: { label: 'En attente', color: 'text-amber-700',  bg: 'bg-amber-100',  icon: Clock },
};

const subscriptionStatusConfig: Record<SubscriptionInvoiceStatus, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  paye:       { label: 'Actif',           color: 'text-emerald-700', bg: 'bg-emerald-100', icon: CheckCircle2 },
  en_attente: { label: 'Paiement en attente', color: 'text-amber-700',  bg: 'bg-amber-100',   icon: Clock },
  en_retard:  { label: 'Expiré',          color: 'text-red-700',    bg: 'bg-red-100',     icon: AlertCircle },
  annule:     { label: 'Annulé',          color: 'text-slate-600',  bg: 'bg-slate-100',   icon: XCircle },
};

const beltOptions = [
  'blanche', 'jaune', 'orange', 'verte', 'bleue', 'rouge', 'noire',
  '1er dan', '2e dan', '3e dan', '4e dan', '5e dan', '6e dan', '7e dan', '8e dan', '9e dan'
];

const beltBadgeClass: Record<string, string> = {
  blanche: 'bg-gray-100 text-gray-700',
  jaune:   'bg-yellow-100 text-yellow-700',
  orange:  'bg-orange-100 text-orange-700',
  verte:   'bg-green-100 text-green-700',
  bleue:   'bg-blue-100 text-blue-700',
  rouge:   'bg-red-100 text-red-700',
  noire:   'bg-gray-800 text-white',
};

const defaultForm: MemberFormData = {
  full_name: '', email: '', phone: '', belt_grade: 'blanche',
  member_status: 'actif', license_no: '', date_of_birth: '',
  gender: 'M', joined_at: new Date().toISOString().split('T')[0], notes: '',
};

const CSV_TEMPLATE_HEADERS = 'full_name,email,phone,belt_grade,member_status,license_no,date_of_birth,gender,joined_at,notes';
const CSV_TEMPLATE_EXAMPLE = 'Jean Dupont,jean@example.com,0612345678,blanche,actif,LIC001,2000-01-15,M,2024-01-01,';

// ─── Component ────────────────────────────────────────────────────────────────

export default function ClubMembersManagementPage() {
  const { user, profile, loading: authLoading, isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useClubGuard();
  const supabase = createClient();
  const { toasts, removeToast, success: toastSuccess, error: toastError } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ─── State ─────────────────────────────────────────────────────────────────
  const [view, setView] = useState<ActiveView>('list');
  const [members, setMembers] = useState<ClubMember[]>([]);
  const [subscriptionMap, setSubscriptionMap] = useState<Record<string, MemberSubscriptionInfo>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [clubId, setClubId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<MemberStatus | 'all'>('all');
  const [beltFilter, setBeltFilter] = useState<string>('all');
  const [editingMember, setEditingMember] = useState<ClubMember | null>(null);
  const [form, setForm] = useState<MemberFormData>(defaultForm);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [viewingMember, setViewingMember] = useState<ClubMember | null>(null);

  // CSV state
  const [csvRows, setCsvRows] = useState<CSVRow[]>([]);
  const [csvParsing, setCsvParsing] = useState(false);
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvFileName, setCsvFileName] = useState('');

  // ─── Data Fetching ─────────────────────────────────────────────────────────
  const fetchClubId = useCallback(async () => {
    if (!user) return null;
    const { data } = await supabase
      .from('clubs')
      .select('id')
      .eq('created_by', user.id)
      .maybeSingle();
    if (data?.id) {
      setClubId(data.id);
      return data.id;
    }
    // fallback: check user_profiles club_id
    const { data: prof } = await supabase
      .from('user_profiles')
      .select('club_id')
      .eq('id', user.id)
      .maybeSingle();
    if (prof?.club_id) {
      setClubId(prof.club_id);
      return prof.club_id;
    }
    return null;
  }, [user, supabase]);

  const fetchMembers = useCallback(async (cid?: string | null) => {
    const targetClubId = cid ?? clubId;
    setLoading(true);
    try {
      let query = supabase
        .from('club_members')
        .select('*')
        .order('full_name', { ascending: true });
      if (targetClubId && !isSuperAdmin) {
        query = query.eq('club_id', targetClubId);
      }
      const { data, error } = await query;
      if (error) {
        if (error.code?.startsWith('42')) throw error;
        toastError('Erreur lors du chargement des membres');
        return;
      }
      const memberList = (data as ClubMember[]) || [];
      setMembers(memberList);

      // Fetch latest invoice per member
      if (memberList.length > 0) {
        const memberIds = memberList.map((m) => m.id);
        const { data: invoices } = await supabase
          .from('club_subscription_invoices')
          .select('member_id, payment_status, paid_at, due_date, created_at')
          .in('member_id', memberIds)
          .order('created_at', { ascending: false });

        if (invoices) {
          const map: Record<string, MemberSubscriptionInfo> = {};
          for (const inv of invoices) {
            if (!map[inv.member_id]) {
              // Pick the most recent invoice per member (already ordered by created_at desc)
              map[inv.member_id] = {
                payment_status: inv.payment_status as SubscriptionInvoiceStatus,
                last_paid_at: inv.paid_at || null,
                due_date: inv.due_date || null,
              };
            }
          }
          setSubscriptionMap(map);
        }
      }
    } catch (err: any) {
      toastError(err.message || 'Erreur inattendue');
    } finally {
      setLoading(false);
    }
  }, [clubId, isSuperAdmin, supabase, toastError]);

  useEffect(() => {
    if (!authLoading && user) {
      fetchClubId().then((cid) => fetchMembers(cid));
    }
  }, [authLoading, user]);

  // ─── Filtered Members ──────────────────────────────────────────────────────
  const filteredMembers = members.filter((m) => {
    const q = searchQuery.toLowerCase();
    const matchSearch = !q || m.full_name.toLowerCase().includes(q) ||
      (m.email?.toLowerCase().includes(q)) ||
      (m.license_no?.toLowerCase().includes(q)) ||
      (m.phone?.includes(q));
    const matchStatus = statusFilter === 'all' || m.member_status === statusFilter;
    const matchBelt = beltFilter === 'all' || m.belt_grade === beltFilter;
    return matchSearch && matchStatus && matchBelt;
  });

  // ─── Form Handlers ─────────────────────────────────────────────────────────
  const openAdd = () => {
    setEditingMember(null);
    setForm(defaultForm);
    setView('add');
  };

  const openEdit = (member: ClubMember) => {
    setEditingMember(member);
    setForm({
      full_name: member.full_name,
      email: member.email || '',
      phone: member.phone || '',
      belt_grade: member.belt_grade || 'blanche',
      member_status: member.member_status,
      license_no: member.license_no || '',
      date_of_birth: member.date_of_birth || '',
      gender: member.gender || 'M',
      joined_at: member.joined_at || '',
      notes: member.notes || '',
    });
    setView('edit');
  };

  const handleSave = async () => {
    if (!form.full_name.trim()) {
      toastError('Le nom complet est requis');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        full_name: form.full_name.trim(),
        email: form.email.trim() || null,
        phone: form.phone.trim() || null,
        belt_grade: form.belt_grade,
        member_status: form.member_status,
        license_no: form.license_no.trim() || null,
        date_of_birth: form.date_of_birth || null,
        gender: form.gender || null,
        joined_at: form.joined_at || null,
        notes: form.notes.trim() || null,
        club_id: clubId,
        updated_at: new Date().toISOString(),
      };

      if (editingMember) {
        const { error } = await supabase
          .from('club_members')
          .update(payload)
          .eq('id', editingMember.id);
        if (error) { toastError(error.message); return; }
        toastSuccess('Membre mis à jour avec succès');
      } else {
        const { error } = await supabase
          .from('club_members')
          .insert({ ...payload, created_at: new Date().toISOString() });
        if (error) { toastError(error.message); return; }
        toastSuccess('Membre ajouté avec succès');
      }
      setView('list');
      fetchMembers();
    } catch (err: any) {
      toastError(err.message || 'Erreur inattendue');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      const { error } = await supabase.from('club_members').delete().eq('id', id);
      if (error) { toastError(error.message); return; }
      toastSuccess('Membre supprimé');
      setMembers((prev) => prev.filter((m) => m.id !== id));
      if (viewingMember?.id === id) setViewingMember(null);
    } catch (err: any) {
      toastError(err.message || 'Erreur inattendue');
    } finally {
      setDeletingId(null);
    }
  };

  // ─── CSV Handlers ──────────────────────────────────────────────────────────
  const downloadTemplate = () => {
    const content = `${CSV_TEMPLATE_HEADERS}\n${CSV_TEMPLATE_EXAMPLE}`;
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'modele_import_membres.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const parseCSV = (text: string): CSVRow[] => {
    const lines = text.trim().split('\n');
    if (lines.length < 2) return [];
    const headers = lines[0].split(',').map((h) => h.trim().toLowerCase().replace(/"/g, ''));
    return lines.slice(1).map((line, idx) => {
      const values = line.split(',').map((v) => v.trim().replace(/"/g, ''));
      const row: Record<string, string> = {};
      headers.forEach((h, i) => { row[h] = values[i] || ''; });
      const errors: string[] = [];
      if (!row['full_name']) errors.push('Nom requis');
      const validStatuses = ['actif', 'inactif', 'suspendu', 'en_attente'];
      if (row['member_status'] && !validStatuses.includes(row['member_status'])) {
        errors.push(`Statut invalide: ${row['member_status']}`);
      }
      return {
        rowIndex: idx + 2,
        full_name: row['full_name'] || '',
        email: row['email'] || '',
        phone: row['phone'] || '',
        belt_grade: row['belt_grade'] || 'blanche',
        member_status: row['member_status'] || 'actif',
        license_no: row['license_no'] || '',
        date_of_birth: row['date_of_birth'] || '',
        gender: row['gender'] || 'M',
        joined_at: row['joined_at'] || new Date().toISOString().split('T')[0],
        notes: row['notes'] || '',
        errors,
        selected: errors.length === 0,
      };
    });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvFileName(file.name);
    setCsvParsing(true);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = ev.target?.result as string;
      const rows = parseCSV(text);
      setCsvRows(rows);
      setCsvParsing(false);
    };
    reader.readAsText(file, 'UTF-8');
    e.target.value = '';
  };

  const toggleRowSelect = (idx: number) => {
    setCsvRows((prev) => prev.map((r, i) => i === idx ? { ...r, selected: !r.selected } : r));
  };

  const toggleSelectAll = () => {
    const validRows = csvRows.filter((r) => r.errors.length === 0);
    const allSelected = validRows.every((r) => r.selected);
    setCsvRows((prev) => prev.map((r) => r.errors.length === 0 ? { ...r, selected: !allSelected } : r));
  };

  const handleCSVImport = async () => {
    const toImport = csvRows.filter((r) => r.selected && r.errors.length === 0);
    if (toImport.length === 0) { toastError('Aucune ligne valide sélectionnée'); return; }
    setCsvImporting(true);
    try {
      const payload = toImport.map((r) => ({
        full_name: r.full_name,
        email: r.email || null,
        phone: r.phone || null,
        belt_grade: r.belt_grade || 'blanche',
        member_status: (r.member_status as MemberStatus) || 'actif',
        license_no: r.license_no || null,
        date_of_birth: r.date_of_birth || null,
        gender: r.gender || null,
        joined_at: r.joined_at || null,
        notes: r.notes || null,
        club_id: clubId,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }));
      const { error } = await supabase.from('club_members').insert(payload);
      if (error) { toastError(error.message); return; }
      toastSuccess(`${toImport.length} membre(s) importé(s) avec succès`);
      setCsvRows([]);
      setCsvFileName('');
      setView('list');
      fetchMembers();
    } catch (err: any) {
      toastError(err.message || 'Erreur lors de l\'import');
    } finally {
      setCsvImporting(false);
    }
  };

  // ─── Loading / Auth Guard ──────────────────────────────────────────────────
  if (authLoading || guardLoading) {
    return (
      <div className="min-h-screen bg-navy-50 flex flex-col">
        <TopBar />
        <div className="flex-1 flex items-center justify-center">
          <Loader2 className="w-8 h-8 text-primary animate-spin" />
        </div>
      </div>
    );
  }

  if (!isAuthorized) return null;

  // ─── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-navy-50 flex flex-col">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 py-6 space-y-6">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-navy-900 flex items-center gap-2">
              <Users className="w-7 h-7 text-primary" />
              Gestion des Membres
            </h1>
            <p className="text-sm text-navy-500 mt-0.5">
              {members.length} membre{members.length !== 1 ? 's' : ''} enregistré{members.length !== 1 ? 's' : ''}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {view !== 'list' && (
              <button
                onClick={() => { setView('list'); setCsvRows([]); setCsvFileName(''); }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-navy-200 text-navy-600 text-sm font-medium hover:bg-navy-100 transition-colors"
              >
                <X className="w-4 h-4" /> Annuler
              </button>
            )}
            {view === 'list' && (
              <>
                <a
                  href="/club-access-badges"
                  className="flex items-center gap-1.5 rounded-lg border border-primary-200 bg-primary-50 px-3 py-2 text-sm font-semibold text-primary-700 transition-colors hover:bg-primary-100"
                >
                  <CreditCard className="h-4 w-4" /> Badges d’accès
                </a>
                <button
                  onClick={() => { setCsvRows([]); setCsvFileName(''); setView('csv'); }}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-navy-200 text-navy-600 text-sm font-medium hover:bg-navy-100 transition-colors"
                >
                  <Upload className="w-4 h-4" /> Import CSV
                </button>
                <button
                  onClick={openAdd}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-white text-sm font-semibold hover:bg-primary-600 transition-colors shadow-sm"
                >
                  <UserPlus className="w-4 h-4" /> Ajouter un membre
                </button>
              </>
            )}
          </div>
        </div>

        {/* ── LIST VIEW ── */}
        {view === 'list' && (
          <>
            {/* Filters */}
            <div className="bg-white rounded-xl border border-navy-200 p-4 flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-navy-400" />
                <input
                  type="text"
                  placeholder="Rechercher par nom, email, licence..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 rounded-lg border border-navy-200 text-sm text-navy-800 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as MemberStatus | 'all')}
                className="px-3 py-2 rounded-lg border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary bg-white"
              >
                <option value="all">Tous les statuts</option>
                {Object.entries(statusConfig).map(([k, v]) => (
                  <option key={k} value={k}>{v.label}</option>
                ))}
              </select>
              <select
                value={beltFilter}
                onChange={(e) => setBeltFilter(e.target.value)}
                className="px-3 py-2 rounded-lg border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary bg-white"
              >
                <option value="all">Toutes les ceintures</option>
                {beltOptions.map((b) => (
                  <option key={b} value={b}>{b.charAt(0).toUpperCase() + b.slice(1)}</option>
                ))}
              </select>
              <button
                onClick={() => fetchMembers()}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-navy-200 text-navy-600 text-sm hover:bg-navy-50 transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>

            {/* Table */}
            <div className="bg-white rounded-xl border border-navy-200 overflow-hidden">
              {loading ? (
                <div className="flex items-center justify-center py-16">
                  <Loader2 className="w-7 h-7 text-primary animate-spin" />
                </div>
              ) : filteredMembers.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-navy-400">
                  <Users className="w-12 h-12 mb-3 opacity-40" />
                  <p className="font-medium text-navy-600">Aucun membre trouvé</p>
                  <p className="text-sm mt-1">Ajoutez votre premier membre ou modifiez les filtres</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-navy-50 border-b border-navy-200">
                      <tr>
                        <th className="text-left px-4 py-3 font-semibold text-navy-600">Membre</th>
                        <th className="text-left px-4 py-3 font-semibold text-navy-600">Contact</th>
                        <th className="text-left px-4 py-3 font-semibold text-navy-600">Grade</th>
                        <th className="text-left px-4 py-3 font-semibold text-navy-600">Licence</th>
                        <th className="text-left px-4 py-3 font-semibold text-navy-600">Statut</th>
                        <th className="text-left px-4 py-3 font-semibold text-navy-600">Abonnement</th>
                        <th className="text-left px-4 py-3 font-semibold text-navy-600">Dernier paiement</th>
                        <th className="text-left px-4 py-3 font-semibold text-navy-600">Adhésion</th>
                        <th className="text-right px-4 py-3 font-semibold text-navy-600">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-100">
                      {filteredMembers.map((member) => {
                        const sc = statusConfig[member.member_status] || statusConfig.actif;
                        const StatusIcon = sc.icon;
                        const beltClass = beltBadgeClass[member.belt_grade || ''] || 'bg-navy-100 text-navy-700';
                        const subInfo = subscriptionMap[member.id];
                        const subCfg = subInfo?.payment_status ? subscriptionStatusConfig[subInfo.payment_status] : null;
                        const SubIcon = subCfg?.icon;
                        return (
                          <tr key={member.id} className="hover:bg-navy-50/50 transition-colors">
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-3">
                                <div className="w-9 h-9 rounded-full bg-primary-100 flex items-center justify-center flex-shrink-0">
                                  <span className="text-primary-700 font-bold text-sm">
                                    {member.full_name.charAt(0).toUpperCase()}
                                  </span>
                                </div>
                                <div>
                                  <p className="font-semibold text-navy-800">{member.full_name}</p>
                                  <p className="text-xs text-navy-400">{member.gender === 'F' ? 'Femme' : member.gender === 'M' ? 'Homme' : '—'}</p>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="space-y-0.5">
                                {member.email && (
                                  <div className="flex items-center gap-1 text-navy-600">
                                    <Mail className="w-3 h-3 text-navy-400" />
                                    <span className="text-xs">{member.email}</span>
                                  </div>
                                )}
                                {member.phone && (
                                  <div className="flex items-center gap-1 text-navy-600">
                                    <Phone className="w-3 h-3 text-navy-400" />
                                    <span className="text-xs">{member.phone}</span>
                                  </div>
                                )}
                                {!member.email && !member.phone && <span className="text-xs text-navy-300">—</span>}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${beltClass}`}>
                                {member.belt_grade ? member.belt_grade.charAt(0).toUpperCase() + member.belt_grade.slice(1) : '—'}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <span className="text-xs font-mono text-navy-600">
                                {member.license_no || <span className="text-navy-300">—</span>}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${sc.bg} ${sc.color}`}>
                                <StatusIcon className="w-3 h-3" />
                                {sc.label}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              {subCfg && SubIcon ? (
                                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${subCfg.bg} ${subCfg.color}`}>
                                  <SubIcon className="w-3 h-3" />
                                  {subCfg.label}
                                </span>
                              ) : (
                                <span className="text-xs text-navy-300">—</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-xs text-navy-500">
                              {subInfo?.last_paid_at
                                ? new Date(subInfo.last_paid_at).toLocaleDateString('fr-FR')
                                : <span className="text-navy-300">—</span>}
                            </td>
                            <td className="px-4 py-3 text-xs text-navy-500">
                              {member.joined_at ? new Date(member.joined_at).toLocaleDateString('fr-FR') : '—'}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center justify-end gap-1">
                                <button
                                  onClick={() => setViewingMember(member)}
                                  className="p-1.5 rounded-lg text-navy-400 hover:text-primary hover:bg-primary-50 transition-colors"
                                  title="Voir le profil"
                                >
                                  <Eye className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() => openEdit(member)}
                                  className="p-1.5 rounded-lg text-navy-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                                  title="Modifier"
                                >
                                  <Edit2 className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() => handleDelete(member.id)}
                                  disabled={deletingId === member.id}
                                  className="p-1.5 rounded-lg text-navy-400 hover:text-red-600 hover:bg-red-50 transition-colors disabled:opacity-50"
                                  title="Supprimer"
                                >
                                  {deletingId === member.id
                                    ? <Loader2 className="w-4 h-4 animate-spin" />
                                    : <Trash2 className="w-4 h-4" />}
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
          </>
        )}

        {/* ── ADD / EDIT FORM ── */}
        {(view === 'add' || view === 'edit') && (
          <div className="bg-white rounded-xl border border-navy-200 p-6">
            <h2 className="text-lg font-bold text-navy-800 mb-6 flex items-center gap-2">
              {view === 'add' ? <UserPlus className="w-5 h-5 text-primary" /> : <Edit2 className="w-5 h-5 text-blue-600" />}
              {view === 'add' ? 'Ajouter un nouveau membre' : `Modifier — ${editingMember?.full_name}`}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {/* Full Name */}
              <div className="sm:col-span-2">
                <label className="block text-sm font-semibold text-navy-700 mb-1.5">
                  Nom complet <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={form.full_name}
                  onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))}
                  placeholder="Prénom Nom"
                  className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                />
              </div>
              {/* Email */}
              <div>
                <label className="block text-sm font-semibold text-navy-700 mb-1.5">Email</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  placeholder="email@exemple.com"
                  className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                />
              </div>
              {/* Phone */}
              <div>
                <label className="block text-sm font-semibold text-navy-700 mb-1.5">Téléphone</label>
                <input
                  type="tel"
                  value={form.phone}
                  onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                  placeholder="06 12 34 56 78"
                  className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                />
              </div>
              {/* Belt Grade */}
              <div>
                <label className="block text-sm font-semibold text-navy-700 mb-1.5">Grade / Ceinture</label>
                <select
                  value={form.belt_grade}
                  onChange={(e) => setForm((f) => ({ ...f, belt_grade: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary bg-white"
                >
                  {beltOptions.map((b) => (
                    <option key={b} value={b}>{b.charAt(0).toUpperCase() + b.slice(1)}</option>
                  ))}
                </select>
              </div>
              {/* Status */}
              <div>
                <label className="block text-sm font-semibold text-navy-700 mb-1.5">Statut licence</label>
                <select
                  value={form.member_status}
                  onChange={(e) => setForm((f) => ({ ...f, member_status: e.target.value as MemberStatus }))}
                  className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary bg-white"
                >
                  {Object.entries(statusConfig).map(([k, v]) => (
                    <option key={k} value={k}>{v.label}</option>
                  ))}
                </select>
              </div>
              {/* License No */}
              <div>
                <label className="block text-sm font-semibold text-navy-700 mb-1.5">N° Licence</label>
                <input
                  type="text"
                  value={form.license_no}
                  onChange={(e) => setForm((f) => ({ ...f, license_no: e.target.value }))}
                  placeholder="LIC-2024-001"
                  className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                />
              </div>
              {/* Gender */}
              <div>
                <label className="block text-sm font-semibold text-navy-700 mb-1.5">Genre</label>
                <select
                  value={form.gender}
                  onChange={(e) => setForm((f) => ({ ...f, gender: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary bg-white"
                >
                  <option value="M">Homme</option>
                  <option value="F">Femme</option>
                  <option value="autre">Autre</option>
                </select>
              </div>
              {/* Date of Birth */}
              <div>
                <label className="block text-sm font-semibold text-navy-700 mb-1.5">Date de naissance</label>
                <input
                  type="date"
                  value={form.date_of_birth}
                  onChange={(e) => setForm((f) => ({ ...f, date_of_birth: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                />
              </div>
              {/* Joined At */}
              <div>
                <label className="block text-sm font-semibold text-navy-700 mb-1.5">Date d'adhésion</label>
                <input
                  type="date"
                  value={form.joined_at}
                  onChange={(e) => setForm((f) => ({ ...f, joined_at: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                />
              </div>
              {/* Notes */}
              <div className="sm:col-span-2">
                <label className="block text-sm font-semibold text-navy-700 mb-1.5">Notes</label>
                <textarea
                  value={form.notes}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                  rows={3}
                  placeholder="Informations complémentaires..."
                  className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary resize-none"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 mt-6 pt-5 border-t border-navy-100">
              <button
                onClick={() => setView('list')}
                className="px-4 py-2 rounded-lg border border-navy-200 text-navy-600 text-sm font-medium hover:bg-navy-50 transition-colors"
              >
                Annuler
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="flex items-center gap-2 px-5 py-2 rounded-lg bg-primary text-white text-sm font-semibold hover:bg-primary-600 transition-colors disabled:opacity-60 shadow-sm"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                {view === 'add' ? 'Ajouter le membre' : 'Enregistrer les modifications'}
              </button>
            </div>
          </div>
        )}

        {/* ── CSV IMPORT VIEW ── */}
        {view === 'csv' && (
          <div className="space-y-5">
            {/* Upload zone */}
            <div className="bg-white rounded-xl border border-navy-200 p-6">
              <div className="flex items-start justify-between mb-5">
                <div>
                  <h2 className="text-lg font-bold text-navy-800 flex items-center gap-2">
                    <Upload className="w-5 h-5 text-primary" /> Import en masse — CSV
                  </h2>
                  <p className="text-sm text-navy-500 mt-1">
                    Importez plusieurs membres à la fois depuis un fichier CSV.
                  </p>
                </div>
                <button
                  onClick={downloadTemplate}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-navy-200 text-navy-600 text-sm font-medium hover:bg-navy-50 transition-colors flex-shrink-0"
                >
                  <Download className="w-4 h-4" /> Télécharger le modèle
                </button>
              </div>

              {/* Drop zone */}
              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-navy-200 rounded-xl p-10 flex flex-col items-center justify-center cursor-pointer hover:border-primary hover:bg-primary-50/30 transition-all group"
              >
                <FileText className="w-10 h-10 text-navy-300 group-hover:text-primary mb-3 transition-colors" />
                <p className="font-semibold text-navy-600 group-hover:text-primary transition-colors">
                  {csvFileName ? csvFileName : 'Cliquez pour sélectionner un fichier CSV'}
                </p>
                <p className="text-xs text-navy-400 mt-1">Format: .csv — Encodage UTF-8</p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </div>

              {/* Column reference */}
              <div className="mt-4 p-3 bg-navy-50 rounded-lg">
                <p className="text-xs font-semibold text-navy-600 mb-1.5">Colonnes attendues :</p>
                <div className="flex flex-wrap gap-1.5">
                  {CSV_TEMPLATE_HEADERS.split(',').map((h) => (
                    <span key={h} className="px-2 py-0.5 bg-white border border-navy-200 rounded text-xs font-mono text-navy-600">{h}</span>
                  ))}
                </div>
              </div>
            </div>

            {/* CSV Preview */}
            {csvParsing && (
              <div className="bg-white rounded-xl border border-navy-200 p-8 flex items-center justify-center gap-3 text-navy-500">
                <Loader2 className="w-5 h-5 animate-spin text-primary" />
                <span className="text-sm">Analyse du fichier...</span>
              </div>
            )}

            {!csvParsing && csvRows.length > 0 && (
              <div className="bg-white rounded-xl border border-navy-200 overflow-hidden">
                <div className="flex items-center justify-between px-5 py-4 border-b border-navy-100">
                  <div className="flex items-center gap-3">
                    <button onClick={toggleSelectAll} className="flex items-center gap-1.5 text-sm text-navy-600 hover:text-primary transition-colors">
                      {csvRows.filter((r) => r.errors.length === 0).every((r) => r.selected)
                        ? <CheckSquare className="w-4 h-4 text-primary" />
                        : <Square className="w-4 h-4" />}
                      Tout sélectionner
                    </button>
                    <span className="text-sm text-navy-500">
                      {csvRows.filter((r) => r.selected && r.errors.length === 0).length} / {csvRows.length} lignes sélectionnées
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs px-2 py-1 bg-green-100 text-green-700 rounded-full font-medium">
                      {csvRows.filter((r) => r.errors.length === 0).length} valides
                    </span>
                    <span className="text-xs px-2 py-1 bg-red-100 text-red-700 rounded-full font-medium">
                      {csvRows.filter((r) => r.errors.length > 0).length} erreurs
                    </span>
                  </div>
                </div>
                <div className="overflow-x-auto max-h-96">
                  <table className="w-full text-xs">
                    <thead className="bg-navy-50 sticky top-0">
                      <tr>
                        <th className="px-3 py-2 text-left font-semibold text-navy-600 w-8">#</th>
                        <th className="px-3 py-2 text-left font-semibold text-navy-600">Nom</th>
                        <th className="px-3 py-2 text-left font-semibold text-navy-600">Email</th>
                        <th className="px-3 py-2 text-left font-semibold text-navy-600">Téléphone</th>
                        <th className="px-3 py-2 text-left font-semibold text-navy-600">Grade</th>
                        <th className="px-3 py-2 text-left font-semibold text-navy-600">Statut</th>
                        <th className="px-3 py-2 text-left font-semibold text-navy-600">Licence</th>
                        <th className="px-3 py-2 text-left font-semibold text-navy-600">Statut ligne</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-50">
                      {csvRows.map((row, idx) => (
                        <tr
                          key={idx}
                          className={`${row.errors.length > 0 ? 'bg-red-50' : row.selected ? 'bg-green-50/40' : 'bg-white'} hover:bg-navy-50/50 transition-colors`}
                        >
                          <td className="px-3 py-2">
                            {row.errors.length === 0 ? (
                              <button onClick={() => toggleRowSelect(idx)}>
                                {row.selected
                                  ? <CheckSquare className="w-4 h-4 text-primary" />
                                  : <Square className="w-4 h-4 text-navy-400" />}
                              </button>
                            ) : (
                              <AlertTriangle className="w-4 h-4 text-red-500" />
                            )}
                          </td>
                          <td className="px-3 py-2 font-medium text-navy-800">{row.full_name || '—'}</td>
                          <td className="px-3 py-2 text-navy-600">{row.email || '—'}</td>
                          <td className="px-3 py-2 text-navy-600">{row.phone || '—'}</td>
                          <td className="px-3 py-2 text-navy-600">{row.belt_grade || '—'}</td>
                          <td className="px-3 py-2 text-navy-600">{row.member_status || '—'}</td>
                          <td className="px-3 py-2 font-mono text-navy-600">{row.license_no || '—'}</td>
                          <td className="px-3 py-2">
                            {row.errors.length > 0 ? (
                              <div className="flex flex-col gap-0.5">
                                {row.errors.map((e, i) => (
                                  <span key={i} className="text-red-600 font-medium">{e}</span>
                                ))}
                              </div>
                            ) : (
                              <span className="text-green-600 font-medium flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" /> Valide
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="flex items-center justify-end gap-3 px-5 py-4 border-t border-navy-100">
                  <button
                    onClick={() => { setCsvRows([]); setCsvFileName(''); }}
                    className="px-4 py-2 rounded-lg border border-navy-200 text-navy-600 text-sm font-medium hover:bg-navy-50 transition-colors"
                  >
                    Réinitialiser
                  </button>
                  <button
                    onClick={handleCSVImport}
                    disabled={csvImporting || csvRows.filter((r) => r.selected && r.errors.length === 0).length === 0}
                    className="flex items-center gap-2 px-5 py-2 rounded-lg bg-primary text-white text-sm font-semibold hover:bg-primary-600 transition-colors disabled:opacity-60 shadow-sm"
                  >
                    {csvImporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                    Importer {csvRows.filter((r) => r.selected && r.errors.length === 0).length} membre(s)
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── PROFILE MODAL ── */}
      {viewingMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden">
            {/* Header */}
            <div className="bg-gradient-to-r from-primary-600 to-primary-500 px-6 py-5 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-white/20 flex items-center justify-center">
                  <span className="text-white font-bold text-xl">
                    {viewingMember.full_name.charAt(0).toUpperCase()}
                  </span>
                </div>
                <div>
                  <h3 className="text-white font-bold text-lg">{viewingMember.full_name}</h3>
                  <p className="text-primary-100 text-sm">
                    {viewingMember.gender === 'F' ? 'Femme' : viewingMember.gender === 'M' ? 'Homme' : ''}
                    {viewingMember.date_of_birth ? ` · Né(e) le ${new Date(viewingMember.date_of_birth).toLocaleDateString('fr-FR')}` : ''}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setViewingMember(null)}
                className="text-white/80 hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {/* Body */}
            <div className="p-6 space-y-4">
              {/* Status + Belt */}
              <div className="flex items-center gap-3 flex-wrap">
                {(() => {
                  const sc = statusConfig[viewingMember.member_status] || statusConfig.actif;
                  const StatusIcon = sc.icon;
                  return (
                    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-semibold ${sc.bg} ${sc.color}`}>
                      <StatusIcon className="w-4 h-4" /> {sc.label}
                    </span>
                  );
                })()}
                {viewingMember.belt_grade && (
                  <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-semibold ${beltBadgeClass[viewingMember.belt_grade] || 'bg-navy-100 text-navy-700'}`}>
                    <Award className="w-4 h-4" />
                    {viewingMember.belt_grade.charAt(0).toUpperCase() + viewingMember.belt_grade.slice(1)}
                  </span>
                )}
                {(() => {
                  const subInfo = subscriptionMap[viewingMember.id];
                  if (!subInfo?.payment_status) return null;
                  const subCfg = subscriptionStatusConfig[subInfo.payment_status];
                  const SubIcon = subCfg.icon;
                  return (
                    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-semibold ${subCfg.bg} ${subCfg.color}`}>
                      <SubIcon className="w-4 h-4" /> {subCfg.label}
                    </span>
                  );
                })()}
              </div>
              {/* Subscription info row */}
              {subscriptionMap[viewingMember.id] && (
                <div className="grid grid-cols-2 gap-3">
                  {subscriptionMap[viewingMember.id]?.payment_status && (
                    <div className="flex items-start gap-2 p-3 bg-navy-50 rounded-lg">
                      <CreditCard className="w-4 h-4 text-navy-400 mt-0.5 flex-shrink-0" />
                      <div>
                        <p className="text-xs text-navy-400 font-medium">Statut abonnement</p>
                        <p className="text-sm text-navy-700 font-semibold">
                          {subscriptionStatusConfig[subscriptionMap[viewingMember.id]!.payment_status!]?.label || '—'}
                        </p>
                      </div>
                    </div>
                  )}
                  {subscriptionMap[viewingMember.id]?.last_paid_at && (
                    <div className="flex items-start gap-2 p-3 bg-navy-50 rounded-lg">
                      <Calendar className="w-4 h-4 text-navy-400 mt-0.5 flex-shrink-0" />
                      <div>
                        <p className="text-xs text-navy-400 font-medium">Dernier paiement</p>
                        <p className="text-sm text-navy-700">
                          {new Date(subscriptionMap[viewingMember.id]!.last_paid_at!).toLocaleDateString('fr-FR')}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )}
              {/* Details grid */}
              <div className="grid grid-cols-2 gap-3">
                {viewingMember.email && (
                  <div className="flex items-start gap-2 p-3 bg-navy-50 rounded-lg">
                    <Mail className="w-4 h-4 text-navy-400 mt-0.5 flex-shrink-0" />
                    <div>
                      <p className="text-xs text-navy-400 font-medium">Email</p>
                      <p className="text-sm text-navy-700 break-all">{viewingMember.email}</p>
                    </div>
                  </div>
                )}
                {viewingMember.phone && (
                  <div className="flex items-start gap-2 p-3 bg-navy-50 rounded-lg">
                    <Phone className="w-4 h-4 text-navy-400 mt-0.5 flex-shrink-0" />
                    <div>
                      <p className="text-xs text-navy-400 font-medium">Téléphone</p>
                      <p className="text-sm text-navy-700">{viewingMember.phone}</p>
                    </div>
                  </div>
                )}
                {viewingMember.license_no && (
                  <div className="flex items-start gap-2 p-3 bg-navy-50 rounded-lg">
                    <Shield className="w-4 h-4 text-navy-400 mt-0.5 flex-shrink-0" />
                    <div>
                      <p className="text-xs text-navy-400 font-medium">N° Licence</p>
                      <p className="text-sm font-mono text-navy-700">{viewingMember.license_no}</p>
                    </div>
                  </div>
                )}
                {viewingMember.joined_at && (
                  <div className="flex items-start gap-2 p-3 bg-navy-50 rounded-lg">
                    <Calendar className="w-4 h-4 text-navy-400 mt-0.5 flex-shrink-0" />
                    <div>
                      <p className="text-xs text-navy-400 font-medium">Adhésion</p>
                      <p className="text-sm text-navy-700">{new Date(viewingMember.joined_at).toLocaleDateString('fr-FR')}</p>
                    </div>
                  </div>
                )}
              </div>
              {viewingMember.notes && (
                <div className="p-3 bg-amber-50 border border-amber-100 rounded-lg">
                  <p className="text-xs text-amber-600 font-semibold mb-1">Notes</p>
                  <p className="text-sm text-navy-700">{viewingMember.notes}</p>
                </div>
              )}
            </div>
            {/* Footer */}
            <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-navy-100">
              <button
                onClick={() => setViewingMember(null)}
                className="px-4 py-2 rounded-lg border border-navy-200 text-navy-600 text-sm font-medium hover:bg-navy-50 transition-colors"
              >
                Fermer
              </button>
              <button
                onClick={() => { openEdit(viewingMember); setViewingMember(null); }}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-white text-sm font-semibold hover:bg-primary-600 transition-colors"
              >
                <Edit2 className="w-4 h-4" /> Modifier
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
