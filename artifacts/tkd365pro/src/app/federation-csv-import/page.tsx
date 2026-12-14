'use client';
import React, { useState, useRef, useCallback, useEffect } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useClubGuard } from '@/hooks/useClubGuard';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { Upload, FileText, CheckCircle2, XCircle, AlertTriangle, RefreshCw, Play, Eye, Users, Download, RotateCcw, Search, Info, Loader2, AlertCircle, ChevronDown, ChevronUp, Check, SkipForward, Merge, CloudUpload, ClipboardList,  } from 'lucide-react';


// ─── Types ────────────────────────────────────────────────────────────────────

type RowStatus = 'ok' | 'conflict' | 'error' | 'duplicate';
type ConflictResolution = 'skip' | 'overwrite' | 'merge';
type ImportPhase = 'idle' | 'parsing' | 'validating' | 'ready' | 'importing' | 'done';
type ActiveTab = 'upload' | 'preview' | 'history';

interface CSVRow {
  rowIndex: number;
  raw: Record<string, string>;
  full_name: string;
  license_no: string;
  club_name: string;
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

interface ImportHistory {
  id: string;
  file_name: string;
  total_rows: number;
  ok_rows: number;
  conflict_rows: number;
  error_rows: number;
  imported_rows: number;
  import_status: string;
  created_at: string;
  completed_at: string | null;
  uploader_name?: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const REQUIRED_FIELDS = ['full_name', 'license_no', 'club', 'belt', 'category', 'gender'];
const VALID_BELTS = ['blanche', 'jaune', 'orange', 'verte', 'bleue', 'rouge', '1dan', '2dan', '3dan', '4dan', '5dan', '6dan'];
const VALID_GENDERS = ['M', 'F', 'male', 'female', 'homme', 'femme', 'm', 'f'];

const SAMPLE_CSV = `full_name,license_no,club,belt,category,gender,birth_date,email,phone
Ahmed Benali,TKD-2024-001,Club Atlas Casablanca,bleue,Cadet -45kg,M,2009-03-15,ahmed.benali@email.com,+212600000001
Fatima Zahra Idrissi,TKD-2024-002,Club Atlas Casablanca,verte,Junior -49kg,F,2007-07-22,fatima.idrissi@email.com,+212600000002
Youssef Tazi,TKD-2024-003,Club Marrakech TKD,rouge,Senior -58kg,M,2002-11-08,youssef.tazi@email.com,+212600000003`;

// ─── CSV Parser ───────────────────────────────────────────────────────────────

function parseCSV(text: string): { headers: string[]; rows: Record<string, string>[] } {
  const lines = text.trim().split('\n').filter(Boolean);
  if (lines.length < 2) return { headers: [], rows: [] };
  const headers = lines[0].split(',').map(h =>
    h.trim().toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '')
  );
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
    nom: 'full_name', name: 'full_name', nom_complet: 'full_name',
    licence: 'license_no', numero_licence: 'license_no', license: 'license_no',
    club_name: 'club', nom_club: 'club',
    ceinture: 'belt', grade: 'belt',
    categorie: 'category', cat: 'category',
    sexe: 'gender', sex: 'gender',
    date_naissance: 'birth_date', dob: 'birth_date', birthdate: 'birth_date',
    telephone: 'phone', tel: 'phone',
  };
  const normalized: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    normalized[aliases[k] ?? k] = v;
  }
  return normalized;
}

