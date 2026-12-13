'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { Award, Plus, Calendar, Users, MapPin, Clock, Search, X, CheckCircle2, AlertCircle, Edit2, Trash2, Loader2, RefreshCw, Star, Download, Upload, AlertTriangle, Info, ChevronDown, ChevronRight, BookTemplate, Zap, Shield, CheckCheck, TriangleAlert } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';

// ─── Types ────────────────────────────────────────────────────────────────────

type SessionStatus = 'planifié' | 'en_cours' | 'terminé' | 'annulé';
type ConflictSeverity = 'error' | 'warning' | 'info';

interface ExamTemplate {
  id: string;
  name: string;
  description: string | null;
  target_belt_id: string;
  belt_category: string;
  age_category: string;
  min_age: number | null;
  max_age: number | null;
  max_candidates: number;
  default_duration: number;
  default_location: string | null;
  default_time: string | null;
  notes_template: string | null;
  is_active: boolean;
  usage_count: number;
  created_at: string;
}

interface BeltExamSession {
  id: string;
  title: string;
  exam_date: string;
  exam_time: string | null;
  location: string | null;
  target_belt_id: string;
  belt_category: string;
  age_category: string;
  min_age: number | null;
  max_age: number | null;
  max_candidates: number;
  status: SessionStatus;
  notes: string | null;
  created_at: string;
  candidate_count?: number;
}

interface CalendarConflict {
  id: string;
  session_id: string;
  conflict_type: string;
  conflict_with_id: string | null;
  conflict_date: string | null;
  conflict_location: string | null;
  severity: ConflictSeverity;
  description: string;
  is_resolved: boolean;
  created_at: string;
}

interface BulkImportRow {
  full_name: string;
  email: string;
  license_no: string;
  club_name: string;
  current_belt: string;
  age: string;
  status: 'pending' | 'success' | 'error' | 'skipped';
  error?: string;
}

// ─── Belt Config ──────────────────────────────────────────────────────────────

const BELT_LEVELS = [
  { id: 'blanche', label: 'Blanche', category: 'couleur', hex: '#f8fafc', text: '#1e293b', border: '#cbd5e1' },
  { id: 'jaune', label: 'Jaune', category: 'couleur', hex: '#fef9c3', text: '#854d0e', border: '#fde047' },
  { id: 'orange', label: 'Orange', category: 'couleur', hex: '#fff7ed', text: '#9a3412', border: '#fdba74' },
  { id: 'verte', label: 'Verte', category: 'couleur', hex: '#f0fdf4', text: '#166534', border: '#86efac' },
  { id: 'bleue', label: 'Bleue', category: 'couleur', hex: '#eff6ff', text: '#1e40af', border: '#93c5fd' },
  { id: 'rouge', label: 'Rouge', category: 'couleur', hex: '#fef2f2', text: '#991b1b', border: '#fca5a5' },
  { id: '1dan', label: '1er Dan', category: 'noire', hex: '#1e293b', text: '#f1f5f9', border: '#475569', dan: 1 },
  { id: '2dan', label: '2e Dan', category: 'noire', hex: '#1e293b', text: '#f1f5f9', border: '#475569', dan: 2 },
  { id: '3dan', label: '3e Dan', category: 'noire', hex: '#0f172a', text: '#e2e8f0', border: '#334155', dan: 3 },
  { id: '4dan', label: '4e Dan', category: 'noire', hex: '#0f172a', text: '#e2e8f0', border: '#334155', dan: 4 },
  { id: '5dan', label: '5e Dan', category: 'noire', hex: '#0f172a', text: '#fde047', border: '#ca8a04', dan: 5 },
  { id: '6dan', label: '6e Dan', category: 'noire', hex: '#0f172a', text: '#fde047', border: '#ca8a04', dan: 6 },
];

const AGE_CATEGORIES = [
  { id: 'tous', label: 'Toutes catégories' },
  { id: 'poussins', label: 'Poussins (6–9 ans)', min: 6, max: 9 },
  { id: 'benjamins', label: 'Benjamins (10–13 ans)', min: 10, max: 13 },
  { id: 'cadets', label: 'Cadets (14–17 ans)', min: 14, max: 17 },
  { id: 'cadets_juniors', label: 'Cadets & Juniors (14–20 ans)', min: 14, max: 20 },
  { id: 'juniors', label: 'Juniors (15–20 ans)', min: 15, max: 20 },
  { id: 'seniors', label: 'Seniors (21+ ans)', min: 21, max: null },
  { id: 'veterans', label: 'Vétérans (40+ ans)', min: 40, max: null },
];

const getBelt = (id: string) => BELT_LEVELS.find((b) => b.id === id) ?? BELT_LEVELS[0];
const getAgeCategory = (id: string) => AGE_CATEGORIES.find((c) => c.id === id);

// ─── Belt Badge ───────────────────────────────────────────────────────────────

