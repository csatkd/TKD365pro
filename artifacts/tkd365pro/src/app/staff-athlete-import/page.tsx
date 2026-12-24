'use client';
import React, { useState, useRef, useCallback, useEffect } from 'react';
import TopBar from '@/components/TopBar';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Upload, FileText, CheckCircle2, XCircle, AlertTriangle, RefreshCw, ChevronDown, ChevronUp, Play, Eye, Users, Tag, ShieldCheck, Download, RotateCcw, Filter, Search, ArrowRight, Info, CheckSquare, Square, Loader2, AlertCircle, Layers } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type ImportStatus = 'idle' | 'parsing' | 'dry_run' | 'importing' | 'done';
type RowStatus = 'ok' | 'conflict' | 'error' | 'duplicate';
type ApprovalAction = 'approve' | 'reject' | 'pending';
type ConflictResolution = 'skip' | 'overwrite' | 'merge';

interface CSVRow {
  rowIndex: number;
  raw: Record<string, string>;
  name: string;
  license_no: string;
  club: string;
  belt: string;
  category: string;
  gender: string;
  birth_date: string;
  email: string;
  phone: string;
  status: RowStatus;
  conflicts: string[];
  existingId?: string;
  resolution: ConflictResolution;
  selected: boolean;
}

interface ImportSummary {
  total: number;
  ok: number;
  conflicts: number;
  errors: number;
  duplicates: number;
}

interface BulkAthlete {
  id: string;
  name: string;
  license_no: string;
  club: string;
  belt: string;
  category: string;
  approval_status: string;
  selected: boolean;
}

type ActiveTab = 'csv_import' | 'bulk_approval' | 'category_reassign';

// ─── CSV Parser ───────────────────────────────────────────────────────────────

const REQUIRED_FIELDS = ['name', 'license_no', 'club', 'belt', 'category', 'gender'];
const VALID_BELTS = ['blanche', 'jaune', 'orange', 'verte', 'bleue', 'rouge', '1dan', '2dan', '3dan', '4dan', '5dan', '6dan'];
const VALID_GENDERS = ['M', 'F', 'male', 'female', 'homme', 'femme'];
const DB_STATUS_BY_APPROVAL = { pending: 'inactif', approved: 'actif', rejected: 'suspendu' } as const;
const APPROVAL_BY_DB_STATUS: Record<string, string> = {
  inactif: 'pending',
  actif: 'approved',
  suspendu: 'rejected',
};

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

function validateRow(raw: Record<string, string>, index: number, existingLicenses: Set<string>): CSVRow {
  const conflicts: string[] = [];
  let status: RowStatus = 'ok';

  const name = raw['name'] || raw['nom'] || '';
  const license_no = raw['license_no'] || raw['licence'] || raw['license'] || '';
  const club = raw['club'] || '';
  const belt = (raw['belt'] || raw['ceinture'] || '').toLowerCase();
  const category = raw['category'] || raw['categorie'] || '';
  const gender = raw['gender'] || raw['genre'] || raw['sexe'] || '';
  const birth_date = raw['birth_date'] || raw['date_naissance'] || '';
  const email = raw['email'] || '';
  const phone = raw['phone'] || raw['telephone'] || '';

  if (!name) conflicts.push('Nom manquant');
  if (!license_no) conflicts.push('Numéro de licence manquant');
  if (!club) conflicts.push('Club manquant');
  if (!belt) conflicts.push('Ceinture manquante');
  else if (!VALID_BELTS.includes(belt)) conflicts.push(`Ceinture invalide: "${belt}"`);
  if (!category) conflicts.push('Catégorie manquante');
  if (!gender) conflicts.push('Genre manquant');
  else if (!VALID_GENDERS.includes(gender.toLowerCase())) conflicts.push(`Genre invalide: "${gender}"`);

  if (conflicts.length > 0) {
    status = 'error';
  } else if (existingLicenses.has(license_no)) {
    status = 'conflict';
    conflicts.push(`Licence "${license_no}" déjà existante`);
  }

  return {
    rowIndex: index,
    raw,
    name,
    license_no,
    club,
    belt,
    category,
    gender,
    birth_date,
    email,
    phone,
    status,
    conflicts,
    resolution: 'skip',
    selected: status === 'ok',
  };
}

// ─── Status Badge ─────────────────────────────────────────────────────────────