function validateRow(
  raw: Record<string, string>,
  index: number,
  existingLicenses: Map<string, string>
): CSVRow {
  const n = normalizeRow(raw);
  const conflicts: string[] = [];
  let status: RowStatus = 'ok';
  let existingId: string | undefined;

  // Required field check
  for (const f of REQUIRED_FIELDS) {
    if (!n[f]?.trim()) {
      conflicts.push(`Champ requis manquant: ${f}`);
      status = 'error';
    }
  }

  // Belt validation
  if (n.belt && !VALID_BELTS.includes(n.belt.toLowerCase())) {
    conflicts.push(`Ceinture invalide: "${n.belt}"`);
    if (status !== 'error') status = 'error';
  }

  // Gender validation
  if (n.gender && !VALID_GENDERS.includes(n.gender.toLowerCase())) {
    conflicts.push(`Genre invalide: "${n.gender}"`);
    if (status !== 'error') status = 'error';
  }

  // Date validation
  if (n.birth_date && !/^\d{4}-\d{2}-\d{2}$/.test(n.birth_date)) {
    conflicts.push(`Format date invalide (attendu YYYY-MM-DD): "${n.birth_date}"`);
    if (status !== 'error') status = 'error';
  }

  // Email validation
  if (n.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(n.email)) {
    conflicts.push(`Email invalide: "${n.email}"`);
    if (status !== 'error') status = 'error';
  }

  // Conflict check (existing license)
  if (status !== 'error' && n.license_no) {
    const existing = existingLicenses.get(n.license_no.trim().toUpperCase());
    if (existing) {
      existingId = existing;
      status = 'conflict';
      conflicts.push(`Numéro de licence déjà enregistré: ${n.license_no}`);
    }
  }

  return {
    rowIndex: index,
    raw,
    full_name: n.full_name ?? '',
    license_no: n.license_no ?? '',
    club_name: n.club ?? '',
    belt: n.belt ?? '',
    category: n.category ?? '',
    gender: n.gender ?? '',
    birth_date: n.birth_date ?? '',
    email: n.email ?? '',
    phone: n.phone ?? '',
    status,
    conflicts,
    existingId,
    resolution: 'skip',
    selected: status === 'ok',
  };
}