function BeltBadge({ beltId, size = 'sm' }: { beltId: string; size?: 'xs' | 'sm' | 'md' }) {
  const belt = getBelt(beltId);
  const px = size === 'xs' ? 'px-1.5 py-0.5 text-xs' : size === 'md' ? 'px-3 py-1 text-sm' : 'px-2 py-0.5 text-xs';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full font-semibold border ${px}`}
      style={{ backgroundColor: belt.hex, color: belt.text, borderColor: belt.border }}
    >
      {belt.category === 'noire' && (belt as any).dan && (
        <span className="flex gap-0.5">
          {Array.from({ length: Math.min((belt as any).dan, 3) }).map((_: unknown, i: number) => (
            <Star key={i} size={7} className="fill-current" />
          ))}
        </span>
      )}
      {belt.label}
    </span>
  );
}

// ─── Conflict Badge ───────────────────────────────────────────────────────────

const CONFLICT_CONFIG: Record<ConflictSeverity, { icon: React.ReactNode; color: string; bg: string; border: string; label: string }> = {
  error:   { icon: <AlertCircle size={14} />, color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200', label: 'Conflit critique' },
  warning: { icon: <TriangleAlert size={14} />, color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200', label: 'Avertissement' },
  info:    { icon: <Info size={14} />, color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-200', label: 'Information' },
};

// ─── Template Form Modal ──────────────────────────────────────────────────────

interface TemplateFormProps {
  template: Partial<ExamTemplate> | null;
  onClose: () => void;
  onSave: () => void;
}

function TemplateFormModal({ template, onClose, onSave }: TemplateFormProps) {
  const supabase = createClient();
  const { user } = useAuth();
  const isNew = !template?.id;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    name: template?.name ?? '',
    description: template?.description ?? '',
    target_belt_id: template?.target_belt_id ?? 'verte',
    belt_category: template?.belt_category ?? 'couleur',
    age_category: template?.age_category ?? 'tous',
    min_age: template?.min_age?.toString() ?? '',
    max_age: template?.max_age?.toString() ?? '',
    max_candidates: template?.max_candidates?.toString() ?? '30',
    default_duration: template?.default_duration?.toString() ?? '180',
    default_location: template?.default_location ?? '',
    default_time: template?.default_time ?? '',
    notes_template: template?.notes_template ?? '',
  });

  const handleBeltChange = (beltId: string) => {
    const belt = getBelt(beltId);
    setForm((f) => ({ ...f, target_belt_id: beltId, belt_category: belt.category }));
  };

  const handleAgeCategoryChange = (catId: string) => {
    const cat = AGE_CATEGORIES.find((c) => c.id === catId);
    setForm((f) => ({ ...f, age_category: catId, min_age: cat?.min?.toString() ?? '', max_age: cat?.max?.toString() ?? '' }));
  };

  const handleSave = async () => {
    if (!form.name.trim()) { setError('Le nom du modèle est obligatoire.'); return; }
    setSaving(true);
    setError('');
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description || null,
        target_belt_id: form.target_belt_id,
        belt_category: form.belt_category,
        age_category: form.age_category,
        min_age: form.min_age ? parseInt(form.min_age) : null,
        max_age: form.max_age ? parseInt(form.max_age) : null,
        max_candidates: parseInt(form.max_candidates) || 30,
        default_duration: parseInt(form.default_duration) || 180,
        default_location: form.default_location || null,
        default_time: form.default_time || null,
        notes_template: form.notes_template || null,
        created_by: user?.id ?? null,
      };
      if (isNew) {
        const { error: err } = await supabase.from('exam_session_templates').insert(payload);
        if (err) throw err;
      } else {
        const { error: err } = await supabase.from('exam_session_templates').update(payload).eq('id', template!.id!);
        if (err) throw err;
      }
      onSave();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-6 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-600 to-violet-800 flex items-center justify-center">
              <BookTemplate size={20} className="text-white" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-800">{isNew ? 'Nouveau modèle' : 'Modifier le modèle'}</h2>
              <p className="text-xs text-slate-500">Modèle de session d'examen réutilisable</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"><X size={18} /></button>
        </div>

        <div className="p-6 space-y-5">
          {error && (
            <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
              <AlertCircle size={16} className="shrink-0" />{error}
            </div>
          )}

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1.5">Nom du modèle *</label>
            <input type="text" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="Ex: Examen Ceintures Couleur — Benjamins"
              className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500" />
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1.5">Description</label>
            <input type="text" value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              placeholder="Description courte du modèle..."
              className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500" />
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-2">Ceinture cible *</label>
            <div className="grid grid-cols-3 gap-2">
              {BELT_LEVELS.map((belt) => (
                <button key={belt.id} type="button" onClick={() => handleBeltChange(belt.id)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl border-2 text-xs font-semibold transition-all ${form.target_belt_id === belt.id ? 'border-violet-600 shadow-md scale-105' : 'border-slate-200 hover:border-slate-300'}`}
                  style={{ backgroundColor: belt.hex, color: belt.text }}>
                  {belt.category === 'noire' && (belt as any).dan && <Star size={10} className="fill-current shrink-0" />}
                  {belt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1.5">Catégorie d'âge</label>
            <select value={form.age_category} onChange={(e) => handleAgeCategoryChange(e.target.value)}
              className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500 bg-white">
              {AGE_CATEGORIES.map((cat) => <option key={cat.id} value={cat.id}>{cat.label}</option>)}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Max candidats</label>
              <input type="number" min={1} value={form.max_candidates} onChange={(e) => setForm((f) => ({ ...f, max_candidates: e.target.value }))}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Durée (min)</label>
              <input type="number" min={30} step={30} value={form.default_duration} onChange={(e) => setForm((f) => ({ ...f, default_duration: e.target.value }))}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Heure par défaut</label>
              <input type="time" value={form.default_time} onChange={(e) => setForm((f) => ({ ...f, default_time: e.target.value }))}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500" />
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1.5">Lieu par défaut</label>
            <input type="text" value={form.default_location} onChange={(e) => setForm((f) => ({ ...f, default_location: e.target.value }))}
              placeholder="Salle, dojo, adresse..."
              className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500" />
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1.5">Notes / Instructions (modèle)</label>
            <textarea value={form.notes_template} onChange={(e) => setForm((f) => ({ ...f, notes_template: e.target.value }))}
              rows={3} placeholder="Instructions, prérequis, informations pré-remplies pour chaque session..."
              className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500 resize-none" />
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 p-6 border-t border-slate-100">
          <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-colors">Annuler</button>
          <button onClick={handleSave} disabled={saving}
            className="flex items-center gap-2 px-5 py-2 bg-gradient-to-r from-violet-600 to-violet-800 text-white text-sm font-semibold rounded-xl hover:opacity-90 transition-opacity disabled:opacity-60">
            {saving ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
            {isNew ? 'Créer le modèle' : 'Enregistrer'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Bulk Import Modal ────────────────────────────────────────────────────────

interface BulkImportProps {
  session: BeltExamSession;
  onClose: () => void;
  onImported: () => void;
}

const CSV_HEADERS = ['Nom complet', 'Email', 'N° Licence', 'Club', 'Ceinture actuelle', 'Âge'];
const CSV_EXAMPLE = `Ahmed Ben Salah,ahmed@email.com,TKD-2024-001,Club Tunis TKD,orange,11
Sarra Trabelsi,sarra@email.com,TKD-2024-002,Club Ariana TKD,jaune,12
Mohamed Khelil,,TKD-2024-003,Club Sfax TKD,orange,10`;

function BulkImportModal({ session, onClose, onImported }: BulkImportProps) {
  const supabase = createClient();
  const { user } = useAuth();
  const [csvText, setCsvText] = useState('');
  const [rows, setRows] = useState<BulkImportRow[]>([]);
  const [parsed, setParsed] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importDone, setImportDone] = useState(false);
  const [stats, setStats] = useState({ success: 0, error: 0, skipped: 0 });
  const fileRef = useRef<HTMLInputElement>(null);

  const parseCSV = useCallback((text: string) => {
    const lines = text.trim().split('\n').filter((l) => l.trim());
    const parsed: BulkImportRow[] = lines.map((line) => {
      const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
      const [full_name, email, license_no, club_name, current_belt, age] = cols;
      const row: BulkImportRow = { full_name: full_name ?? '', email: email ?? '', license_no: license_no ?? '', club_name: club_name ?? '', current_belt: current_belt ?? '', age: age ?? '', status: 'pending' };
      if (!row.full_name) { row.status = 'error'; row.error = 'Nom manquant'; }
      return row;
    });
    setRows(parsed);
    setParsed(true);
  }, []);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = ev.target?.result as string;
      setCsvText(text);
      parseCSV(text);
    };
    reader.readAsText(file, 'UTF-8');
  };

  const handleImport = async () => {
    const validRows = rows.filter((r) => r.status === 'pending');
    if (!validRows.length) return;
    setImporting(true);
    let success = 0, error = 0, skipped = 0;
    const updatedRows = [...rows];

    for (let i = 0; i < updatedRows.length; i++) {
      const row = updatedRows[i];
      if (row.status !== 'pending') { skipped++; continue; }
      try {
        const { error: err } = await supabase.from('belt_exam_candidates').insert({
          session_id: session.id,
          full_name: row.full_name,
          email: row.email || null,
          license_no: row.license_no || null,
          club_name: row.club_name || null,
          current_belt: row.current_belt || null,
          age: row.age ? parseInt(row.age) : null,
        });
        if (err) { updatedRows[i] = { ...row, status: 'error', error: err.message }; error++; }
        else { updatedRows[i] = { ...row, status: 'success' }; success++; }
      } catch {
        updatedRows[i] = { ...row, status: 'error', error: 'Erreur réseau' }; error++;
      }
    }

    // Log the import
    await supabase.from('exam_bulk_import_logs').insert({
      session_id: session.id,
      imported_by: user?.id ?? null,
      total_rows: rows.length,
      success_count: success,
      error_count: error,
      skipped_count: skipped,
      import_source: 'csv',
    });

    setRows(updatedRows);
    setStats({ success, error, skipped });
    setImporting(false);
    setImportDone(true);
    if (success > 0) onImported();
  };

  const downloadTemplate = () => {
    const content = CSV_HEADERS.join(',') + '\n' + CSV_EXAMPLE;
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'modele_import_candidats.csv'; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-6 border-b border-slate-100 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-600 to-emerald-800 flex items-center justify-center">
              <Upload size={20} className="text-white" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-800">Import en masse — Candidats</h2>
              <p className="text-xs text-slate-500 truncate max-w-xs">{session.title}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"><X size={18} /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {!parsed ? (
            <>
              {/* Format info */}
              <div className="p-4 bg-blue-50 border border-blue-200 rounded-xl">
                <div className="flex items-start gap-2">
                  <Info size={16} className="text-blue-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-blue-800 mb-1">Format CSV attendu</p>
                    <p className="text-xs text-blue-700 font-mono">{CSV_HEADERS.join(', ')}</p>
                    <p className="text-xs text-blue-600 mt-1">Une ligne par candidat, séparateur virgule. L'email, le n° de licence, le club et la ceinture sont optionnels.</p>
                  </div>
                </div>
              </div>

              {/* Upload zone */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-sm font-semibold text-slate-700">Fichier CSV ou coller les données</label>
                  <button onClick={downloadTemplate} className="flex items-center gap-1.5 text-xs text-emerald-700 hover:text-emerald-800 font-medium">
                    <Download size={13} /> Télécharger le modèle CSV
                  </button>
                </div>
                <div
                  className="border-2 border-dashed border-slate-200 rounded-xl p-6 text-center cursor-pointer hover:border-emerald-400 hover:bg-emerald-50/30 transition-colors"
                  onClick={() => fileRef.current?.click()}
                >
                  <Upload size={28} className="mx-auto text-slate-300 mb-2" />
                  <p className="text-sm text-slate-500">Cliquer pour sélectionner un fichier CSV</p>
                  <p className="text-xs text-slate-400 mt-1">ou coller les données ci-dessous</p>
                  <input ref={fileRef} type="file" accept=".csv,.txt" className="hidden" onChange={handleFileUpload} />
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">Ou coller les données CSV directement</label>
                <textarea
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  rows={6}
                  placeholder={`Ahmed Ben Salah,ahmed@email.com,TKD-2024-001,Club Tunis TKD,orange,11\nSarra Trabelsi,,TKD-2024-002,Club Ariana TKD,jaune,12`}
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 resize-none"
                />
              </div>

              <div className="flex justify-end">
                <button
                  onClick={() => parseCSV(csvText)}
                  disabled={!csvText.trim()}
                  className="flex items-center gap-2 px-5 py-2 bg-gradient-to-r from-emerald-600 to-emerald-800 text-white text-sm font-semibold rounded-xl hover:opacity-90 transition-opacity disabled:opacity-40"
                >
                  <CheckCircle2 size={16} /> Analyser les données
                </button>
              </div>
            </>
          ) : (
            <>
              {/* Import stats */}
              {importDone && (
                <div className="grid grid-cols-3 gap-3">
                  <div className="p-3 bg-green-50 border border-green-200 rounded-xl text-center">
                    <p className="text-2xl font-bold text-green-700">{stats.success}</p>
                    <p className="text-xs text-green-600 font-medium">Importés</p>
                  </div>
                  <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-center">
                    <p className="text-2xl font-bold text-red-700">{stats.error}</p>
                    <p className="text-xs text-red-600 font-medium">Erreurs</p>
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-center">
                    <p className="text-2xl font-bold text-slate-700">{stats.skipped}</p>
                    <p className="text-xs text-slate-600 font-medium">Ignorés</p>
                  </div>
                </div>
              )}

              {/* Preview table */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <p className="text-sm font-semibold text-slate-700">{rows.length} ligne(s) détectée(s)</p>
                  {!importDone && (
                    <button onClick={() => { setParsed(false); setCsvText(''); setRows([]); }}
                      className="text-xs text-slate-500 hover:text-slate-700 flex items-center gap-1">
                      <RefreshCw size={12} /> Recommencer
                    </button>
                  )}
                </div>
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto max-h-64">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 sticky top-0">
                        <tr>
                          <th className="px-3 py-2 text-left font-semibold text-slate-600">Statut</th>
                          <th className="px-3 py-2 text-left font-semibold text-slate-600">Nom</th>
                          <th className="px-3 py-2 text-left font-semibold text-slate-600">Email</th>
                          <th className="px-3 py-2 text-left font-semibold text-slate-600">Licence</th>
                          <th className="px-3 py-2 text-left font-semibold text-slate-600">Club</th>
                          <th className="px-3 py-2 text-left font-semibold text-slate-600">Ceinture</th>
                          <th className="px-3 py-2 text-left font-semibold text-slate-600">Âge</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {rows.map((row, i) => (
                          <tr key={i} className={row.status === 'error' ? 'bg-red-50' : row.status === 'success' ? 'bg-green-50' : ''}>
                            <td className="px-3 py-2">
                              {row.status === 'pending' && <span className="inline-flex items-center gap-1 text-slate-500"><Clock size={11} /> En attente</span>}
                              {row.status === 'success' && <span className="inline-flex items-center gap-1 text-green-700"><CheckCircle2 size={11} /> OK</span>}
                              {row.status === 'error' && <span className="inline-flex items-center gap-1 text-red-700" title={row.error}><AlertCircle size={11} /> {row.error}</span>}
                              {row.status === 'skipped' && <span className="inline-flex items-center gap-1 text-slate-400">Ignoré</span>}
                            </td>
                            <td className="px-3 py-2 font-medium text-slate-800">{row.full_name || <span className="text-red-500 italic">manquant</span>}</td>
                            <td className="px-3 py-2 text-slate-500">{row.email || '—'}</td>
                            <td className="px-3 py-2 text-slate-500">{row.license_no || '—'}</td>
                            <td className="px-3 py-2 text-slate-500">{row.club_name || '—'}</td>
                            <td className="px-3 py-2">{row.current_belt ? <BeltBadge beltId={row.current_belt} size="xs" /> : '—'}</td>
                            <td className="px-3 py-2 text-slate-500">{row.age || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 p-6 border-t border-slate-100 shrink-0">
          <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-colors">
            {importDone ? 'Fermer' : 'Annuler'}
          </button>
          {parsed && !importDone && (
            <button onClick={handleImport} disabled={importing || rows.filter((r) => r.status === 'pending').length === 0}
              className="flex items-center gap-2 px-5 py-2 bg-gradient-to-r from-emerald-600 to-emerald-800 text-white text-sm font-semibold rounded-xl hover:opacity-90 transition-opacity disabled:opacity-60">
              {importing ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
              Importer {rows.filter((r) => r.status === 'pending').length} candidat(s)
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Conflicts Panel ──────────────────────────────────────────────────────────

interface ConflictsPanelProps {
  session: BeltExamSession;
  conflicts: CalendarConflict[];
  onResolve: (id: string) => void;
  onRefresh: () => void;
  refreshing: boolean;
}

function ConflictsPanel({ session, conflicts, onResolve, onRefresh, refreshing }: ConflictsPanelProps) {
  const unresolved = conflicts.filter((c) => !c.is_resolved);
  const errors = unresolved.filter((c) => c.severity === 'error');
  const warnings = unresolved.filter((c) => c.severity === 'warning');
  const infos = unresolved.filter((c) => c.severity === 'info');

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Calendar size={15} className="text-slate-500" />
          <span className="text-sm font-semibold text-slate-700">Conflits calendrier — {session.title}</span>
        </div>
        <button onClick={onRefresh} disabled={refreshing}
          className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-700 px-2 py-1 rounded-lg hover:bg-slate-100 transition-colors">
          <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} /> Actualiser
        </button>
      </div>

      {unresolved.length === 0 ? (
        <div className="flex items-center gap-2 p-3 bg-green-50 border border-green-200 rounded-xl text-sm text-green-700">
          <CheckCheck size={16} className="shrink-0" />
          Aucun conflit détecté pour cette session.
        </div>
      ) : (
        <div className="space-y-2">
          {[...errors, ...warnings, ...infos].map((conflict) => {
            const cfg = CONFLICT_CONFIG[conflict.severity];
            return (
              <div key={conflict.id} className={`flex items-start gap-3 p-3 rounded-xl border ${cfg.bg} ${cfg.border}`}>
                <span className={`shrink-0 mt-0.5 ${cfg.color}`}>{cfg.icon}</span>
                <div className="flex-1 min-w-0">
                  <p className={`text-xs font-semibold ${cfg.color}`}>{cfg.label}</p>
                  <p className="text-xs text-slate-700 mt-0.5">{conflict.description}</p>
                  {conflict.conflict_date && (
                    <p className="text-xs text-slate-500 mt-0.5">
                      Date : {new Date(conflict.conflict_date).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}
                    </p>
                  )}
                </div>
                <button onClick={() => onResolve(conflict.id)}
                  className="shrink-0 text-xs px-2 py-1 rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors font-medium">
                  Résoudre
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

type ActiveTab = 'templates' | 'sessions' | 'calendar';

export default function ExamPlannerToolsPage() {
  const { loading: authLoading } = useStaffGuard();
  const { user } = useAuth();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<ActiveTab>('templates');
  const [templates, setTemplates] = useState<ExamTemplate[]>([]);
  const [sessions, setSessions] = useState<BeltExamSession[]>([]);
  const [conflicts, setConflicts] = useState<Record<string, CalendarConflict[]>>({});
  const [loadingTemplates, setLoadingTemplates] = useState(true);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [loadingConflicts, setLoadingConflicts] = useState(false);
  const [searchTemplates, setSearchTemplates] = useState('');
  const [searchSessions, setSearchSessions] = useState('');

  // Modals
  const [showTemplateForm, setShowTemplateForm] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<ExamTemplate | null>(null);
  const [bulkImportSession, setBulkImportSession] = useState<BeltExamSession | null>(null);
  const [conflictSession, setConflictSession] = useState<BeltExamSession | null>(null);
  const [expandedConflicts, setExpandedConflicts] = useState<Set<string>>(new Set());
  const [refreshingConflicts, setRefreshingConflicts] = useState<Set<string>>(new Set());

  // ── Loaders ──────────────────────────────────────────────────────────────────

  const loadTemplates = useCallback(async () => {
    setLoadingTemplates(true);
    const { data } = await supabase.from('exam_session_templates').select('*').eq('is_active', true).order('usage_count', { ascending: false });
    setTemplates(data ?? []);
    setLoadingTemplates(false);
  }, [supabase]);

  const loadSessions = useCallback(async () => {
    setLoadingSessions(true);
    const { data } = await supabase
      .from('belt_exam_sessions')
      .select('*, belt_exam_candidates(count)')
      .order('exam_date', { ascending: true });
    const mapped = (data ?? []).map((s: any) => ({
      ...s,
      candidate_count: s.belt_exam_candidates?.[0]?.count ?? 0,
    }));
    setSessions(mapped);
    setLoadingSessions(false);
  }, [supabase]);

  const loadConflictsForSession = useCallback(async (sessionId: string) => {
    const { data } = await supabase
      .from('exam_calendar_conflicts')
      .select('*')
      .eq('session_id', sessionId)
      .order('severity', { ascending: true });
    setConflicts((prev) => ({ ...prev, [sessionId]: data ?? [] }));
  }, [supabase]);

  const detectConflicts = useCallback(async (sessionId: string) => {
    setRefreshingConflicts((prev) => new Set(prev).add(sessionId));
    try {
      await supabase.rpc('detect_exam_conflicts', { p_session_id: sessionId });
      await loadConflictsForSession(sessionId);
    } catch {
      // silent
    } finally {
      setRefreshingConflicts((prev) => { const s = new Set(prev); s.delete(sessionId); return s; });
    }
  }, [supabase, loadConflictsForSession]);

  const loadAllConflicts = useCallback(async () => {
    if (sessions.length === 0) return;
    setLoadingConflicts(true);
    const upcoming = sessions.filter((s) => s.status === 'planifié' || s.status === 'en_cours');
    await Promise.all(upcoming.map((s) => loadConflictsForSession(s.id)));
    setLoadingConflicts(false);
  }, [sessions, loadConflictsForSession]);

  useEffect(() => { loadTemplates(); }, [loadTemplates]);
  useEffect(() => { loadSessions(); }, [loadSessions]);
  useEffect(() => { if (activeTab === 'calendar' && sessions.length > 0) loadAllConflicts(); }, [activeTab, sessions.length]);

  // ── Template actions ──────────────────────────────────────────────────────────

  const handleDeleteTemplate = async (id: string) => {
    await supabase.from('exam_session_templates').update({ is_active: false }).eq('id', id);
    loadTemplates();
  };

  const handleApplyTemplate = async (template: ExamTemplate) => {
    // Increment usage count
    await supabase.from('exam_session_templates').update({ usage_count: template.usage_count + 1 }).eq('id', template.id);
    // Navigate to belt-exam-scheduling with template data pre-filled via query params
    const params = new URLSearchParams({
      from_template: template.id,
      title: template.name,
      belt: template.target_belt_id,
      age_cat: template.age_category,
      max: template.max_candidates.toString(),
      location: template.default_location ?? '',
      time: template.default_time ?? '',
      notes: template.notes_template ?? '',
    });
    window.location.href = `/belt-exam-scheduling?${params.toString()}`;
  };

  // ── Conflict actions ──────────────────────────────────────────────────────────

  const handleResolveConflict = async (conflictId: string, sessionId: string) => {
    await supabase.from('exam_calendar_conflicts').update({ is_resolved: true, resolved_by: user?.id ?? null, resolved_at: new Date().toISOString() }).eq('id', conflictId);
    loadConflictsForSession(sessionId);
  };

  const toggleConflictExpand = (sessionId: string) => {
    setExpandedConflicts((prev) => {
      const s = new Set(prev);
      if (s.has(sessionId)) s.delete(sessionId); else { s.add(sessionId); loadConflictsForSession(sessionId); }
      return s;
    });
  };

  // ── Filtered data ─────────────────────────────────────────────────────────────

  const filteredTemplates = templates.filter((t) =>
    !searchTemplates || t.name.toLowerCase().includes(searchTemplates.toLowerCase()) ||
    (t.description ?? '').toLowerCase().includes(searchTemplates.toLowerCase())
  );

  const filteredSessions = sessions.filter((s) =>
    !searchSessions || s.title.toLowerCase().includes(searchSessions.toLowerCase()) ||
    (s.location ?? '').toLowerCase().includes(searchSessions.toLowerCase())
  );

  const upcomingSessions = sessions.filter((s) => s.status === 'planifié' || s.status === 'en_cours');
  const totalConflicts = Object.values(conflicts).flat().filter((c) => !c.is_resolved).length;
  const criticalConflicts = Object.values(conflicts).flat().filter((c) => !c.is_resolved && c.severity === 'error').length;

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 size={32} className="animate-spin text-[#1e3a5f]" />
      </div>
    );
  }

  const TABS: { id: ActiveTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'templates', label: 'Modèles de sessions', icon: <BookTemplate size={16} /> },
    { id: 'sessions', label: 'Import en masse', icon: <Upload size={16} /> },
    { id: 'calendar', label: 'Conflits calendrier', icon: <Calendar size={16} />, badge: criticalConflicts > 0 ? criticalConflicts : undefined },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#1e3a5f] to-[#2d5a8e] flex items-center justify-center shadow-lg">
              <Zap size={24} className="text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-800">Outils Planificateur — Examens</h1>
              <p className="text-sm text-slate-500">Modèles réutilisables, import en masse et détection automatique des conflits</p>
            </div>
          </div>

          {/* KPI bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5">
            {[
              { label: 'Modèles actifs', value: templates.length, color: 'text-violet-700', bg: 'bg-violet-50', border: 'border-violet-200', icon: <BookTemplate size={16} className="text-violet-600" /> },
              { label: 'Sessions planifiées', value: upcomingSessions.length, color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-200', icon: <Calendar size={16} className="text-blue-600" /> },
              { label: 'Conflits détectés', value: totalConflicts, color: totalConflicts > 0 ? 'text-amber-700' : 'text-green-700', bg: totalConflicts > 0 ? 'bg-amber-50' : 'bg-green-50', border: totalConflicts > 0 ? 'border-amber-200' : 'border-green-200', icon: <AlertTriangle size={16} className={totalConflicts > 0 ? 'text-amber-600' : 'text-green-600'} /> },
              { label: 'Conflits critiques', value: criticalConflicts, color: criticalConflicts > 0 ? 'text-red-700' : 'text-green-700', bg: criticalConflicts > 0 ? 'bg-red-50' : 'bg-green-50', border: criticalConflicts > 0 ? 'border-red-200' : 'border-green-200', icon: <Shield size={16} className={criticalConflicts > 0 ? 'text-red-600' : 'text-green-600'} /> },
            ].map((kpi) => (
              <div key={kpi.label} className={`flex items-center gap-3 p-3 rounded-xl border ${kpi.bg} ${kpi.border}`}>
                <div className="shrink-0">{kpi.icon}</div>
                <div>
                  <p className={`text-xl font-bold ${kpi.color}`}>{kpi.value}</p>
                  <p className="text-xs text-slate-500">{kpi.label}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-white border border-slate-200 rounded-2xl p-1 mb-6 shadow-sm w-fit">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all relative ${
                activeTab === tab.id
                  ? 'bg-gradient-to-r from-[#1e3a5f] to-[#2d5a8e] text-white shadow-md'
                  : 'text-slate-600 hover:text-slate-800 hover:bg-slate-50'
              }`}
            >
              {tab.icon}
              {tab.label}
              {tab.badge !== undefined && (
                <span className="absolute -top-1 -right-1 w-5 h-5 bg-red-500 text-white text-xs font-bold rounded-full flex items-center justify-center">
                  {tab.badge}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* ── Tab: Templates ─────────────────────────────────────────────────── */}
        {activeTab === 'templates' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="relative flex-1 min-w-48 max-w-sm">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input type="text" value={searchTemplates} onChange={(e) => setSearchTemplates(e.target.value)}
                  placeholder="Rechercher un modèle..."
                  className="w-full pl-9 pr-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] bg-white" />
              </div>
              <button
                onClick={() => { setEditingTemplate(null); setShowTemplateForm(true); }}
                className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-violet-600 to-violet-800 text-white text-sm font-semibold rounded-xl hover:opacity-90 transition-opacity shadow-sm"
              >
                <Plus size={16} /> Nouveau modèle
              </button>
            </div>

            {loadingTemplates ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 size={28} className="animate-spin text-violet-600" />
              </div>
            ) : filteredTemplates.length === 0 ? (
              <div className="text-center py-16 bg-white rounded-2xl border border-slate-200">
                <BookTemplate size={40} className="mx-auto text-slate-300 mb-3" />
                <p className="text-slate-500 font-medium">Aucun modèle trouvé</p>
                <p className="text-sm text-slate-400 mt-1">Créez votre premier modèle pour accélérer la planification</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredTemplates.map((template) => (
                  <div key={template.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow p-5">
                    <div className="flex items-start justify-between gap-2 mb-3">
                      <div className="flex-1 min-w-0">
                        <h3 className="font-bold text-slate-800 text-sm leading-tight truncate">{template.name}</h3>
                        {template.description && <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{template.description}</p>}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button onClick={() => { setEditingTemplate(template); setShowTemplateForm(true); }}
                          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors">
                          <Edit2 size={13} />
                        </button>
                        <button onClick={() => handleDeleteTemplate(template.id)}
                          className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-500 transition-colors">
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5 mb-3">
                      <BeltBadge beltId={template.target_belt_id} size="xs" />
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-medium">
                        <Users size={10} /> {getAgeCategory(template.age_category)?.label ?? template.age_category}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs text-slate-500 mb-4">
                      <span className="flex items-center gap-1"><Users size={11} /> Max {template.max_candidates} candidats</span>
                      <span className="flex items-center gap-1"><Clock size={11} /> {template.default_duration} min</span>
                      {template.default_time && <span className="flex items-center gap-1"><Clock size={11} /> {template.default_time}</span>}
                      {template.default_location && <span className="flex items-center gap-1 truncate"><MapPin size={11} /> {template.default_location}</span>}
                    </div>

                    {template.notes_template && (
                      <p className="text-xs text-slate-400 italic line-clamp-2 mb-3 border-t border-slate-100 pt-2">{template.notes_template}</p>
                    )}

                    <div className="flex items-center justify-between">
                      <span className="text-xs text-slate-400">Utilisé {template.usage_count} fois</span>
                      <button onClick={() => handleApplyTemplate(template)}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-gradient-to-r from-[#1e3a5f] to-[#2d5a8e] text-white text-xs font-semibold rounded-lg hover:opacity-90 transition-opacity">
                        <Zap size={12} /> Utiliser ce modèle
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── Tab: Bulk Import ───────────────────────────────────────────────── */}
        {activeTab === 'sessions' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="relative flex-1 min-w-48 max-w-sm">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input type="text" value={searchSessions} onChange={(e) => setSearchSessions(e.target.value)}
                  placeholder="Rechercher une session..."
                  className="w-full pl-9 pr-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] bg-white" />
              </div>
              <button onClick={loadSessions} className="flex items-center gap-1.5 px-3 py-2.5 border border-slate-200 bg-white text-slate-600 text-sm font-medium rounded-xl hover:bg-slate-50 transition-colors">
                <RefreshCw size={14} /> Actualiser
              </button>
            </div>

            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-3">
              <Info size={16} className="text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-emerald-800">Import en masse de candidats</p>
                <p className="text-xs text-emerald-700 mt-0.5">Sélectionnez une session ci-dessous pour importer plusieurs candidats en une seule opération via fichier CSV ou copier-coller.</p>
              </div>
            </div>

            {loadingSessions ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 size={28} className="animate-spin text-emerald-600" />
              </div>
            ) : filteredSessions.length === 0 ? (
              <div className="text-center py-16 bg-white rounded-2xl border border-slate-200">
                <Calendar size={40} className="mx-auto text-slate-300 mb-3" />
                <p className="text-slate-500 font-medium">Aucune session trouvée</p>
                <p className="text-sm text-slate-400 mt-1">Créez d'abord des sessions dans le planificateur d'examens</p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredSessions.map((session) => {
                  const belt = getBelt(session.target_belt_id);
                  const ageCat = getAgeCategory(session.age_category);
                  const statusColors: Record<SessionStatus, string> = {
                    planifié: 'bg-blue-100 text-blue-700',
                    en_cours: 'bg-amber-100 text-amber-700',
                    terminé: 'bg-green-100 text-green-700',
                    annulé: 'bg-red-100 text-red-700',
                  };
                  return (
                    <div key={session.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 flex items-center gap-4">
                      <div className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0 border-2"
                        style={{ backgroundColor: belt.hex, borderColor: belt.border }}>
                        <Award size={20} style={{ color: belt.text }} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-bold text-slate-800 text-sm">{session.title}</h3>
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusColors[session.status]}`}>
                            {session.status}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 mt-1 flex-wrap">
                          <span className="flex items-center gap-1 text-xs text-slate-500">
                            <Calendar size={11} /> {new Date(session.exam_date).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })}
                          </span>
                          {session.location && <span className="flex items-center gap-1 text-xs text-slate-500"><MapPin size={11} /> {session.location}</span>}
                          <span className="flex items-center gap-1 text-xs text-slate-500">
                            <Users size={11} /> {session.candidate_count ?? 0} / {session.max_candidates}
                          </span>
                          <BeltBadge beltId={session.target_belt_id} size="xs" />
                        </div>
                      </div>
                      <button
                        onClick={() => setBulkImportSession(session)}
                        disabled={session.status === 'terminé' || session.status === 'annulé'}
                        className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-emerald-600 to-emerald-800 text-white text-xs font-semibold rounded-xl hover:opacity-90 transition-opacity disabled:opacity-40 shrink-0"
                      >
                        <Upload size={14} /> Importer
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── Tab: Calendar Conflicts ────────────────────────────────────────── */}
        {activeTab === 'calendar' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <p className="text-sm text-slate-600">
                Détection automatique des conflits pour les <strong>{upcomingSessions.length}</strong> sessions à venir
              </p>
              <button
                onClick={loadAllConflicts}
                disabled={loadingConflicts}
                className="flex items-center gap-1.5 px-3 py-2.5 border border-slate-200 bg-white text-slate-600 text-sm font-medium rounded-xl hover:bg-slate-50 transition-colors"
              >
                <RefreshCw size={14} className={loadingConflicts ? 'animate-spin' : ''} /> Analyser tous les conflits
              </button>
            </div>

            {loadingConflicts ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 size={28} className="animate-spin text-[#1e3a5f]" />
              </div>
            ) : upcomingSessions.length === 0 ? (
              <div className="text-center py-16 bg-white rounded-2xl border border-slate-200">
                <Calendar size={40} className="mx-auto text-slate-300 mb-3" />
                <p className="text-slate-500 font-medium">Aucune session planifiée</p>
              </div>
            ) : (
              <div className="space-y-3">
                {upcomingSessions.map((session) => {
                  const sessionConflicts = conflicts[session.id] ?? [];
                  const unresolvedCount = sessionConflicts.filter((c) => !c.is_resolved).length;
                  const criticalCount = sessionConflicts.filter((c) => !c.is_resolved && c.severity === 'error').length;
                  const isExpanded = expandedConflicts.has(session.id);
                  const isRefreshing = refreshingConflicts.has(session.id);

                  return (
                    <div key={session.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                      <div className="flex items-center gap-4 p-5">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="font-bold text-slate-800 text-sm">{session.title}</h3>
                            <BeltBadge beltId={session.target_belt_id} size="xs" />
                          </div>
                          <div className="flex items-center gap-3 mt-1 flex-wrap">
                            <span className="flex items-center gap-1 text-xs text-slate-500">
                              <Calendar size={11} /> {new Date(session.exam_date).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}
                            </span>
                            {session.location && <span className="flex items-center gap-1 text-xs text-slate-500"><MapPin size={11} /> {session.location}</span>}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {criticalCount > 0 && (
                            <span className="flex items-center gap-1 px-2 py-1 bg-red-100 text-red-700 text-xs font-semibold rounded-lg">
                              <AlertCircle size={12} /> {criticalCount} critique{criticalCount > 1 ? 's' : ''}
                            </span>
                          )}
                          {unresolvedCount > 0 && criticalCount === 0 && (
                            <span className="flex items-center gap-1 px-2 py-1 bg-amber-100 text-amber-700 text-xs font-semibold rounded-lg">
                              <AlertTriangle size={12} /> {unresolvedCount} conflit{unresolvedCount > 1 ? 's' : ''}
                            </span>
                          )}
                          {unresolvedCount === 0 && sessionConflicts.length > 0 && (
                            <span className="flex items-center gap-1 px-2 py-1 bg-green-100 text-green-700 text-xs font-semibold rounded-lg">
                              <CheckCheck size={12} /> OK
                            </span>
                          )}
                          <button
                            onClick={() => detectConflicts(session.id)}
                            disabled={isRefreshing}
                            className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 text-slate-600 text-xs font-medium rounded-lg hover:bg-slate-50 transition-colors"
                          >
                            <Zap size={12} className={isRefreshing ? 'animate-pulse' : ''} />
                            {isRefreshing ? 'Analyse...' : 'Analyser'}
                          </button>
                          <button
                            onClick={() => toggleConflictExpand(session.id)}
                            className="flex items-center gap-1 px-2 py-1.5 text-slate-400 hover:text-slate-600 transition-colors"
                          >
                            {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                          </button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="px-5 pb-5 border-t border-slate-100 pt-4">
                          <ConflictsPanel
                            session={session}
                            conflicts={sessionConflicts}
                            onResolve={(id) => handleResolveConflict(id, session.id)}
                            onRefresh={() => detectConflicts(session.id)}
                            refreshing={isRefreshing}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modals */}
      {showTemplateForm && (
        <TemplateFormModal
          template={editingTemplate}
          onClose={() => { setShowTemplateForm(false); setEditingTemplate(null); }}
          onSave={() => { setShowTemplateForm(false); setEditingTemplate(null); loadTemplates(); }}
        />
      )}

      {bulkImportSession && (
        <BulkImportModal
          session={bulkImportSession}
          onClose={() => setBulkImportSession(null)}
          onImported={() => { loadSessions(); }}
        />
      )}
    </div>
  );
}