const ROW_STATUS_CONFIG: Record<RowStatus, { label: string; bg: string; text: string; icon: React.ElementType }> = {
  ok:        { label: 'Valide',     bg: 'bg-emerald-50 border border-emerald-200', text: 'text-emerald-700', icon: CheckCircle2 },
  conflict:  { label: 'Conflit',    bg: 'bg-amber-50 border border-amber-200',     text: 'text-amber-700',   icon: AlertTriangle },
  error:     { label: 'Erreur',     bg: 'bg-red-50 border border-red-200',         text: 'text-red-700',     icon: XCircle },
  duplicate: { label: 'Doublon',    bg: 'bg-purple-50 border border-purple-200',   text: 'text-purple-700',  icon: Layers },
};

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function StaffAthleteImportPage() {
  const { isAuthorized, isLoading } = useStaffGuard(['federation']);
  const { toasts, showToast, removeToast } = useToast();
  const supabase = createClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Tab
  const [activeTab, setActiveTab] = useState<ActiveTab>('csv_import');

  // ── CSV Import State ──────────────────────────────────────────────────────
  const [importStatus, setImportStatus] = useState<ImportStatus>('idle');
  const [csvRows, setCsvRows] = useState<CSVRow[]>([]);
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [isDryRun, setIsDryRun] = useState(true);
  const [expandedRows, setExpandedRows] = useState<Set<number>>(new Set());
  const [rowFilter, setRowFilter] = useState<RowStatus | 'all'>('all');
  const [importProgress, setImportProgress] = useState(0);
  const [importDone, setImportDone] = useState(false);
  const [importedCount, setImportedCount] = useState(0);

  // ── Bulk Approval State ───────────────────────────────────────────────────
  const [bulkAthletes, setBulkAthletes] = useState<BulkAthlete[]>([]);
  const [bulkLoading, setBulkLoading] = useState(false);
  const [bulkFilter, setBulkFilter] = useState<string>('pending');
  const [bulkSearch, setBulkSearch] = useState('');
  const [bulkAction, setBulkAction] = useState<ApprovalAction>('approve');
  const [bulkApplying, setBulkApplying] = useState(false);

  // ── Category Reassign State ───────────────────────────────────────────────
  const [reassignAthletes, setReassignAthletes] = useState<BulkAthlete[]>([]);
  const [reassignLoading, setReassignLoading] = useState(false);
  const [reassignSearch, setReassignSearch] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [reassignFilter, setReassignFilter] = useState('');
  const [reassignApplying, setReassignApplying] = useState(false);
  const [reassignDryRun, setReassignDryRun] = useState(true);
  const [reassignPreview, setReassignPreview] = useState(false);

  // ─── CSV Import Handlers ──────────────────────────────────────────────────

  const handleFileChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.endsWith('.csv')) {
      showToast('Veuillez sélectionner un fichier CSV valide.', 'error');
      return;
    }
    setImportStatus('parsing');
    setImportDone(false);
    setImportedCount(0);
    setSummary(null);

    const text = await file.text();
    const { headers, rows } = parseCSV(text);

    if (rows.length === 0) {
      showToast('Le fichier CSV est vide ou mal formaté.', 'error');
      setImportStatus('idle');
      return;
    }

    setCsvHeaders(headers);

    // Fetch existing licenses from Supabase
    const { data: existing } = await supabase
      .from('athletes')
      .select('id, license_no')
      .in('license_no', rows.map(r => r['license_no'] || r['licence'] || '').filter(Boolean));

    const existingLicenses = new Set<string>((existing || []).map((a: { id: string; license_no: string }) => a.license_no));
    const existingMap = new Map<string, string>((existing || []).map((a: { id: string; license_no: string }) => [a.license_no, a.id]));

    const parsed: CSVRow[] = rows.map((raw, i) => {
      const row = validateRow(raw, i + 2, existingLicenses);
      if (row.status === 'conflict' && existingMap.has(row.license_no)) {
        row.existingId = existingMap.get(row.license_no);
      }
      return row;
    });

    setCsvRows(parsed);
    const s: ImportSummary = {
      total: parsed.length,
      ok: parsed.filter(r => r.status === 'ok').length,
      conflicts: parsed.filter(r => r.status === 'conflict').length,
      errors: parsed.filter(r => r.status === 'error').length,
      duplicates: parsed.filter(r => r.status === 'duplicate').length,
    };
    setSummary(s);
    setImportStatus('dry_run');
    showToast(`${parsed.length} lignes analysées — ${s.ok} valides, ${s.conflicts} conflits, ${s.errors} erreurs.`, 'info');
  }, [supabase, showToast]);

  const toggleRowExpand = (idx: number) => {
    setExpandedRows(prev => {
      const next = new Set(prev);
      next.has(idx) ? next.delete(idx) : next.add(idx);
      return next;
    });
  };

  const toggleRowSelect = (idx: number) => {
    setCsvRows(prev => prev.map(r => r.rowIndex === idx ? { ...r, selected: !r.selected } : r));
  };

  const toggleSelectAll = () => {
    const filtered = getFilteredRows();
    const allSelected = filtered.every(r => r.selected);
    const filteredIndexes = new Set(filtered.map(r => r.rowIndex));
    setCsvRows(prev => prev.map(r => filteredIndexes.has(r.rowIndex) ? { ...r, selected: !allSelected } : r));
  };

  const setResolution = (idx: number, res: ConflictResolution) => {
    setCsvRows(prev => prev.map(r => r.rowIndex === idx ? { ...r, resolution: res } : r));
  };

  const getFilteredRows = () => {
    if (rowFilter === 'all') return csvRows;
    return csvRows.filter(r => r.status === rowFilter);
  };

  const handleImport = async () => {
    const toImport = csvRows.filter(r => r.selected && (r.status === 'ok' || (r.status === 'conflict' && r.resolution !== 'skip')));
    if (toImport.length === 0) {
      showToast('Aucune ligne sélectionnée pour l\'import.', 'warning');
      return;
    }

    if (isDryRun) {
      showToast(`Dry-run: ${toImport.length} athlètes seraient importés. Désactivez le mode dry-run pour importer réellement.`, 'info');
      return;
    }

    setImportStatus('importing');
    setImportProgress(0);
    let imported = 0;

    for (let i = 0; i < toImport.length; i++) {
      const row = toImport[i];
      const payload = {
        name: row.name,
        license_no: row.license_no,
        club: row.club,
        belt: row.belt,
        category: row.category,
        gender: row.gender,
        date_of_birth: row.birth_date || null,
        email: row.email || null,
        phone: row.phone || null,
        status: 'inactif',
      };

      if (row.status === 'conflict' && row.existingId) {
        if (row.resolution === 'overwrite') {
          await supabase.from('athletes').update(payload).eq('id', row.existingId);
          imported++;
        } else if (row.resolution === 'merge') {
          await supabase.from('athletes').update({ category: row.category, belt: row.belt }).eq('id', row.existingId);
          imported++;
        }
      } else if (row.status === 'ok') {
        await supabase.from('athletes').insert(payload);
        imported++;
      }

      setImportProgress(Math.round(((i + 1) / toImport.length) * 100));
    }

    setImportedCount(imported);
    setImportStatus('done');
    setImportDone(true);
    showToast(`Import terminé — ${imported} athlètes traités.`, 'success');
  };

  const resetImport = () => {
    setCsvRows([]);
    setCsvHeaders([]);
    setSummary(null);
    setImportStatus('idle');
    setImportDone(false);
    setImportProgress(0);
    setExpandedRows(new Set());
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // ─── Bulk Approval Handlers ───────────────────────────────────────────────

  const loadBulkAthletes = useCallback(async () => {
    setBulkLoading(true);
    const query = supabase.from('athletes').select('id, name, license_no, club, belt, category, status').order('name');
    if (bulkFilter !== 'all') {
      const dbStatus = DB_STATUS_BY_APPROVAL[bulkFilter as keyof typeof DB_STATUS_BY_APPROVAL] ?? bulkFilter;
      query.eq('status', dbStatus);
    }
    const { data, error } = await query.limit(200);
    if (error) {
      showToast('Erreur lors du chargement des athlètes.', 'error');
    } else {
      setBulkAthletes((data || []).map((a) => ({
        ...a,
        approval_status: APPROVAL_BY_DB_STATUS[a.status] ?? a.status,
        selected: false,
      })));
    }
    setBulkLoading(false);
  }, [supabase, bulkFilter, showToast]);

  React.useEffect(() => {
    if (activeTab === 'bulk_approval') loadBulkAthletes();
  }, [activeTab, bulkFilter, loadBulkAthletes]);

  const filteredBulkAthletes = bulkAthletes.filter(a =>
    !bulkSearch || a.name.toLowerCase().includes(bulkSearch.toLowerCase()) || a.license_no.toLowerCase().includes(bulkSearch.toLowerCase())
  );

  const toggleBulkSelect = (id: string) => {
    setBulkAthletes(prev => prev.map(a => a.id === id ? { ...a, selected: !a.selected } : a));
  };

  const toggleBulkSelectAll = () => {
    const allSelected = filteredBulkAthletes.every(a => a.selected);
    const ids = new Set(filteredBulkAthletes.map(a => a.id));
    setBulkAthletes(prev => prev.map(a => ids.has(a.id) ? { ...a, selected: !allSelected } : a));
  };

  const applyBulkApproval = async () => {
    const selected = bulkAthletes.filter(a => a.selected);
    if (selected.length === 0) { showToast('Aucun athlète sélectionné.', 'warning'); return; }
    setBulkApplying(true);
    const ids = selected.map(a => a.id);
    const mappedStatus = bulkAction === 'approve' ? 'actif' : bulkAction === 'reject' ? 'suspendu' : 'inactif';
    const { error } = await supabase.from('athletes').update({ status: mappedStatus }).in('id', ids);
    if (error) {
      showToast('Erreur lors de la mise à jour.', 'error');
    } else {
      showToast(`${selected.length} athlète(s) mis à jour → "${bulkAction}".`, 'success');
      loadBulkAthletes();
    }
    setBulkApplying(false);
  };

  // ─── Category Reassign Handlers ───────────────────────────────────────────

  const loadReassignAthletes = useCallback(async () => {
    setReassignLoading(true);
    const query = supabase.from('athletes').select('id, name, license_no, club, belt, category, status').order('name').limit(300);
    if (reassignFilter) query.eq('category', reassignFilter);
    const { data, error } = await query;
    if (error) {
      showToast('Erreur lors du chargement.', 'error');
    } else {
      setReassignAthletes((data || []).map((a) => ({
        ...a,
        approval_status: APPROVAL_BY_DB_STATUS[a.status] ?? a.status,
        selected: false,
      })));
    }
    setReassignLoading(false);
  }, [supabase, reassignFilter, showToast]);

  React.useEffect(() => {
    if (activeTab === 'category_reassign') loadReassignAthletes();
  }, [activeTab, reassignFilter, loadReassignAthletes]);

  const filteredReassignAthletes = reassignAthletes.filter(a =>
    !reassignSearch || a.name.toLowerCase().includes(reassignSearch.toLowerCase()) || a.category.toLowerCase().includes(reassignSearch.toLowerCase())
  );

  const toggleReassignSelect = (id: string) => {
    setReassignAthletes(prev => prev.map(a => a.id === id ? { ...a, selected: !a.selected } : a));
  };

  const toggleReassignSelectAll = () => {
    const allSelected = filteredReassignAthletes.every(a => a.selected);
    const ids = new Set(filteredReassignAthletes.map(a => a.id));
    setReassignAthletes(prev => prev.map(a => ids.has(a.id) ? { ...a, selected: !allSelected } : a));
  };

  const applyReassign = async () => {
    const selected = reassignAthletes.filter(a => a.selected);
    if (selected.length === 0) { showToast('Aucun athlète sélectionné.', 'warning'); return; }
    if (!newCategory.trim()) { showToast('Veuillez saisir une nouvelle catégorie.', 'warning'); return; }

    if (reassignDryRun) {
      setReassignPreview(true);
      showToast(`Dry-run: ${selected.length} athlète(s) seraient réassignés à "${newCategory}". Désactivez le dry-run pour appliquer.`, 'info');
      return;
    }

    setReassignApplying(true);
    const ids = selected.map(a => a.id);
    const { error } = await supabase.from('athletes').update({ category: newCategory.trim() }).in('id', ids);
    if (error) {
      showToast('Erreur lors de la réassignation.', 'error');
    } else {
      showToast(`${selected.length} athlète(s) réassignés à "${newCategory}".`, 'success');
      setReassignPreview(false);
      setNewCategory('');
      loadReassignAthletes();
    }
    setReassignApplying(false);
  };

  // ─── Download Template ────────────────────────────────────────────────────

  const downloadTemplate = () => {
    const header = 'name,license_no,club,belt,category,gender,birth_date,email,phone';
    const example = 'Jean Dupont,LIC-001,Club Paris,bleue,Cadet -45kg,M,2008-03-15,jean@example.com,+33600000000';
    const blob = new Blob([header + '\n' + example], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'template_import_athletes.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  // ─── Guard ────────────────────────────────────────────────────────────────

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-cyan-400 animate-spin" />
      </div>
    );
  }

  if (!isAuthorized) return null;

  // ─── Render ───────────────────────────────────────────────────────────────

  const filteredRows = getFilteredRows();
  const selectedCount = csvRows.filter(r => r.selected).length;
  const bulkSelectedCount = bulkAthletes.filter(a => a.selected).length;
  const reassignSelectedCount = reassignAthletes.filter(a => a.selected).length;

  const APPROVAL_STATUS_CONFIG: Record<string, { label: string; bg: string; text: string }> = {
    approved: { label: 'Approuvé',  bg: 'bg-emerald-50 border border-emerald-200', text: 'text-emerald-700' },
    pending:  { label: 'En attente', bg: 'bg-amber-50 border border-amber-200',    text: 'text-amber-700' },
    rejected: { label: 'Rejeté',    bg: 'bg-red-50 border border-red-200',         text: 'text-red-700' },
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">

        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center">
              <Upload className="w-5 h-5 text-cyan-400" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-white tracking-tight">Import & Gestion Athlètes — Staff</h1>
              <p className="text-slate-400 text-sm mt-0.5">Import CSV par lot, approbations groupées, réassignation de catégories</p>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="tabs-scroll bg-slate-900 border border-slate-800 rounded-xl p-1 mb-8">
          {([
            { key: 'csv_import',        label: 'Import CSV',          icon: FileText },
            { key: 'bulk_approval',     label: 'Approbations Groupées', icon: ShieldCheck },
            { key: 'category_reassign', label: 'Réassignation Catégories', icon: Tag },
          ] as { key: ActiveTab; label: string; icon: React.ElementType }[]).map(tab => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all whitespace-nowrap ${
                  activeTab === tab.key
                    ? 'bg-cyan-500 text-slate-950 shadow'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* ── TAB: CSV Import ─────────────────────────────────────────────── */}
        {activeTab === 'csv_import' && (
          <div className="space-y-6">

            {/* Controls Row */}
            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={downloadTemplate}
                className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-sm text-slate-300 transition-colors"
              >
                <Download className="w-4 h-4" />
                Télécharger le modèle CSV
              </button>

              <label className="flex items-center gap-2 px-4 py-2 bg-cyan-500 hover:bg-cyan-400 rounded-lg text-sm font-medium text-slate-950 cursor-pointer transition-colors">
                <Upload className="w-4 h-4" />
                Choisir un fichier CSV
                <input ref={fileInputRef} type="file" accept=".csv" className="hidden" onChange={handleFileChange} />
              </label>

              {csvRows.length > 0 && (
                <button onClick={resetImport} className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-sm text-slate-400 transition-colors">
                  <RotateCcw className="w-4 h-4" />
                  Réinitialiser
                </button>
              )}

              <div className="ml-auto flex items-center gap-2">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <div
                    onClick={() => setIsDryRun(v => !v)}
                    className={`w-10 h-5 rounded-full transition-colors relative ${isDryRun ? 'bg-amber-500' : 'bg-slate-600'}`}
                  >
                    <div className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${isDryRun ? 'translate-x-5' : 'translate-x-0.5'}`} />
                  </div>
                  <span className="text-sm text-slate-300">
                    {isDryRun ? <span className="text-amber-400 font-medium">Mode Dry-Run actif</span> : 'Import réel'}
                  </span>
                </label>
              </div>
            </div>

            {/* Dry-run info banner */}
            {isDryRun && (
              <div className="flex items-start gap-3 bg-amber-500/10 border border-amber-500/20 rounded-xl p-4">
                <Eye className="w-5 h-5 text-amber-400 mt-0.5 flex-shrink-0" />
                <div>
                  <p className="text-amber-300 font-medium text-sm">Mode Dry-Run activé</p>
                  <p className="text-amber-400/80 text-xs mt-0.5">L&apos;import sera simulé sans écriture en base. Désactivez le dry-run pour importer réellement les données.</p>
                </div>
              </div>
            )}

            {/* Upload zone (idle) */}
            {importStatus === 'idle' && (
              <label className="block border-2 border-dashed border-slate-700 hover:border-cyan-500/50 rounded-2xl p-12 text-center cursor-pointer transition-colors group">
                <input type="file" accept=".csv" className="hidden" onChange={handleFileChange} />
                <div className="w-16 h-16 rounded-2xl bg-slate-800 border border-slate-700 flex items-center justify-center mx-auto mb-4 group-hover:border-cyan-500/30 transition-colors">
                  <FileText className="w-8 h-8 text-slate-500 group-hover:text-cyan-400 transition-colors" />
                </div>
                <p className="text-slate-300 font-medium mb-1">Glissez un fichier CSV ou cliquez pour sélectionner</p>
                <p className="text-slate-500 text-sm">Colonnes requises: name, license_no, club, belt, category, gender</p>
              </label>
            )}

            {/* Parsing */}
            {importStatus === 'parsing' && (
              <div className="flex items-center justify-center gap-3 py-16">
                <Loader2 className="w-6 h-6 text-cyan-400 animate-spin" />
                <span className="text-slate-300">Analyse du fichier en cours…</span>
              </div>
            )}

            {/* Summary KPIs */}
            {summary && (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                {[
                  { label: 'Total', value: summary.total, color: 'text-slate-200', bg: 'bg-slate-800 border-slate-700' },
                  { label: 'Valides', value: summary.ok, color: 'text-emerald-400', bg: 'bg-emerald-500/10 border-emerald-500/20' },
                  { label: 'Conflits', value: summary.conflicts, color: 'text-amber-400', bg: 'bg-amber-500/10 border-amber-500/20' },
                  { label: 'Erreurs', value: summary.errors, color: 'text-red-400', bg: 'bg-red-500/10 border-red-500/20' },
                  { label: 'Doublons', value: summary.duplicates, color: 'text-purple-400', bg: 'bg-purple-500/10 border-purple-500/20' },
                ].map(k => (
                  <div key={k.label} className={`rounded-xl border p-4 ${k.bg}`}>
                    <p className="text-xs text-slate-400 mb-1">{k.label}</p>
                    <p className={`text-2xl font-bold ${k.color}`}>{k.value}</p>
                  </div>
                ))}
              </div>
            )}

            {/* Import Progress */}
            {importStatus === 'importing' && (
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-slate-300 text-sm font-medium">Import en cours…</span>
                  <span className="text-cyan-400 text-sm font-bold">{importProgress}%</span>
                </div>
                <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                  <div className="h-full bg-cyan-500 rounded-full transition-all duration-300" style={{ width: `${importProgress}%` }} />
                </div>
              </div>
            )}

            {/* Import Done */}
            {importDone && (
              <div className="flex items-center gap-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-4">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 flex-shrink-0" />
                <p className="text-emerald-300 font-medium text-sm">{importedCount} athlète(s) importés avec succès.</p>
              </div>
            )}

            {/* Row Table */}
            {csvRows.length > 0 && importStatus !== 'importing' && (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
                {/* Table toolbar */}
                <div className="flex flex-wrap items-center gap-3 p-4 border-b border-slate-800">
                  <div className="flex gap-1">
                    {(['all', 'ok', 'conflict', 'error'] as const).map(f => (
                      <button
                        key={f}
                        onClick={() => setRowFilter(f)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                          rowFilter === f ? 'bg-cyan-500 text-slate-950' : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {f === 'all' ? 'Tous' : ROW_STATUS_CONFIG[f].label}
                        {f !== 'all' && <span className="ml-1 opacity-70">({csvRows.filter(r => r.status === f).length})</span>}
                      </button>
                    ))}
                  </div>
                  <span className="text-slate-500 text-xs ml-auto">{selectedCount} sélectionné(s)</span>
                  <button
                    onClick={handleImport}
                    disabled={selectedCount === 0}
                    className="flex items-center gap-2 px-4 py-2 bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg text-sm font-medium text-slate-950 transition-colors"
                  >
                    {isDryRun ? <Eye className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    {isDryRun ? 'Simuler l\'import' : `Importer (${selectedCount})`}
                  </button>
                </div>

                {/* Table header */}
                <div className="overflow-x-auto">
                  <div className="grid grid-cols-[32px_1fr_1fr_1fr_1fr_1fr_120px_32px] gap-2 px-4 py-2 bg-slate-800/50 text-xs text-slate-500 font-medium border-b border-slate-800 min-w-[640px]">
                    <button onClick={toggleSelectAll} className="flex items-center justify-center">
                      {filteredRows.every(r => r.selected) ? <CheckSquare className="w-4 h-4 text-cyan-400" /> : <Square className="w-4 h-4" />}
                    </button>
                    <span>Nom</span>
                    <span>Licence</span>
                    <span>Club</span>
                    <span>Ceinture</span>
                    <span>Catégorie</span>
                    <span>Statut</span>
                    <span />
                  </div>
                </div>

                {/* Rows */}
                <div className="divide-y divide-slate-800/50 max-h-[480px] overflow-y-auto overflow-x-auto">
                  {filteredRows.map(row => {
                    const sc = ROW_STATUS_CONFIG[row.status];
                    const StatusIcon = sc.icon;
                    const isExpanded = expandedRows.has(row.rowIndex);
                    return (
                      <div key={row.rowIndex}>
                        <div className={`grid grid-cols-[32px_1fr_1fr_1fr_1fr_1fr_120px_32px] gap-2 px-4 py-3 items-center text-sm hover:bg-slate-800/30 transition-colors min-w-[640px] ${!row.selected ? 'opacity-60' : ''}`}>
                          <button onClick={() => toggleRowSelect(row.rowIndex)} className="flex items-center justify-center">
                            {row.selected ? <CheckSquare className="w-4 h-4 text-cyan-400" /> : <Square className="w-4 h-4 text-slate-600" />}
                          </button>
                          <span className="text-slate-200 truncate font-medium">{row.name || <span className="text-slate-600 italic">—</span>}</span>
                          <span className="text-slate-400 font-mono text-xs truncate">{row.license_no || '—'}</span>
                          <span className="text-slate-400 truncate">{row.club || '—'}</span>
                          <span className="text-slate-400 truncate capitalize">{row.belt || '—'}</span>
                          <span className="text-slate-400 truncate">{row.category || '—'}</span>
                          <div className={`flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-medium w-fit ${sc.bg} ${sc.text}`}>
                            <StatusIcon className="w-3 h-3" />
                            {sc.label}
                          </div>
                          <button onClick={() => toggleRowExpand(row.rowIndex)} className="flex items-center justify-center text-slate-500 hover:text-slate-300">
                            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                          </button>
                        </div>

                        {/* Expanded conflict/error detail */}
                        {isExpanded && (
                          <div className="px-4 pb-4 bg-slate-800/20 border-t border-slate-800/50">
                            {row.conflicts.length > 0 && (
                              <div className="mt-3 mb-3">
                                <p className="text-xs text-slate-500 font-medium mb-2 flex items-center gap-1.5">
                                  <AlertCircle className="w-3.5 h-3.5" /> Problèmes détectés
                                </p>
                                <ul className="space-y-1">
                                  {row.conflicts.map((c, i) => (
                                    <li key={i} className="text-xs text-amber-400 flex items-center gap-1.5">
                                      <span className="w-1 h-1 rounded-full bg-amber-400 flex-shrink-0" />
                                      {c}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}
                            {row.status === 'conflict' && (
                              <div className="mt-3">
                                <p className="text-xs text-slate-500 font-medium mb-2">Résolution du conflit</p>
                                <div className="flex gap-2">
                                  {(['skip', 'overwrite', 'merge'] as ConflictResolution[]).map(res => (
                                    <button
                                      key={res}
                                      onClick={() => setResolution(row.rowIndex, res)}
                                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                                        row.resolution === res
                                          ? 'bg-cyan-500 text-slate-950' :'bg-slate-700 text-slate-400 hover:text-slate-200'
                                      }`}
                                    >
                                      {res === 'skip' ? 'Ignorer' : res === 'overwrite' ? 'Écraser' : 'Fusionner (catégorie/ceinture)'}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}
                            {/* Raw data preview */}
                            <div className="mt-3">
                              <p className="text-xs text-slate-500 font-medium mb-2">Données brutes (ligne {row.rowIndex})</p>
                              <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1">
                                {Object.entries(row.raw).map(([k, v]) => (
                                  <div key={k} className="flex gap-1 text-xs">
                                    <span className="text-slate-500 font-mono">{k}:</span>
                                    <span className="text-slate-300 truncate">{v || '—'}</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── TAB: Bulk Approval ───────────────────────────────────────────── */}
        {activeTab === 'bulk_approval' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center gap-3">
              {/* Filter by approval status */}
              <div className="flex gap-1 bg-slate-900 border border-slate-800 rounded-lg p-1">
                {[
                  { value: 'pending', label: 'En attente' },
                  { value: 'approved', label: 'Approuvés' },
                  { value: 'rejected', label: 'Rejetés' },
                  { value: 'all', label: 'Tous' },
                ].map(opt => (
                  <button
                    key={opt.value}
                    onClick={() => setBulkFilter(opt.value)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                      bulkFilter === opt.value ? 'bg-cyan-500 text-slate-950' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {/* Search */}
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                <input
                  type="text"
                  placeholder="Rechercher…"
                  value={bulkSearch}
                  onChange={e => setBulkSearch(e.target.value)}
                  className="pl-9 pr-4 py-2 bg-slate-900 border border-slate-700 rounded-lg text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500 w-56"
                />
              </div>

              <button onClick={loadBulkAthletes} className="flex items-center gap-2 px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-sm text-slate-400 transition-colors">
                <RefreshCw className="w-4 h-4" />
              </button>

              <div className="ml-auto flex items-center gap-3">
                <span className="text-slate-500 text-xs">{bulkSelectedCount} sélectionné(s)</span>
                {/* Action selector */}
                <div className="flex gap-1 bg-slate-900 border border-slate-800 rounded-lg p-1">
                  {([
                    { value: 'approve', label: 'Approuver', color: 'bg-emerald-500 text-white' },
                    { value: 'reject',  label: 'Rejeter',   color: 'bg-red-500 text-white' },
                    { value: 'pending', label: 'En attente', color: 'bg-amber-500 text-slate-950' },
                  ] as { value: ApprovalAction; label: string; color: string }[]).map(opt => (
                    <button
                      key={opt.value}
                      onClick={() => setBulkAction(opt.value)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                        bulkAction === opt.value ? opt.color : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <button
                  onClick={applyBulkApproval}
                  disabled={bulkSelectedCount === 0 || bulkApplying}
                  className="flex items-center gap-2 px-4 py-2 bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg text-sm font-medium text-slate-950 transition-colors"
                >
                  {bulkApplying ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                  Appliquer
                </button>
              </div>
            </div>

            {/* Athletes table */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
              <div className="grid grid-cols-[32px_1fr_1fr_1fr_1fr_120px] gap-3 px-4 py-3 bg-slate-800/50 text-xs text-slate-500 font-medium border-b border-slate-800 min-w-[540px]">
                <button onClick={toggleBulkSelectAll} className="flex items-center justify-center">
                  {filteredBulkAthletes.length > 0 && filteredBulkAthletes.every(a => a.selected)
                    ? <CheckSquare className="w-4 h-4 text-cyan-400" />
                    : <Square className="w-4 h-4" />}
                </button>
                <span>Nom</span>
                <span>Licence</span>
                <span>Club</span>
                <span>Catégorie</span>
                <span>Statut</span>
              </div>

              {bulkLoading ? (
                <div className="flex items-center justify-center gap-3 py-16">
                  <Loader2 className="w-5 h-5 text-cyan-400 animate-spin" />
                  <span className="text-slate-400 text-sm">Chargement…</span>
                </div>
              ) : filteredBulkAthletes.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-slate-500">
                  <Users className="w-10 h-10 mb-3 opacity-30" />
                  <p className="text-sm">Aucun athlète trouvé</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-800/50 max-h-[500px] overflow-y-auto">
                  {filteredBulkAthletes.map(a => {
                    const sc = APPROVAL_STATUS_CONFIG[a.approval_status] || APPROVAL_STATUS_CONFIG['pending'];
                    return (
                      <div
                        key={a.id}
                        onClick={() => toggleBulkSelect(a.id)}
                        className={`grid grid-cols-[32px_1fr_1fr_1fr_1fr_120px] gap-3 px-4 py-3 items-center text-sm cursor-pointer hover:bg-slate-800/30 transition-colors min-w-[540px] ${!a.selected ? 'opacity-70' : ''}`}
                      >
                        <div className="flex items-center justify-center">
                          {a.selected ? <CheckSquare className="w-4 h-4 text-cyan-400" /> : <Square className="w-4 h-4 text-slate-600" />}
                        </div>
                        <span className="text-slate-200 font-medium truncate">{a.name}</span>
                        <span className="text-slate-400 font-mono text-xs">{a.license_no}</span>
                        <span className="text-slate-400 truncate">{a.club}</span>
                        <span className="text-slate-400 truncate">{a.category}</span>
                        <span className={`px-2 py-1 rounded-lg text-xs font-medium w-fit ${sc.bg} ${sc.text}`}>{sc.label}</span>
                      </div>
                    );
                  })}
                </div>
              )}
              </div>
            </div>
          </div>
        )}

        {/* ── TAB: Category Reassign ───────────────────────────────────────── */}
        {activeTab === 'category_reassign' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center gap-3">
              {/* Search */}
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                <input
                  type="text"
                  placeholder="Rechercher athlète ou catégorie…"
                  value={reassignSearch}
                  onChange={e => setReassignSearch(e.target.value)}
                  className="pl-9 pr-4 py-2 bg-slate-900 border border-slate-700 rounded-lg text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500 w-64"
                />
              </div>

              {/* Filter by current category */}
              <div className="relative">
                <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                <input
                  type="text"
                  placeholder="Filtrer par catégorie actuelle…"
                  value={reassignFilter}
                  onChange={e => setReassignFilter(e.target.value)}
                  className="pl-9 pr-4 py-2 bg-slate-900 border border-slate-700 rounded-lg text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500 w-56"
                />
              </div>

              <button onClick={loadReassignAthletes} className="flex items-center gap-2 px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-sm text-slate-400 transition-colors">
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>

            {/* New category + dry-run + apply */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
              <p className="text-sm font-medium text-slate-300 mb-4 flex items-center gap-2">
                <Tag className="w-4 h-4 text-cyan-400" />
                Réassigner la catégorie des athlètes sélectionnés
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="text"
                  placeholder="Nouvelle catégorie (ex: Senior -68kg)"
                  value={newCategory}
                  onChange={e => setNewCategory(e.target.value)}
                  className="flex-1 min-w-[240px] px-4 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                />

                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <div
                    onClick={() => { setReassignDryRun(v => !v); setReassignPreview(false); }}
                    className={`w-10 h-5 rounded-full transition-colors relative ${reassignDryRun ? 'bg-amber-500' : 'bg-slate-600'}`}
                  >
                    <div className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${reassignDryRun ? 'translate-x-5' : 'translate-x-0.5'}`} />
                  </div>
                  <span className="text-sm text-slate-300">
                    {reassignDryRun ? <span className="text-amber-400 font-medium">Dry-Run</span> : 'Appliquer réellement'}
                  </span>
                </label>

                <button
                  onClick={applyReassign}
                  disabled={reassignSelectedCount === 0 || !newCategory.trim() || reassignApplying}
                  className="flex items-center gap-2 px-4 py-2 bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg text-sm font-medium text-slate-950 transition-colors"
                >
                  {reassignApplying ? <Loader2 className="w-4 h-4 animate-spin" /> : reassignDryRun ? <Eye className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
                  {reassignDryRun ? `Prévisualiser (${reassignSelectedCount})` : `Réassigner (${reassignSelectedCount})`}
                </button>
              </div>

              {/* Dry-run preview */}
              {reassignPreview && reassignDryRun && reassignSelectedCount > 0 && (
                <div className="mt-4 bg-amber-500/10 border border-amber-500/20 rounded-xl p-4">
                  <p className="text-amber-300 font-medium text-sm mb-2 flex items-center gap-2">
                    <Eye className="w-4 h-4" /> Aperçu Dry-Run — {reassignSelectedCount} athlète(s)
                  </p>
                  <div className="space-y-1 max-h-40 overflow-y-auto">
                    {reassignAthletes.filter(a => a.selected).map(a => (
                      <div key={a.id} className="flex items-center gap-2 text-xs text-slate-300">
                        <span className="font-medium">{a.name}</span>
                        <span className="text-slate-500">{a.category}</span>
                        <ArrowRight className="w-3 h-3 text-cyan-400" />
                        <span className="text-cyan-300 font-medium">{newCategory}</span>
                      </div>
                    ))}
                  </div>
                  <p className="text-amber-400/70 text-xs mt-3 flex items-center gap-1.5">
                    <Info className="w-3.5 h-3.5" />
                    Désactivez le dry-run et cliquez à nouveau pour appliquer les changements.
                  </p>
                </div>
              )}
            </div>

            {/* Athletes table */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
              <div className="grid grid-cols-[32px_1fr_1fr_1fr_1fr_1fr] gap-3 px-4 py-3 bg-slate-800/50 text-xs text-slate-500 font-medium border-b border-slate-800 min-w-[560px]">
                <button onClick={toggleReassignSelectAll} className="flex items-center justify-center">
                  {filteredReassignAthletes.length > 0 && filteredReassignAthletes.every(a => a.selected)
                    ? <CheckSquare className="w-4 h-4 text-cyan-400" />
                    : <Square className="w-4 h-4" />}
                </button>
                <span>Nom</span>
                <span>Licence</span>
                <span>Club</span>
                <span>Catégorie actuelle</span>
                <span>Statut approbation</span>
              </div>

              {reassignLoading ? (
                <div className="flex items-center justify-center gap-3 py-16">
                  <Loader2 className="w-5 h-5 text-cyan-400 animate-spin" />
                  <span className="text-slate-400 text-sm">Chargement…</span>
                </div>
              ) : filteredReassignAthletes.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-slate-500">
                  <Users className="w-10 h-10 mb-3 opacity-30" />
                  <p className="text-sm">Aucun athlète trouvé</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-800/50 max-h-[500px] overflow-y-auto">
                  {filteredReassignAthletes.map(a => {
                    const sc = APPROVAL_STATUS_CONFIG[a.approval_status] || APPROVAL_STATUS_CONFIG['pending'];
                    return (
                      <div
                        key={a.id}
                        onClick={() => toggleReassignSelect(a.id)}
                        className={`grid grid-cols-[32px_1fr_1fr_1fr_1fr_1fr] gap-3 px-4 py-3 items-center text-sm cursor-pointer hover:bg-slate-800/30 transition-colors min-w-[560px] ${!a.selected ? 'opacity-70' : ''}`}
                      >
                        <div className="flex items-center justify-center">
                          {a.selected ? <CheckSquare className="w-4 h-4 text-cyan-400" /> : <Square className="w-4 h-4 text-slate-600" />}
                        </div>
                        <span className="text-slate-200 font-medium truncate">{a.name}</span>
                        <span className="text-slate-400 font-mono text-xs">{a.license_no}</span>
                        <span className="text-slate-400 truncate">{a.club}</span>
                        <span className="text-cyan-300/80 truncate font-medium">{a.category}</span>
                        <span className={`px-2 py-1 rounded-lg text-xs font-medium w-fit ${sc.bg} ${sc.text}`}>{sc.label}</span>
                      </div>
                    );
                  })}
                </div>
              )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