// ─── Status Badge ─────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: RowStatus }) {
  const map: Record<RowStatus, { label: string; cls: string }> = {
    ok: { label: 'Valide', cls: 'bg-emerald-100 text-emerald-700' },
    conflict: { label: 'Conflit', cls: 'bg-amber-100 text-amber-700' },
    error: { label: 'Erreur', cls: 'bg-red-100 text-red-700' },
    duplicate: { label: 'Doublon', cls: 'bg-slate-100 text-slate-600' },
  };
  const { label, cls } = map[status];
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${cls}`}>
      {label}
    </span>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function FederationCsvImportPage() {
  const { isAuthorized, isLoading: guardLoading } = useClubGuard(['federation', 'ligue', 'club', 'coach']);
  const { profile } = useAuth();
  const { showToast, toasts, removeToast } = useToast();
  const supabase = createClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('upload');
  const [phase, setPhase] = useState<ImportPhase>('idle');
  const [rows, setRows] = useState<CSVRow[]>([]);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [fileName, setFileName] = useState('');
  const [fileSize, setFileSize] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<RowStatus | 'all'>('all');
  const [globalResolution, setGlobalResolution] = useState<ConflictResolution>('skip');
  const [expandedRow, setExpandedRow] = useState<number | null>(null);
  const [importProgress, setImportProgress] = useState(0);
  const [importHistory, setImportHistory] = useState<ImportHistory[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [currentImportId, setCurrentImportId] = useState<string | null>(null);

  // ── Load import history ──────────────────────────────────────────────────
  const loadHistory = useCallback(async () => {
    if (!profile) return;
    setHistoryLoading(true);
    try {
      const { data, error } = await supabase
        .from('federation_athlete_imports')
        .select(`
          id, file_name, total_rows, ok_rows, conflict_rows, error_rows,
          imported_rows, import_status, created_at, completed_at,
          uploaded_by
        `)
        .order('created_at', { ascending: false })
        .limit(20);
      if (error) throw error;

      const enriched: ImportHistory[] = (data ?? []).map(d => ({
        ...d,
        uploader_name: profile.fullName,
      }));
      setImportHistory(enriched);
    } catch {
      // silently fail
    } finally {
      setHistoryLoading(false);
    }
  }, [profile, supabase]);

  useEffect(() => {
    if (activeTab === 'history') loadHistory();
  }, [activeTab, loadHistory]);

  // ── File processing ──────────────────────────────────────────────────────
  const processFile = useCallback(async (file: File) => {
    if (!file.name.endsWith('.csv')) {
      showToast('Seuls les fichiers CSV sont acceptés.', 'error');
      return;
    }
    setFileName(file.name);
    setFileSize(file.size);
    setPhase('parsing');
    setRows([]);
    setSummary(null);

    const text = await file.text();
    const { rows: rawRows } = parseCSV(text);

    if (rawRows.length === 0) {
      showToast('Le fichier CSV est vide ou mal formaté.', 'error');
      setPhase('idle');
      return;
    }

    setPhase('validating');

    // Fetch existing licenses from DB
    const { data: existingAthletes } = await supabase
      .from('athletes')
      .select('id, license_no')
      .not('license_no', 'is', null);

    const existingLicenses = new Map<string, string>();
    (existingAthletes ?? []).forEach(a => {
      if (a.license_no) existingLicenses.set(a.license_no.trim().toUpperCase(), a.id);
    });

    const validated = rawRows.map((raw, i) => validateRow(raw, i + 1, existingLicenses));

    const s: ImportSummary = {
      total: validated.length,
      ok: validated.filter(r => r.status === 'ok').length,
      conflicts: validated.filter(r => r.status === 'conflict').length,
      errors: validated.filter(r => r.status === 'error').length,
      duplicates: validated.filter(r => r.status === 'duplicate').length,
    };

    setRows(validated);
    setSummary(s);
    setPhase('ready');
    setActiveTab('preview');
    showToast(`${validated.length} lignes analysées — ${s.ok} valides, ${s.conflicts} conflits, ${s.errors} erreurs.`, 'success');
  }, [supabase, showToast]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processFile(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processFile(file);
  };

  // ── Row selection ────────────────────────────────────────────────────────
  const toggleRow = (idx: number) => {
    setRows(prev => prev.map(r => r.rowIndex === idx ? { ...r, selected: !r.selected } : r));
  };

  const selectAll = () => {
    setRows(prev => prev.map(r => r.status !== 'error' ? { ...r, selected: true } : r));
  };

  const deselectAll = () => {
    setRows(prev => prev.map(r => ({ ...r, selected: false })));
  };

  const setRowResolution = (idx: number, res: ConflictResolution) => {
    setRows(prev => prev.map(r => r.rowIndex === idx ? { ...r, resolution: res } : r));
  };

  const applyGlobalResolution = () => {
    setRows(prev => prev.map(r =>
      r.status === 'conflict' ? { ...r, resolution: globalResolution } : r
    ));
    showToast(`Résolution "${globalResolution}" appliquée à tous les conflits.`, 'success');
  };

  // ── Import execution ─────────────────────────────────────────────────────
  const runImport = async () => {
    if (!profile) return;
    const selected = rows.filter(r => r.selected && r.status !== 'error');
    if (selected.length === 0) {
      showToast('Aucune ligne sélectionnée pour l\'import.', 'error');
      return;
    }

    setPhase('importing');
    setImportProgress(0);

    // Create import batch record
    const { data: importBatch, error: batchErr } = await supabase
      .from('federation_athlete_imports')
      .insert({
        uploaded_by: profile.id,
        file_name: fileName,
        file_size: fileSize,
        total_rows: rows.length,
        ok_rows: summary?.ok ?? 0,
        conflict_rows: summary?.conflicts ?? 0,
        error_rows: summary?.errors ?? 0,
        import_status: 'processing',
        default_resolution: globalResolution,
      })
      .select('id')
      .single();

    if (batchErr || !importBatch) {
      showToast('Erreur lors de la création du batch d\'import.', 'error');
      setPhase('ready');
      return;
    }

    setCurrentImportId(importBatch.id);

    let importedCount = 0;
    let skippedCount = 0;
    const updatedRows = [...rows];

    for (let i = 0; i < selected.length; i++) {
      const row = selected[i];
      setImportProgress(Math.round(((i + 1) / selected.length) * 100));

      try {
        let athleteId: string | null = null;

        if (row.status === 'conflict') {
          if (row.resolution === 'skip') {
            skippedCount++;
            // Log row as skipped
            await supabase.from('federation_athlete_import_rows').insert({
              import_id: importBatch.id,
              row_index: row.rowIndex,
              raw_data: row.raw,
              full_name: row.full_name,
              license_no: row.license_no,
              club_name: row.club_name,
              belt: row.belt,
              category: row.category,
              gender: row.gender,
              birth_date: row.birth_date || null,
              email: row.email || null,
              phone: row.phone || null,
              row_status: 'skipped',
              conflict_fields: row.conflicts,
              conflict_resolution: row.resolution,
              existing_athlete_id: row.existingId ?? null,
            });
            const ri = updatedRows.findIndex(r => r.rowIndex === row.rowIndex);
            if (ri !== -1) updatedRows[ri] = { ...updatedRows[ri], status: 'duplicate' };
            continue;
          } else if (row.resolution === 'overwrite' && row.existingId) {
            // Update existing athlete
            await supabase.from('athletes').update({
              name: row.full_name,
              belt: row.belt,
              category: row.category,
              gender: row.gender,
              date_of_birth: row.birth_date || null,
              email: row.email || null,
              phone: row.phone || null,
            }).eq('id', row.existingId);
            athleteId = row.existingId;
          } else if (row.resolution === 'merge' && row.existingId) {
            // Merge: only update non-empty fields
            const updateData: Record<string, string | null> = {};
            if (row.belt) updateData.belt = row.belt;
            if (row.category) updateData.category = row.category;
            if (row.email) updateData.email = row.email;
            if (row.phone) updateData.phone = row.phone;
            if (row.birth_date) updateData.date_of_birth = row.birth_date;
            await supabase.from('athletes').update(updateData).eq('id', row.existingId);
            athleteId = row.existingId;
          }
        } else {
          // Insert new athlete
          const { data: newAthlete, error: insertErr } = await supabase
            .from('athletes')
            .insert({
              name: row.full_name,
              license_no: row.license_no,
              belt: row.belt,
              category: row.category,
              gender: row.gender,
              date_of_birth: row.birth_date || null,
              email: row.email || null,
              phone: row.phone || null,
              status: 'inactif',
            })
            .select('id')
            .single();

          if (insertErr) throw insertErr;
          athleteId = newAthlete?.id ?? null;
        }

        // Log row
        await supabase.from('federation_athlete_import_rows').insert({
          import_id: importBatch.id,
          row_index: row.rowIndex,
          raw_data: row.raw,
          full_name: row.full_name,
          license_no: row.license_no,
          club_name: row.club_name,
          belt: row.belt,
          category: row.category,
          gender: row.gender,
          birth_date: row.birth_date || null,
          email: row.email || null,
          phone: row.phone || null,
          row_status: 'imported',
          conflict_fields: row.conflicts,
          conflict_resolution: row.resolution,
          existing_athlete_id: row.existingId ?? null,
          created_athlete_id: athleteId,
        });

        importedCount++;
        const ri = updatedRows.findIndex(r => r.rowIndex === row.rowIndex);
        if (ri !== -1) updatedRows[ri] = { ...updatedRows[ri], status: 'ok' };
      } catch {
        // Log error row
        await supabase.from('federation_athlete_import_rows').insert({
          import_id: importBatch.id,
          row_index: row.rowIndex,
          raw_data: row.raw,
          full_name: row.full_name,
          license_no: row.license_no,
          club_name: row.club_name,
          belt: row.belt,
          category: row.category,
          gender: row.gender,
          birth_date: row.birth_date || null,
          email: row.email || null,
          phone: row.phone || null,
          row_status: 'error',
          conflict_fields: row.conflicts,
          conflict_resolution: row.resolution,
          error_message: 'Erreur lors de l\'insertion',
        });
      }
    }

    // Update batch record
    await supabase.from('federation_athlete_imports').update({
      imported_rows: importedCount,
      skipped_rows: skippedCount,
      import_status: 'completed',
      completed_at: new Date().toISOString(),
    }).eq('id', importBatch.id);

    setRows(updatedRows);
    setPhase('done');
    showToast(`Import terminé — ${importedCount} athlètes importés, ${skippedCount} ignorés.`, 'success');
  };

  // ── Reset ────────────────────────────────────────────────────────────────
  const reset = () => {
    setPhase('idle');
    setRows([]);
    setSummary(null);
    setFileName('');
    setFileSize(0);
    setActiveTab('upload');
    setCurrentImportId(null);
    setImportProgress(0);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // ── Filtered rows ────────────────────────────────────────────────────────
  const filteredRows = rows.filter(r => {
    const matchesSearch =
      !searchQuery ||
      r.full_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.license_no.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.club_name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesFilter = filterStatus === 'all' || r.status === filterStatus;
    return matchesSearch && matchesFilter;
  });

  const selectedCount = rows.filter(r => r.selected).length;
  const conflictRows = rows.filter(r => r.status === 'conflict');

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
      </div>
    );
  }

  if (!isAuthorized) return null;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* ── Header ── */}
        <div className="flex items-start justify-between mb-8">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center">
                <CloudUpload className="w-5 h-5 text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-slate-900">Import CSV — Athlètes</h1>
                <p className="text-sm text-slate-500">Inscription en lot via fichier CSV avec validation et résolution de conflits</p>
              </div>
            </div>
          </div>
          {phase !== 'idle' && phase !== 'done' && (
            <button
              onClick={reset}
              className="flex items-center gap-2 px-4 py-2 text-sm text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Réinitialiser
            </button>
          )}
          {phase === 'done' && (
            <button
              onClick={reset}
              className="flex items-center gap-2 px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              Nouvel import
            </button>
          )}
        </div>

        {/* ── Tabs ── */}
        <div className="flex gap-1 mb-6 bg-white border border-slate-200 rounded-xl p-1 w-fit">
          {([
            { key: 'upload', label: 'Fichier CSV', icon: Upload },
            { key: 'preview', label: `Aperçu${summary ? ` (${summary.total})` : ''}`, icon: Eye },
            { key: 'history', label: 'Historique', icon: ClipboardList },
          ] as { key: ActiveTab; label: string; icon: React.ElementType }[]).map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                activeTab === tab.key
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <tab.icon className="w-4 h-4" />
              {tab.label}
            </button>
          ))}
        </div>

        {/* ══════════════════════════════════════════════════════════════════
            TAB: UPLOAD
        ══════════════════════════════════════════════════════════════════ */}
        {activeTab === 'upload' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

            {/* Drop zone */}
            <div className="lg:col-span-2">
              <div
                onDragOver={e => { e.preventDefault(); setIsDragging(true); }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`relative border-2 border-dashed rounded-2xl p-12 text-center cursor-pointer transition-all ${
                  isDragging
                    ? 'border-blue-500 bg-blue-50'
                    : phase === 'parsing'|| phase === 'validating' ?'border-blue-300 bg-blue-50 cursor-not-allowed' :'border-slate-300 bg-white hover:border-blue-400 hover:bg-blue-50/30'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv"
                  className="hidden"
                  onChange={handleFileChange}
                  disabled={phase === 'parsing' || phase === 'validating'}
                />

                {phase === 'parsing' || phase === 'validating' ? (
                  <div className="flex flex-col items-center gap-3">
                    <Loader2 className="w-12 h-12 text-blue-500 animate-spin" />
                    <p className="text-blue-700 font-medium">
                      {phase === 'parsing' ? 'Lecture du fichier…' : 'Validation des données…'}
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-4">
                    <div className="w-16 h-16 rounded-2xl bg-blue-100 flex items-center justify-center">
                      <Upload className="w-8 h-8 text-blue-600" />
                    </div>
                    <div>
                      <p className="text-lg font-semibold text-slate-800">
                        Glissez votre fichier CSV ici
                      </p>
                      <p className="text-sm text-slate-500 mt-1">ou cliquez pour parcourir</p>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-slate-400">
                      <FileText className="w-4 h-4" />
                      <span>Format accepté: .csv — Max 5 000 lignes</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Format info */}
              <div className="mt-4 bg-amber-50 border border-amber-200 rounded-xl p-4">
                <div className="flex items-start gap-3">
                  <Info className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-medium text-amber-800 mb-1">Colonnes requises</p>
                    <div className="flex flex-wrap gap-1.5">
                      {REQUIRED_FIELDS.map(f => (
                        <span key={f} className="px-2 py-0.5 bg-amber-100 text-amber-700 rounded text-xs font-mono">{f}</span>
                      ))}
                    </div>
                    <p className="text-xs text-amber-600 mt-2">
                      Colonnes optionnelles: <span className="font-mono">birth_date, email, phone</span>
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Side panel */}
            <div className="space-y-4">

              {/* Download template */}
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-slate-800 mb-3 flex items-center gap-2">
                  <Download className="w-4 h-4 text-blue-600" />
                  Modèle CSV
                </h3>
                <p className="text-xs text-slate-500 mb-3">
                  Téléchargez le modèle avec les colonnes requises et des exemples.
                </p>
                <button
                  onClick={() => {
                    const blob = new Blob([SAMPLE_CSV], { type: 'text/csv' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'modele_import_athletes.csv';
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-100 text-slate-700 rounded-lg text-sm font-medium hover:bg-slate-200 transition-colors"
                >
                  <Download className="w-4 h-4" />
                  Télécharger le modèle
                </button>
              </div>

              {/* Validation rules */}
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-slate-800 mb-3 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  Règles de validation
                </h3>
                <ul className="space-y-2 text-xs text-slate-600">
                  {[
                    'Ceintures: blanche, jaune, orange, verte, bleue, rouge, 1dan–6dan',
                    'Genre: M, F, male, female, homme, femme',
                    'Date: format YYYY-MM-DD',
                    'Email: format valide si renseigné',
                    'Numéro de licence: détection automatique des doublons',
                  ].map((rule, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-500 flex-shrink-0 mt-0.5" />
                      {rule}
                    </li>
                  ))}
                </ul>
              </div>

              {/* Conflict resolution */}
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-slate-800 mb-3 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  Résolution des conflits
                </h3>
                <div className="space-y-2 text-xs text-slate-600">
                  <div className="flex items-start gap-2">
                    <SkipForward className="w-3.5 h-3.5 text-slate-400 flex-shrink-0 mt-0.5" />
                    <span><strong>Ignorer</strong> — conserve l'enregistrement existant</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <RefreshCw className="w-3.5 h-3.5 text-blue-500 flex-shrink-0 mt-0.5" />
                    <span><strong>Écraser</strong> — remplace toutes les données</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <Merge className="w-3.5 h-3.5 text-purple-500 flex-shrink-0 mt-0.5" />
                    <span><strong>Fusionner</strong> — met à jour uniquement les champs non vides</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════
            TAB: PREVIEW
        ══════════════════════════════════════════════════════════════════ */}
        {activeTab === 'preview' && (
          <div className="space-y-5">

            {/* Summary cards */}
            {summary && (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                {[
                  { label: 'Total', value: summary.total, color: 'bg-slate-100 text-slate-700', icon: Users },
                  { label: 'Valides', value: summary.ok, color: 'bg-emerald-100 text-emerald-700', icon: CheckCircle2 },
                  { label: 'Conflits', value: summary.conflicts, color: 'bg-amber-100 text-amber-700', icon: AlertTriangle },
                  { label: 'Erreurs', value: summary.errors, color: 'bg-red-100 text-red-700', icon: XCircle },
                  { label: 'Sélectionnés', value: selectedCount, color: 'bg-blue-100 text-blue-700', icon: Check },
                ].map(card => (
                  <div key={card.label} className={`rounded-xl p-4 ${card.color}`}>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-medium opacity-80">{card.label}</span>
                      <card.icon className="w-4 h-4 opacity-60" />
                    </div>
                    <p className="text-2xl font-bold">{card.value}</p>
                  </div>
                ))}
              </div>
            )}

            {/* Import done banner */}
            {phase === 'done' && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center gap-3">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 flex-shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-emerald-800">Import terminé avec succès</p>
                  <p className="text-xs text-emerald-600">
                    Les athlètes importés sont en statut <strong>en attente d'approbation</strong>.
                    {currentImportId && <span className="ml-1 font-mono text-emerald-500">ID: {currentImportId.slice(0, 8)}…</span>}
                  </p>
                </div>
              </div>
            )}

            {/* Import progress */}
            {phase === 'importing' && (
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-sm font-medium text-blue-800">Import en cours…</p>
                  <span className="text-sm font-bold text-blue-700">{importProgress}%</span>
                </div>
                <div className="w-full bg-blue-200 rounded-full h-2">
                  <div
                    className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                    style={{ width: `${importProgress}%` }}
                  />
                </div>
              </div>
            )}

            {/* Global conflict resolution */}
            {conflictRows.length > 0 && phase === 'ready' && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="flex items-center gap-2 flex-1">
                    <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0" />
                    <p className="text-sm font-medium text-amber-800">
                      {conflictRows.length} conflit{conflictRows.length > 1 ? 's' : ''} détecté{conflictRows.length > 1 ? 's' : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-amber-700 font-medium">Résolution globale:</span>
                    <select
                      value={globalResolution}
                      onChange={e => setGlobalResolution(e.target.value as ConflictResolution)}
                      className="text-xs border border-amber-300 rounded-lg px-2 py-1.5 bg-white text-amber-800 focus:outline-none focus:ring-2 focus:ring-amber-400"
                    >
                      <option value="skip">Ignorer</option>
                      <option value="overwrite">Écraser</option>
                      <option value="merge">Fusionner</option>
                    </select>
                    <button
                      onClick={applyGlobalResolution}
                      className="text-xs px-3 py-1.5 bg-amber-600 text-white rounded-lg hover:bg-amber-700 transition-colors font-medium"
                    >
                      Appliquer
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Toolbar */}
            {rows.length > 0 && (
              <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
                <div className="flex items-center gap-2 flex-1">
                  <div className="relative flex-1 max-w-xs">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Rechercher…"
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                    />
                  </div>
                  <select
                    value={filterStatus}
                    onChange={e => setFilterStatus(e.target.value as RowStatus | 'all')}
                    className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="all">Tous</option>
                    <option value="ok">Valides</option>
                    <option value="conflict">Conflits</option>
                    <option value="error">Erreurs</option>
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <button onClick={selectAll} className="text-xs px-3 py-1.5 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-100 transition-colors">
                    Tout sélectionner
                  </button>
                  <button onClick={deselectAll} className="text-xs px-3 py-1.5 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-100 transition-colors">
                    Tout désélectionner
                  </button>
                  {phase === 'ready' && (
                    <button
                      onClick={runImport}
                      disabled={selectedCount === 0}
                      className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                    >
                      <Play className="w-4 h-4" />
                      Importer ({selectedCount})
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Rows table */}
            {filteredRows.length > 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200">
                        <th className="w-10 px-4 py-3 text-left">
                          <input
                            type="checkbox"
                            checked={filteredRows.every(r => r.selected)}
                            onChange={e => {
                              const ids = new Set(filteredRows.map(r => r.rowIndex));
                              setRows(prev => prev.map(r =>
                                ids.has(r.rowIndex) && r.status !== 'error'
                                  ? { ...r, selected: e.target.checked }
                                  : r
                              ));
                            }}
                            className="rounded border-slate-300"
                          />
                        </th>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wide">#</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wide">Nom</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wide">Licence</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wide">Club</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wide">Ceinture</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wide">Catégorie</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wide">Statut</th>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wide">Résolution</th>
                        <th className="w-10 px-4 py-3"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredRows.map(row => (
                        <React.Fragment key={row.rowIndex}>
                          <tr
                            className={`hover:bg-slate-50 transition-colors ${
                              row.status === 'error' ? 'bg-red-50/30' :
                              row.status === 'conflict' ? 'bg-amber-50/30' : ''
                            }`}
                          >
                            <td className="px-4 py-3">
                              <input
                                type="checkbox"
                                checked={row.selected}
                                disabled={row.status === 'error'}
                                onChange={() => toggleRow(row.rowIndex)}
                                className="rounded border-slate-300 disabled:opacity-40"
                              />
                            </td>
                            <td className="px-4 py-3 text-slate-400 text-xs">{row.rowIndex}</td>
                            <td className="px-4 py-3 font-medium text-slate-800">{row.full_name || <span className="text-red-400 italic">manquant</span>}</td>
                            <td className="px-4 py-3 font-mono text-xs text-slate-600">{row.license_no || '—'}</td>
                            <td className="px-4 py-3 text-slate-600 text-xs">{row.club_name || '—'}</td>
                            <td className="px-4 py-3">
                              <span className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded text-xs font-medium capitalize">
                                {row.belt || '—'}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-slate-600 text-xs">{row.category || '—'}</td>
                            <td className="px-4 py-3">
                              <StatusBadge status={row.status} />
                            </td>
                            <td className="px-4 py-3">
                              {row.status === 'conflict' && phase === 'ready' ? (
                                <select
                                  value={row.resolution}
                                  onChange={e => setRowResolution(row.rowIndex, e.target.value as ConflictResolution)}
                                  className="text-xs border border-amber-300 rounded px-2 py-1 bg-white focus:outline-none focus:ring-1 focus:ring-amber-400"
                                >
                                  <option value="skip">Ignorer</option>
                                  <option value="overwrite">Écraser</option>
                                  <option value="merge">Fusionner</option>
                                </select>
                              ) : (
                                <span className="text-xs text-slate-400">—</span>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              {row.conflicts.length > 0 && (
                                <button
                                  onClick={() => setExpandedRow(expandedRow === row.rowIndex ? null : row.rowIndex)}
                                  className="text-slate-400 hover:text-slate-700 transition-colors"
                                >
                                  {expandedRow === row.rowIndex ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                                </button>
                              )}
                            </td>
                          </tr>
                          {expandedRow === row.rowIndex && row.conflicts.length > 0 && (
                            <tr>
                              <td colSpan={10} className="px-4 py-3 bg-amber-50/50">
                                <div className="flex flex-wrap gap-2">
                                  {row.conflicts.map((c, ci) => (
                                    <span key={ci} className="flex items-center gap-1 px-2 py-1 bg-amber-100 text-amber-700 rounded text-xs">
                                      <AlertCircle className="w-3 h-3" />
                                      {c}
                                    </span>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : rows.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-16 text-center">
                <FileText className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                <p className="text-slate-500 font-medium">Aucun fichier chargé</p>
                <p className="text-sm text-slate-400 mt-1">Allez dans l'onglet "Fichier CSV" pour importer un fichier.</p>
                <button
                  onClick={() => setActiveTab('upload')}
                  className="mt-4 flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors mx-auto"
                >
                  <Upload className="w-4 h-4" />
                  Importer un fichier
                </button>
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
                <Search className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                <p className="text-slate-500">Aucun résultat pour cette recherche.</p>
              </div>
            )}
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════
            TAB: HISTORY
        ══════════════════════════════════════════════════════════════════ */}
        {activeTab === 'history' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-800">Historique des imports</h2>
              <button
                onClick={loadHistory}
                disabled={historyLoading}
                className="flex items-center gap-2 px-3 py-1.5 text-sm text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
              >
                <RefreshCw className={`w-4 h-4 ${historyLoading ? 'animate-spin' : ''}`} />
                Actualiser
              </button>
            </div>

            {historyLoading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="w-8 h-8 text-blue-500 animate-spin" />
              </div>
            ) : importHistory.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-16 text-center">
                <ClipboardList className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                <p className="text-slate-500 font-medium">Aucun import enregistré</p>
                <p className="text-sm text-slate-400 mt-1">Les imports apparaîtront ici après leur exécution.</p>
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200">
                      <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wide">Fichier</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wide">Total</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wide">Importés</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wide">Conflits</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wide">Erreurs</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wide">Statut</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wide">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {importHistory.map(h => (
                      <tr key={h.id} className="hover:bg-slate-50 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <FileText className="w-4 h-4 text-slate-400" />
                            <span className="font-medium text-slate-800 truncate max-w-[200px]">{h.file_name}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-600">{h.total_rows}</td>
                        <td className="px-4 py-3">
                          <span className="text-emerald-700 font-medium">{h.imported_rows}</span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={h.conflict_rows > 0 ? 'text-amber-600 font-medium' : 'text-slate-400'}>{h.conflict_rows}</span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={h.error_rows > 0 ? 'text-red-600 font-medium' : 'text-slate-400'}>{h.error_rows}</span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                            h.import_status === 'completed' ? 'bg-emerald-100 text-emerald-700' :
                            h.import_status === 'failed' ? 'bg-red-100 text-red-700' :
                            h.import_status === 'processing'? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-600'
                          }`}>
                            {h.import_status === 'completed' ? 'Terminé' :
                             h.import_status === 'failed' ? 'Échoué' :
                             h.import_status === 'processing' ? 'En cours' : h.import_status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-500 text-xs">
                          {new Date(h.created_at).toLocaleDateString('fr-FR', {
                            day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
                          })}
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
    </div>
  );
}

// ─── Missing import ───────────────────────────────────────────────────────────
function ShieldCheck({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
    </svg>
  );
}
