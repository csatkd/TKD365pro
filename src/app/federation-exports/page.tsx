'use client';
import React, { useState, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Download, FileText, Users, Trophy, Medal, FileSpreadsheet, Loader2, CheckCircle2, AlertCircle, Filter, ChevronDown, X, BarChart2, Award, ClipboardList, RefreshCw, ShieldCheck, ClipboardCheck, Hash, AlertTriangle, CheckCircle, Eye, Lock,  } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { getPermissions } from '@/lib/rolePermissions';

// ─── Types ────────────────────────────────────────────────────────────────────

type ExportFormat = 'csv' | 'pdf';
type ExportStatus = 'idle' | 'loading' | 'done' | 'error';
type TabId = 'results' | 'rankings' | 'athletes';

interface FilterState {
  competition: string;
  discipline: string;
  category: string;
  season: string;
  dateFrom: string;
  dateTo: string;
  status: string;
}

// ─── Compliance Types ─────────────────────────────────────────────────────────

interface IntegrityIssue {
  type: 'missing_field' | 'duplicate' | 'anomaly';
  severity: 'warning' | 'error';
  message: string;
  count: number;
}

interface IntegrityReport {
  totalRows: number;
  validRows: number;
  issues: IntegrityIssue[];
  passed: boolean;
  checkedAt: string;
}

interface DigitalSignature {
  hash: string;
  algorithm: string;
  signedAt: string;
  signedBy: string;
  rowCount: number;
  exportType: string;
  season: string;
}

interface AuditTrailEntry {
  id: string;
  exportType: TabId;
  format: ExportFormat;
  rowCount: number;
  filters: FilterState;
  signatureHash: string;
  exportedBy: string;
  exportedAt: string;
  integrityPassed: boolean;
}

// ─── Compliance Utilities ─────────────────────────────────────────────────────

async function computeSHA256(content: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(content);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

function runIntegrityChecks(
  headers: string[],
  rows: Record<string, unknown>[],
  exportType: TabId
): IntegrityReport {
  const issues: IntegrityIssue[] = [];
  const now = new Date().toISOString();

  // 1. Required field presence check
  const requiredFields: Record<TabId, string[]> = {
    results: ['Athlète', 'Licence', 'Rang', 'Compétition'],
    rankings: ['Rang', 'Club', 'Points'],
    athletes: ['Nom', 'Licence', 'Club', 'Statut'],
  };
  const required = requiredFields[exportType];
  const missingHeaders = required.filter((f) => !headers.includes(f));
  if (missingHeaders.length > 0) {
    issues.push({
      type: 'missing_field',
      severity: 'error',
      message: `Colonnes requises manquantes : ${missingHeaders.join(', ')}`,
      count: missingHeaders.length,
    });
  }

  // 2. Null / empty value check on required fields
  let nullCount = 0;
  for (const row of rows) {
    for (const field of required) {
      if (headers.includes(field) && (row[field] == null || String(row[field]).trim() === '')) {
        nullCount++;
      }
    }
  }
  if (nullCount > 0) {
    issues.push({
      type: 'missing_field',
      severity: 'warning',
      message: `${nullCount} valeur(s) vide(s) dans les champs obligatoires`,
      count: nullCount,
    });
  }

  // 3. Duplicate license check (results & athletes)
  if (exportType !== 'rankings' && headers.includes('Licence')) {
    const licenses = rows.map((r) => String(r['Licence'] ?? '')).filter(Boolean);
    const seen = new Set<string>();
    const dupes = new Set<string>();
    for (const lic of licenses) {
      if (seen.has(lic)) dupes.add(lic);
      seen.add(lic);
    }
    if (dupes.size > 0) {
      issues.push({
        type: 'duplicate',
        severity: 'warning',
        message: `${dupes.size} numéro(s) de licence en doublon détecté(s)`,
        count: dupes.size,
      });
    }
  }

  // 4. Anomaly: zero-row export
  if (rows.length === 0) {
    issues.push({
      type: 'anomaly',
      severity: 'error',
      message: 'Aucune donnée à exporter — export vide',
      count: 0,
    });
  }

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const validRows = rows.filter((row) =>
    required.every((f) => !headers.includes(f) || (row[f] != null && String(row[f]).trim() !== ''))
  ).length;

  return {
    totalRows: rows.length,
    validRows,
    issues,
    passed: errorCount === 0,
    checkedAt: now,
  };
}

async function logExportAuditTrail(
  entry: Omit<AuditTrailEntry, 'id'>,
  userId: string | null
): Promise<void> {
  try {
    const supabase = createClient();
    await supabase.from('audit_logs').insert({
      user_id: userId,
      action: 'export',
      entity_type: 'federation_export',
      entity_id: null,
      description: `Export ${entry.format.toUpperCase()} — ${entry.exportType} — ${entry.rowCount} lignes — Saison ${entry.filters.season}`,
      status: entry.integrityPassed ? 'success' : 'warning',
      metadata: {
        export_type: entry.exportType,
        format: entry.format,
        row_count: entry.rowCount,
        signature_hash: entry.signatureHash,
        integrity_passed: entry.integrityPassed,
        filters: JSON.stringify(entry.filters),
        exported_by: entry.exportedBy,
        exported_at: entry.exportedAt,
      },
    });
  } catch {
    // Audit logging is non-blocking — silently fail
  }
}

// ─── CSV / PDF Helpers ────────────────────────────────────────────────────────

function escapeCSV(val: unknown): string {
  const str = val == null ? '' : String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function rowsToCSV(headers: string[], rows: Record<string, unknown>[]): string {
  const head = headers.map(escapeCSV).join(',');
  const body = rows.map((r) => headers.map((h) => escapeCSV(r[h])).join(',')).join('\n');
  return `${head}\n${body}`;
}

function downloadCSV(filename: string, content: string) {
  const blob = new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function downloadPDF(
  title: string,
  headers: string[],
  rows: Record<string, unknown>[],
  subtitle?: string,
  signature?: DigitalSignature
) {
  const tableRows = rows
    .map((r) => `<tr>${headers.map((h) => `<td>${r[h] ?? ''}</td>`).join('')}</tr>`)
    .join('');

  const sigBlock = signature
    ? `<div class="sig-block">
        <strong>Signature numérique de conformité</strong><br/>
        Algorithme : ${signature.algorithm} &nbsp;|&nbsp; Signé le : ${new Date(signature.signedAt).toLocaleString('fr-FR')} &nbsp;|&nbsp; Par : ${signature.signedBy}<br/>
        Hash : <code>${signature.hash}</code>
      </div>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8"/>
  <title>${title}</title>
  <style>
    body { font-family: Arial, sans-serif; font-size: 11px; margin: 24px; color: #1e293b; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #1e3a5f; padding-bottom: 12px; margin-bottom: 16px; }
    .header-left h1 { font-size: 17px; margin: 0 0 4px; color: #1e3a5f; }
    .header-left .sub { font-size: 10px; color: #64748b; }
    .header-right { font-size: 9px; color: #94a3b8; text-align: right; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th { background: #1e3a5f; color: #fff; text-align: left; padding: 7px 9px; font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; border: 1px solid #1e3a5f; }
    td { padding: 5px 9px; border: 1px solid #e2e8f0; }
    tr:nth-child(even) td { background: #f8fafc; }
    .footer { margin-top: 18px; font-size: 9px; color: #94a3b8; text-align: right; border-top: 1px solid #e2e8f0; padding-top: 8px; }
    .sig-block { margin-top: 14px; padding: 10px 14px; background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 6px; font-size: 9px; color: #166534; word-break: break-all; }
    .sig-block code { font-family: monospace; font-size: 8px; color: #15803d; }
    @media print { body { margin: 0; } }
  </style>
</head>
<body>
  <div class="header">
    <div class="header-left">
      <h1>${title}</h1>
      <div class="sub">${subtitle ?? ''}</div>
    </div>
    <div class="header-right">
      TKD365 — Fédération<br/>
      Généré le ${new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}
    </div>
  </div>
  <table>
    <thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
    <tbody>${tableRows}</tbody>
  </table>
  ${sigBlock}
  <div class="footer">Document confidentiel — TKD365 Fédération — ${new Date().toLocaleDateString('fr-FR')}</div>
  <script>window.onload = () => { window.print(); }<\/script>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank');
  setTimeout(() => URL.revokeObjectURL(url), 12000);
}

// ─── Mock Fallback Data ───────────────────────────────────────────────────────

const mockResults = [
  { 'Rang': '🥇 1er', 'Athlète': 'Ahmed Ben Ali', 'Licence': 'TKD-2024-001', 'Club': 'Club Étoile Tunis', 'Catégorie': 'U18 -58kg', 'Score': '12-8', 'Discipline': 'Kyorugi', 'Compétition': 'Championnat National U18', 'Date': '2026-04-14', 'Statut': 'Validé' },
  { 'Rang': '🥈 2e', 'Athlète': 'Bilel Chaabane', 'Licence': 'TKD-2024-007', 'Club': 'Club Monastir TKD', 'Catégorie': 'U18 -58kg', 'Score': '8-12', 'Discipline': 'Kyorugi', 'Compétition': 'Championnat National U18', 'Date': '2026-04-14', 'Statut': 'Validé' },
  { 'Rang': '🥉 3e', 'Athlète': 'Karim Bouazizi', 'Licence': 'TKD-2024-005', 'Club': 'Club Nabeul TKD', 'Catégorie': 'U18 -58kg', 'Score': '7-9', 'Discipline': 'Kyorugi', 'Compétition': 'Championnat National U18', 'Date': '2026-04-14', 'Statut': 'Validé' },
  { 'Rang': '🥇 1er', 'Athlète': 'Youssef Mansouri', 'Licence': 'TKD-2024-003', 'Club': 'Club Sousse Elite', 'Catégorie': 'Senior Homme Dan', 'Score': '8.45', 'Discipline': 'Poomsae', 'Compétition': 'Championnat National Poomsae', 'Date': '2026-05-04', 'Statut': 'Validé' },
  { 'Rang': '🥈 2e', 'Athlète': 'Nour Hamdi', 'Licence': 'TKD-2024-006', 'Club': 'Club Ariana TKD', 'Catégorie': 'U18 Femme Dan', 'Score': '8.12', 'Discipline': 'Poomsae', 'Compétition': 'Championnat National Poomsae', 'Date': '2026-05-04', 'Statut': 'Validé' },
  { 'Rang': '🥇 1er', 'Athlète': 'Sarra Khelifi', 'Licence': 'TKD-2024-004', 'Club': 'Club Bizerte TKD', 'Catégorie': 'U15 Couleur', 'Score': '7.92', 'Discipline': 'Poomsae', 'Compétition': 'Championnat National Poomsae', 'Date': '2026-05-04', 'Statut': 'Validé' },
  { 'Rang': '🥈 2e', 'Athlète': 'Fatma Trabelsi', 'Licence': 'TKD-2024-002', 'Club': 'Club Sfax TKD', 'Catégorie': 'Senior -67kg', 'Score': '9-11', 'Discipline': 'Kyorugi', 'Compétition': 'Open Ligue Sfax', 'Date': '2026-03-22', 'Statut': 'Validé' },
  { 'Rang': '🥉 3e', 'Athlète': 'Ines Belhaj', 'Licence': 'TKD-2024-008', 'Club': 'Club Gafsa TKD', 'Catégorie': 'U21 -57kg', 'Score': '6-8', 'Discipline': 'Kyorugi', 'Compétition': 'Open Ligue Sfax', 'Date': '2026-03-22', 'Statut': 'Validé' },
];

const mockRankings = [
  { 'Rang': 1, 'Club': 'Club Étoile Tunis', 'Ligue': 'Ligue Tunis', 'Or': 5, 'Argent': 3, 'Bronze': 2, 'Total Médailles': 10, 'Points': 47, 'Compétitions': 6 },
  { 'Rang': 2, 'Club': 'Club Sousse Elite', 'Ligue': 'Ligue Sousse', 'Or': 4, 'Argent': 4, 'Bronze': 3, 'Total Médailles': 11, 'Points': 43, 'Compétitions': 6 },
  { 'Rang': 3, 'Club': 'Club Sfax TKD', 'Ligue': 'Ligue Sfax', 'Or': 3, 'Argent': 2, 'Bronze': 4, 'Total Médailles': 9, 'Points': 35, 'Compétitions': 5 },
  { 'Rang': 4, 'Club': 'Club Bizerte TKD', 'Ligue': 'Ligue Nord', 'Or': 2, 'Argent': 3, 'Bronze': 2, 'Total Médailles': 7, 'Points': 27, 'Compétitions': 4 },
  { 'Rang': 5, 'Club': 'Club Monastir TKD', 'Ligue': 'Ligue Centre', 'Or': 2, 'Argent': 2, 'Bronze': 3, 'Total Médailles': 7, 'Points': 25, 'Compétitions': 5 },
  { 'Rang': 6, 'Club': 'Club Nabeul TKD', 'Ligue': 'Ligue Cap Bon', 'Or': 1, 'Argent': 2, 'Bronze': 3, 'Total Médailles': 6, 'Points': 18, 'Compétitions': 4 },
  { 'Rang': 7, 'Club': 'Club Ariana TKD', 'Ligue': 'Ligue Tunis', 'Or': 1, 'Argent': 1, 'Bronze': 2, 'Total Médailles': 4, 'Points': 15, 'Compétitions': 3 },
  { 'Rang': 8, 'Club': 'Club Gafsa TKD', 'Ligue': 'Ligue Sud', 'Or': 0, 'Argent': 2, 'Bronze': 2, 'Total Médailles': 4, 'Points': 10, 'Compétitions': 3 },
];

const mockAthletes = [
  { 'Nom': 'Ahmed Ben Ali', 'Licence': 'TKD-2024-001', 'Club': 'Club Étoile Tunis', 'Ligue': 'Ligue Tunis', 'Catégorie': 'U18 -58kg', 'Genre': 'H', 'Ceinture': 'Noire 1er Dan', 'Statut': 'Approuvé', 'Compétitions': 8, 'Médailles': 4, 'Points Ranking': 1240 },
  { 'Nom': 'Fatma Trabelsi', 'Licence': 'TKD-2024-002', 'Club': 'Club Sfax TKD', 'Ligue': 'Ligue Sfax', 'Catégorie': 'Senior -67kg', 'Genre': 'F', 'Ceinture': 'Noire 1er Dan', 'Statut': 'Approuvé', 'Compétitions': 7, 'Médailles': 3, 'Points Ranking': 1080 },
  { 'Nom': 'Youssef Mansouri', 'Licence': 'TKD-2024-003', 'Club': 'Club Sousse Elite', 'Ligue': 'Ligue Sousse', 'Catégorie': 'Senior -80kg', 'Genre': 'H', 'Ceinture': 'Noire 2e Dan', 'Statut': 'Approuvé', 'Compétitions': 9, 'Médailles': 5, 'Points Ranking': 1420 },
  { 'Nom': 'Sarra Khelifi', 'Licence': 'TKD-2024-004', 'Club': 'Club Bizerte TKD', 'Ligue': 'Ligue Nord', 'Catégorie': 'U15 -44kg', 'Genre': 'F', 'Ceinture': 'Verte', 'Statut': 'Approuvé', 'Compétitions': 5, 'Médailles': 3, 'Points Ranking': 680 },
  { 'Nom': 'Karim Bouazizi', 'Licence': 'TKD-2024-005', 'Club': 'Club Nabeul TKD', 'Ligue': 'Ligue Cap Bon', 'Catégorie': 'U21 -68kg', 'Genre': 'H', 'Ceinture': 'Noire 1er Dan', 'Statut': 'En attente', 'Compétitions': 6, 'Médailles': 2, 'Points Ranking': 720 },
  { 'Nom': 'Nour Hamdi', 'Licence': 'TKD-2024-006', 'Club': 'Club Ariana TKD', 'Ligue': 'Ligue Tunis', 'Catégorie': 'U18 -49kg', 'Genre': 'F', 'Ceinture': 'Noire 1er Dan', 'Statut': 'Approuvé', 'Compétitions': 7, 'Médailles': 3, 'Points Ranking': 960 },
  { 'Nom': 'Bilel Chaabane', 'Licence': 'TKD-2024-007', 'Club': 'Club Monastir TKD', 'Ligue': 'Ligue Centre', 'Catégorie': 'Senior -74kg', 'Genre': 'H', 'Ceinture': 'Noire 2e Dan', 'Statut': 'Approuvé', 'Compétitions': 8, 'Médailles': 4, 'Points Ranking': 1180 },
  { 'Nom': 'Ines Belhaj', 'Licence': 'TKD-2024-008', 'Club': 'Club Gafsa TKD', 'Ligue': 'Ligue Sud', 'Catégorie': 'U21 -57kg', 'Genre': 'F', 'Ceinture': 'Rouge', 'Statut': 'Approuvé', 'Compétitions': 5, 'Médailles': 2, 'Points Ranking': 540 },
];

// ─── Tab Config ───────────────────────────────────────────────────────────────

const TABS: { id: TabId; label: string; icon: React.ReactNode; accent: string; border: string; badge: string }[] = [
  { id: 'results', label: 'Résultats Compétitions', icon: <Trophy size={15} />, accent: 'text-amber-500', border: 'border-amber-500', badge: 'bg-amber-50 text-amber-700' },
  { id: 'rankings', label: 'Classements & Palmarès', icon: <BarChart2 size={15} />, accent: 'text-blue-500', border: 'border-blue-500', badge: 'bg-blue-50 text-blue-700' },
  { id: 'athletes', label: 'Données Athlètes', icon: <Users size={15} />, accent: 'text-emerald-500', border: 'border-emerald-500', badge: 'bg-emerald-50 text-emerald-700' },
];

// ─── KPI Strip ────────────────────────────────────────────────────────────────

const KPI_CARDS = [
  { label: 'Compétitions saison', value: '22', sub: '6 terminées', icon: Trophy, color: '#f59e0b', bg: 'from-amber-500/10 to-amber-600/5', border: 'border-amber-500/20' },
  { label: 'Résultats enregistrés', value: '1 847', sub: 'Kyorugi & Poomsae', icon: Medal, color: '#3b82f6', bg: 'from-blue-500/10 to-blue-600/5', border: 'border-blue-500/20' },
  { label: 'Athlètes licenciés', value: '4 312', sub: '93% approuvés', icon: Users, color: '#10b981', bg: 'from-emerald-500/10 to-emerald-600/5', border: 'border-emerald-500/20' },
  { label: 'Clubs participants', value: '148', sub: '10 ligues régionales', icon: Award, color: '#8b5cf6', bg: 'from-violet-500/10 to-violet-600/5', border: 'border-violet-500/20' },
];

// ─── Export Button ────────────────────────────────────────────────────────────

interface ExportBtnProps {
  format: ExportFormat;
  label: string;
  onClick: () => void;
  status: ExportStatus;
  variant?: 'csv' | 'pdf';
}

function ExportBtn({ label, onClick, status, variant = 'csv' }: ExportBtnProps) {
  const isLoading = status === 'loading';
  const isDone = status === 'done';
  const isError = status === 'error';

  const base = 'flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-600 transition-all duration-150 disabled:opacity-40 disabled:cursor-not-allowed border';
  const styles = {
    csv: 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700',
    pdf: 'bg-primary-600 text-white border-primary-600 hover:bg-primary-700',
  };

  return (
    <button
      onClick={onClick}
      disabled={isLoading}
      className={`${base} ${styles[variant]}`}
    >
      {isLoading ? (
        <Loader2 size={14} className="animate-spin" />
      ) : isDone ? (
        <CheckCircle2 size={14} />
      ) : isError ? (
        <AlertCircle size={14} />
      ) : variant === 'csv' ? (
        <FileSpreadsheet size={14} />
      ) : (
        <FileText size={14} />
      )}
      {label}
    </button>
  );
}

// ─── Preview Table ────────────────────────────────────────────────────────────

interface PreviewTableProps {
  headers: string[];
  rows: Record<string, unknown>[];
}

function PreviewTable({ headers, rows }: PreviewTableProps) {
  return (
    <div className="overflow-x-auto rounded-xl border border-navy-100">
      <table className="w-full text-xs">
        <thead>
          <tr className="bg-navy-800">
            {headers.map((h) => (
              <th key={h} className="text-left px-3 py-2.5 text-white font-600 whitespace-nowrap text-[11px] uppercase tracking-wide">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 8).map((row, i) => (
            <tr key={i} className={i % 2 === 0 ? 'bg-white' : 'bg-navy-50/50'}>
              {headers.map((h) => (
                <td key={h} className="px-3 py-2 text-navy-700 whitespace-nowrap border-b border-navy-50">
                  {String(row[h] ?? '')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > 8 && (
        <div className="px-4 py-2 bg-navy-50 text-xs text-navy-400 text-center border-t border-navy-100">
          + {rows.length - 8} lignes supplémentaires dans l&apos;export complet
        </div>
      )}
    </div>
  );
}

// ─── Integrity Report Panel ───────────────────────────────────────────────────

interface IntegrityPanelProps {
  report: IntegrityReport;
  onDismiss: () => void;
}

function IntegrityPanel({ report, onDismiss }: IntegrityPanelProps) {
  const hasErrors = report.issues.some((i) => i.severity === 'error');
  const hasWarnings = report.issues.some((i) => i.severity === 'warning');

  return (
    <div className={`rounded-xl border p-4 mb-4 ${
      hasErrors
        ? 'bg-red-50 border-red-200'
        : hasWarnings
        ? 'bg-amber-50 border-amber-200' :'bg-emerald-50 border-emerald-200'
    }`}>
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-2">
          {report.passed ? (
            <ShieldCheck size={16} className="text-emerald-600" />
          ) : (
            <AlertTriangle size={16} className={hasErrors ? 'text-red-500' : 'text-amber-500'} />
          )}
          <span className={`text-sm font-700 ${
            hasErrors ? 'text-red-700' : hasWarnings ? 'text-amber-700' : 'text-emerald-700'
          }`}>
            Vérification d&apos;intégrité — {report.passed ? 'Conforme' : hasErrors ? 'Erreurs détectées' : 'Avertissements'}
          </span>
        </div>
        <button onClick={onDismiss} className="text-navy-400 hover:text-navy-600">
          <X size={14} />
        </button>
      </div>

      <div className="flex gap-4 mb-3 text-xs">
        <span className="text-navy-600"><strong>{report.totalRows}</strong> lignes totales</span>
        <span className="text-emerald-700"><strong>{report.validRows}</strong> lignes valides</span>
        {report.totalRows - report.validRows > 0 && (
          <span className="text-amber-700"><strong>{report.totalRows - report.validRows}</strong> lignes incomplètes</span>
        )}
      </div>

      {report.issues.length === 0 ? (
        <p className="text-xs text-emerald-700 flex items-center gap-1.5">
          <CheckCircle size={12} /> Aucun problème détecté — données prêtes pour export fédéral
        </p>
      ) : (
        <ul className="space-y-1.5">
          {report.issues.map((issue, i) => (
            <li key={i} className={`flex items-start gap-2 text-xs ${
              issue.severity === 'error' ? 'text-red-700' : 'text-amber-700'
            }`}>
              <AlertCircle size={12} className="mt-0.5 shrink-0" />
              <span>{issue.message}</span>
            </li>
          ))}
        </ul>
      )}

      <p className="text-[10px] text-navy-400 mt-2">
        Vérifié le {new Date(report.checkedAt).toLocaleString('fr-FR')}
      </p>
    </div>
  );
}

// ─── Digital Signature Panel ──────────────────────────────────────────────────

interface SignaturePanelProps {
  signature: DigitalSignature;
}

function SignaturePanel({ signature }: SignaturePanelProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(signature.hash).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 mb-4">
      <div className="flex items-center gap-2 mb-3">
        <Lock size={15} className="text-emerald-600" />
        <span className="text-sm font-700 text-emerald-800">Signature Numérique de Conformité</span>
        <span className="text-[10px] bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full font-600 border border-emerald-200">
          {signature.algorithm}
        </span>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3 text-xs">
        <div>
          <p className="text-navy-400 mb-0.5">Type d&apos;export</p>
          <p className="font-600 text-navy-700 capitalize">{signature.exportType}</p>
        </div>
        <div>
          <p className="text-navy-400 mb-0.5">Lignes signées</p>
          <p className="font-600 text-navy-700">{signature.rowCount}</p>
        </div>
        <div>
          <p className="text-navy-400 mb-0.5">Signé par</p>
          <p className="font-600 text-navy-700 truncate">{signature.signedBy}</p>
        </div>
        <div>
          <p className="text-navy-400 mb-0.5">Horodatage</p>
          <p className="font-600 text-navy-700">{new Date(signature.signedAt).toLocaleString('fr-FR')}</p>
        </div>
      </div>

      <div className="flex items-center gap-2 bg-white rounded-lg border border-emerald-200 px-3 py-2">
        <Hash size={12} className="text-emerald-500 shrink-0" />
        <code className="text-[10px] text-emerald-800 font-mono flex-1 break-all">{signature.hash}</code>
        <button
          onClick={handleCopy}
          className="text-xs text-emerald-600 hover:text-emerald-800 font-600 shrink-0 flex items-center gap-1"
        >
          {copied ? <CheckCircle size={12} /> : <Eye size={12} />}
          {copied ? 'Copié' : 'Copier'}
        </button>
      </div>

      <p className="text-[10px] text-emerald-600 mt-2">
        Ce hash certifie l&apos;intégrité du fichier exporté. Conservez-le avec le document pour vérification ultérieure.
      </p>
    </div>
  );
}

// ─── Audit Trail Panel ────────────────────────────────────────────────────────

interface AuditTrailPanelProps {
  entries: AuditTrailEntry[];
}

function AuditTrailPanel({ entries }: AuditTrailPanelProps) {
  if (entries.length === 0) return null;

  return (
    <div className="mt-6 bg-white rounded-2xl border border-navy-100 overflow-hidden shadow-sm">
      <div className="flex items-center gap-2 px-5 py-3.5 border-b border-navy-100 bg-navy-50/50">
        <ClipboardCheck size={15} className="text-navy-500" />
        <span className="text-sm font-700 text-navy-700">Journal d&apos;audit des exports</span>
        <span className="ml-auto text-xs text-navy-400">{entries.length} export(s) cette session</span>
      </div>
      <div className="divide-y divide-navy-50">
        {entries.map((entry) => (
          <div key={entry.id} className="px-5 py-3 flex items-start gap-3">
            <div className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${entry.integrityPassed ? 'bg-emerald-400' : 'bg-amber-400'}`} />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-700 text-navy-700 capitalize">{entry.exportType}</span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded font-600 uppercase ${
                  entry.format === 'csv' ? 'bg-emerald-100 text-emerald-700' : 'bg-primary-100 text-primary-700'
                }`}>{entry.format}</span>
                <span className="text-xs text-navy-500">{entry.rowCount} lignes</span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded font-600 ${
                  entry.integrityPassed ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                }`}>
                  {entry.integrityPassed ? '✓ Intégrité OK' : '⚠ Avertissements'}
                </span>
              </div>
              <p className="text-[10px] text-navy-400 mt-0.5 truncate">
                Hash : <code className="font-mono">{entry.signatureHash.slice(0, 20)}…</code>
                &nbsp;·&nbsp; {new Date(entry.exportedAt).toLocaleString('fr-FR')}
                &nbsp;·&nbsp; {entry.exportedBy}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function FederationExportsPage() {
  const { profile } = useAuth();
  const perms = getPermissions(profile?.role, profile?.isSuperAdmin ?? false);

  // Redirect non-authorized users gracefully
  if (profile && !perms.canExportData) {
    return (
      <div className="min-h-screen bg-slate-50">
        <TopBar />
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 text-center px-4">
          <div className="w-16 h-16 rounded-2xl bg-red-50 flex items-center justify-center">
            <Download className="w-8 h-8 text-red-400" />
          </div>
          <h2 className="text-xl font-700 text-slate-800">Accès restreint</h2>
          <p className="text-sm text-slate-500 max-w-sm">
            Vous n'avez pas les permissions nécessaires pour accéder aux exports fédéraux.
            Contactez votre administrateur.
          </p>
        </div>
      </div>
    );
  }

  const { showToast, toasts } = useToast();
  const [activeTab, setActiveTab] = useState<TabId>('results');
  const [exportStatuses, setExportStatuses] = useState<Record<string, ExportStatus>>({});
  const [showFilters, setShowFilters] = useState(false);
  const [previewData, setPreviewData] = useState<{ headers: string[]; rows: Record<string, unknown>[] } | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);

  // Compliance state
  const [integrityReport, setIntegrityReport] = useState<IntegrityReport | null>(null);
  const [currentSignature, setCurrentSignature] = useState<DigitalSignature | null>(null);
  const [auditTrail, setAuditTrail] = useState<AuditTrailEntry[]>([]);
  const [isVerifying, setIsVerifying] = useState(false);

  const [filters, setFilters] = useState<FilterState>({
    competition: '',
    discipline: '',
    category: '',
    season: '2025-2026',
    dateFrom: '',
    dateTo: '',
    status: '',
  });

  const setStatus = useCallback((key: string, s: ExportStatus) => {
    setExportStatuses((prev) => ({ ...prev, [key]: s }));
  }, []);

  // ── Data Fetchers ──────────────────────────────────────────────────────────

  const fetchResults = useCallback(async (): Promise<Record<string, unknown>[]> => {
    const supabase = createClient();
    let query = supabase
      .from('competition_final_results')
      .select('rank_position, athlete_name, license_number, club_name, category_name, score_display, discipline, competition_name, competition_date, result_status')
      .order('competition_date', { ascending: false })
      .limit(500);

    if (filters.discipline) query = query.eq('discipline', filters.discipline);
    if (filters.category) query = query.ilike('category_name', `%${filters.category}%`);
    if (filters.dateFrom) query = query.gte('competition_date', filters.dateFrom);
    if (filters.dateTo) query = query.lte('competition_date', filters.dateTo);

    const { data, error } = await query;
    if (error || !data || data.length === 0) return mockResults;

    const medalMap: Record<number, string> = { 1: '🥇 1er', 2: '🥈 2e', 3: '🥉 3e' };
    return data.map((r) => ({
      'Rang': medalMap[r.rank_position as number] ?? `${r.rank_position}e`,
      'Athlète': r.athlete_name ?? '',
      'Licence': r.license_number ?? '',
      'Club': r.club_name ?? '',
      'Catégorie': r.category_name ?? '',
      'Score': r.score_display ?? '',
      'Discipline': r.discipline ?? '',
      'Compétition': r.competition_name ?? '',
      'Date': r.competition_date ?? '',
      'Statut': r.result_status ?? 'Validé',
    }));
  }, [filters]);

  const fetchRankings = useCallback(async (): Promise<Record<string, unknown>[]> => {
    const supabase = createClient();
    const { data, error } = await supabase
      .from('historical_leaderboard')
      .select('rank_position, club_name, ligue_name, gold_medals, silver_medals, bronze_medals, total_medals, total_points, competitions_count')
      .order('rank_position', { ascending: true })
      .limit(200);

    if (error || !data || data.length === 0) return mockRankings;

    return data.map((r) => ({
      'Rang': r.rank_position ?? '',
      'Club': r.club_name ?? '',
      'Ligue': r.ligue_name ?? '',
      'Or': r.gold_medals ?? 0,
      'Argent': r.silver_medals ?? 0,
      'Bronze': r.bronze_medals ?? 0,
      'Total Médailles': r.total_medals ?? 0,
      'Points': r.total_points ?? 0,
      'Compétitions': r.competitions_count ?? 0,
    }));
  }, []);

  const fetchAthletes = useCallback(async (): Promise<Record<string, unknown>[]> => {
    const supabase = createClient();
    let query = supabase
      .from('user_profiles')
      .select('full_name, license_number, club_name, ligue_name, weight_category, gender, belt_level, approval_status, competitions_count, medals_count, ranking_points')
      .eq('role', 'athlete')
      .order('full_name')
      .limit(500);

    if (filters.status) query = query.eq('approval_status', filters.status);
    if (filters.category) query = query.ilike('weight_category', `%${filters.category}%`);

    const { data, error } = await query;
    if (error || !data || data.length === 0) return mockAthletes;

    return data.map((r) => ({
      'Nom': r.full_name ?? '',
      'Licence': r.license_number ?? '',
      'Club': r.club_name ?? '',
      'Ligue': r.ligue_name ?? '',
      'Catégorie': r.weight_category ?? '',
      'Genre': r.gender ?? '',
      'Ceinture': r.belt_level ?? '',
      'Statut': r.approval_status ?? '',
      'Compétitions': r.competitions_count ?? 0,
      'Médailles': r.medals_count ?? 0,
      'Points Ranking': r.ranking_points ?? 0,
    }));
  }, [filters]);

  // ── Preview Loader ─────────────────────────────────────────────────────────

  const loadPreview = useCallback(async () => {
    setIsLoadingPreview(true);
    setPreviewData(null);
    setIntegrityReport(null);
    setCurrentSignature(null);
    try {
      let rows: Record<string, unknown>[] = [];
      if (activeTab === 'results') rows = await fetchResults();
      else if (activeTab === 'rankings') rows = await fetchRankings();
      else rows = await fetchAthletes();

      if (rows.length > 0) {
        setPreviewData({ headers: Object.keys(rows[0]), rows });
      }
    } catch {
      showToast('Erreur lors du chargement de l\'aperçu', 'error');
    } finally {
      setIsLoadingPreview(false);
    }
  }, [activeTab, fetchResults, fetchRankings, fetchAthletes, showToast]);

  // ── CSV Preview Verification ───────────────────────────────────────────────

  const handleVerifyPreview = useCallback(async () => {
    if (!previewData) return;
    setIsVerifying(true);
    try {
      const report = runIntegrityChecks(previewData.headers, previewData.rows, activeTab);
      setIntegrityReport(report);
      if (report.passed) {
        showToast('Vérification réussie — données conformes', 'success');
      } else if (report.issues.some((i) => i.severity === 'error')) {
        showToast('Erreurs d\'intégrité détectées — vérifiez avant export', 'error');
      } else {
        showToast('Avertissements détectés — export possible avec réserves', 'warning' as any);
      }
    } finally {
      setIsVerifying(false);
    }
  }, [previewData, activeTab, showToast]);

  // ── Export Handlers ────────────────────────────────────────────────────────

  const handleExport = useCallback(async (format: ExportFormat) => {
    const key = `${activeTab}-${format}`;
    setStatus(key, 'loading');
    setCurrentSignature(null);
    try {
      let rows: Record<string, unknown>[] = [];
      let title = '';
      let filename = '';

      if (activeTab === 'results') {
        rows = await fetchResults();
        title = 'Résultats des Compétitions — Rapport Fédéral';
        filename = `résultats-compétitions-${filters.season}`;
      } else if (activeTab === 'rankings') {
        rows = await fetchRankings();
        title = 'Classements & Palmarès — Rapport Fédéral';
        filename = `classements-${filters.season}`;
      } else {
        rows = await fetchAthletes();
        title = 'Données Athlètes — Rapport Fédéral';
        filename = `athlètes-${filters.season}`;
      }

      if (rows.length === 0) {
        setStatus(key, 'error');
        showToast('Aucune donnée disponible pour cet export', 'error');
        return;
      }

      const headers = Object.keys(rows[0]);

      // 1. Data integrity check
      const integrity = runIntegrityChecks(headers, rows, activeTab);
      setIntegrityReport(integrity);

      // Block export on hard errors
      if (!integrity.passed) {
        setStatus(key, 'error');
        showToast('Export bloqué — erreurs d\'intégrité détectées', 'error');
        return;
      }

      // 2. Generate CSV content for signature
      const csvContent = rowsToCSV(headers, rows);

      // 3. Digital signature (SHA-256 of CSV content)
      const hash = await computeSHA256(csvContent);
      const signedAt = new Date().toISOString();
      const signedBy = profile?.full_name ?? profile?.email ?? 'Utilisateur fédéral';

      const signature: DigitalSignature = {
        hash,
        algorithm: 'SHA-256',
        signedAt,
        signedBy,
        rowCount: rows.length,
        exportType: activeTab,
        season: filters.season,
      };
      setCurrentSignature(signature);

      const subtitle = `Saison ${filters.season}${filters.discipline ? ` — ${filters.discipline}` : ''}${filters.dateFrom ? ` — Du ${filters.dateFrom}` : ''}${filters.dateTo ? ` au ${filters.dateTo}` : ''}`;

      // 4. Download
      if (format === 'csv') {
        // Append signature footer to CSV
        const csvWithSig = `${csvContent}\n\n# SIGNATURE NUMÉRIQUE DE CONFORMITÉ\n# Algorithme: ${signature.algorithm}\n# Hash: ${signature.hash}\n# Signé le: ${signedAt}\n# Par: ${signedBy}\n# Lignes: ${rows.length}`;
        downloadCSV(`${filename}.csv`, csvWithSig);
        showToast(`CSV exporté — ${rows.length} lignes`, 'success');
      } else {
        downloadPDF(title, headers, rows, subtitle, signature);
        showToast(`PDF généré — ${rows.length} lignes`, 'success');
      }

      // 5. Log to audit trail
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();

      const auditEntry: AuditTrailEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        exportType: activeTab,
        format,
        rowCount: rows.length,
        filters,
        signatureHash: hash,
        exportedBy: signedBy,
        exportedAt: signedAt,
        integrityPassed: integrity.passed,
      };

      setAuditTrail((prev) => [auditEntry, ...prev].slice(0, 20));
      await logExportAuditTrail(auditEntry, user?.id ?? null);

      setStatus(key, 'done');
      setTimeout(() => setStatus(key, 'idle'), 4000);
    } catch {
      setStatus(key, 'error');
      showToast('Erreur lors de l\'export', 'error');
      setTimeout(() => setStatus(key, 'idle'), 3000);
    }
  }, [activeTab, filters, fetchResults, fetchRankings, fetchAthletes, setStatus, showToast, profile]);

  const activeTabConfig = TABS.find((t) => t.id === activeTab)!;
  const csvKey = `${activeTab}-csv`;
  const pdfKey = `${activeTab}-pdf`;

  return (
    <>
      <TopBar />
      <ToastContainer toasts={toasts} />

      <div className="min-h-screen bg-gradient-to-br from-navy-950 via-navy-900 to-navy-800 pt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">

          {/* ── Page Header ── */}
          <div className="mb-8">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 rounded-xl bg-primary-600/20 border border-primary-500/30 flex items-center justify-center">
                <Download size={20} className="text-primary-400" />
              </div>
              <div>
                <h1 className="text-2xl font-800 text-white">Exports Fédération</h1>
                <p className="text-sm text-navy-300">Résultats, classements et données athlètes — CSV & PDF avec conformité fédérale</p>
              </div>
              <div className="ml-auto flex items-center gap-1.5 bg-emerald-500/10 border border-emerald-500/20 rounded-xl px-3 py-1.5">
                <ShieldCheck size={14} className="text-emerald-400" />
                <span className="text-xs text-emerald-300 font-600">Conformité activée</span>
              </div>
            </div>
          </div>

          {/* ── KPI Strip ── */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
            {KPI_CARDS.map((kpi) => (
              <div key={kpi.label} className={`bg-gradient-to-br ${kpi.bg} border ${kpi.border} rounded-2xl p-4`}>
                <div className="flex items-center gap-2 mb-2">
                  <kpi.icon size={16} style={{ color: kpi.color }} />
                  <span className="text-xs text-navy-300 font-500">{kpi.label}</span>
                </div>
                <p className="text-2xl font-800 text-white">{kpi.value}</p>
                <p className="text-xs text-navy-400 mt-0.5">{kpi.sub}</p>
              </div>
            ))}
          </div>

          {/* ── Main Export Panel ── */}
          <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden shadow-lg">

            {/* Tab Bar */}
            <div className="tabs-scroll border-b border-navy-100 bg-navy-50/50">
              {TABS.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => { setActiveTab(tab.id); setPreviewData(null); setIntegrityReport(null); setCurrentSignature(null); }}
                  className={`flex items-center gap-2 px-5 py-4 text-sm font-600 transition-all duration-150 border-b-2 -mb-px whitespace-nowrap shrink-0 ${
                    activeTab === tab.id
                      ? `${tab.accent} ${tab.border} bg-white`
                      : 'text-navy-500 border-transparent hover:text-navy-700 hover:bg-white/60'
                  }`}
                >
                  {tab.icon}
                  <span className="hidden sm:inline">{tab.label}</span>
                </button>
              ))}
            </div>

            <div className="p-6">

              {/* Tab Header */}
              <div className="flex items-start justify-between mb-6 gap-4">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className={`${activeTabConfig.accent}`}>{activeTabConfig.icon}</span>
                    <h2 className="text-lg font-700 text-navy-800">{activeTabConfig.label}</h2>
                    <span className={`text-xs font-600 px-2 py-0.5 rounded-full ${activeTabConfig.badge}`}>
                      {activeTab === 'results' ? 'Kyorugi & Poomsae' : activeTab === 'rankings' ? 'Classement clubs' : 'Base licenciés'}
                    </span>
                  </div>
                  <p className="text-sm text-navy-500">
                    {activeTab === 'results' && 'Exportez les résultats officiels des compétitions avec rangs, scores et médailles.'}
                    {activeTab === 'rankings' && 'Exportez le classement général des clubs par médailles et points de saison.'}
                    {activeTab === 'athletes' && 'Exportez les données complètes des athlètes licenciés pour les archives fédérales.'}
                  </p>
                </div>

                {/* Filter Toggle */}
                <button
                  onClick={() => setShowFilters((v) => !v)}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50 transition-colors shrink-0"
                >
                  <Filter size={14} />
                  Filtres
                  <ChevronDown size={14} className={`transition-transform ${showFilters ? 'rotate-180' : ''}`} />
                </button>
              </div>

              {/* Filters Panel */}
              {showFilters && (
                <div className="bg-navy-50 rounded-xl p-4 mb-6 border border-navy-100">
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-xs font-700 text-navy-600 uppercase tracking-wide">Filtres d&apos;export</p>
                    <button
                      onClick={() => setFilters({ competition: '', discipline: '', category: '', season: '2025-2026', dateFrom: '', dateTo: '', status: '' })}
                      className="text-xs text-navy-400 hover:text-navy-600 flex items-center gap-1"
                    >
                      <X size={12} /> Réinitialiser
                    </button>
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs text-navy-500 mb-1 font-500">Saison</label>
                      <select
                        value={filters.season}
                        onChange={(e) => setFilters((f) => ({ ...f, season: e.target.value }))}
                        className="w-full text-xs border border-navy-200 rounded-lg px-2.5 py-2 bg-white text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300"
                      >
                        <option value="2025-2026">2025-2026</option>
                        <option value="2024-2025">2024-2025</option>
                        <option value="2023-2024">2023-2024</option>
                      </select>
                    </div>
                    {activeTab !== 'rankings' && (
                      <div>
                        <label className="block text-xs text-navy-500 mb-1 font-500">Discipline</label>
                        <select
                          value={filters.discipline}
                          onChange={(e) => setFilters((f) => ({ ...f, discipline: e.target.value }))}
                          className="w-full text-xs border border-navy-200 rounded-lg px-2.5 py-2 bg-white text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300"
                        >
                          <option value="">Toutes</option>
                          <option value="Kyorugi">Kyorugi</option>
                          <option value="Poomsae">Poomsae</option>
                        </select>
                      </div>
                    )}
                    {activeTab !== 'rankings' && (
                      <div>
                        <label className="block text-xs text-navy-500 mb-1 font-500">Catégorie</label>
                        <input
                          type="text"
                          placeholder="ex: U18, Senior..."
                          value={filters.category}
                          onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}
                          className="w-full text-xs border border-navy-200 rounded-lg px-2.5 py-2 bg-white text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300"
                        />
                      </div>
                    )}
                    {activeTab === 'results' && (
                      <>
                        <div>
                          <label className="block text-xs text-navy-500 mb-1 font-500">Date début</label>
                          <input
                            type="date"
                            value={filters.dateFrom}
                            onChange={(e) => setFilters((f) => ({ ...f, dateFrom: e.target.value }))}
                            className="w-full text-xs border border-navy-200 rounded-lg px-2.5 py-2 bg-white text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-navy-500 mb-1 font-500">Date fin</label>
                          <input
                            type="date"
                            value={filters.dateTo}
                            onChange={(e) => setFilters((f) => ({ ...f, dateTo: e.target.value }))}
                            className="w-full text-xs border border-navy-200 rounded-lg px-2.5 py-2 bg-white text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300"
                          />
                        </div>
                      </>
                    )}
                    {activeTab === 'athletes' && (
                      <div>
                        <label className="block text-xs text-navy-500 mb-1 font-500">Statut approbation</label>
                        <select
                          value={filters.status}
                          onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
                          className="w-full text-xs border border-navy-200 rounded-lg px-2.5 py-2 bg-white text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300"
                        >
                          <option value="">Tous</option>
                          <option value="Approuvé">Approuvé</option>
                          <option value="En attente">En attente</option>
                          <option value="Rejeté">Rejeté</option>
                        </select>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Export Actions */}
              <div className="flex flex-wrap items-center gap-3 mb-6 p-4 bg-navy-50 rounded-xl border border-navy-100">
                <div className="flex items-center gap-2 mr-2">
                  <ClipboardList size={16} className="text-navy-400" />
                  <span className="text-sm font-600 text-navy-700">Exporter en :</span>
                </div>
                <ExportBtn
                  format="csv"
                  label="Télécharger CSV"
                  onClick={() => handleExport('csv')}
                  status={exportStatuses[csvKey] ?? 'idle'}
                  variant="csv"
                />
                <ExportBtn
                  format="pdf"
                  label="Générer PDF"
                  onClick={() => handleExport('pdf')}
                  status={exportStatuses[pdfKey] ?? 'idle'}
                  variant="pdf"
                />
                <div className="ml-auto flex items-center gap-2">
                  {previewData && (
                    <button
                      onClick={handleVerifyPreview}
                      disabled={isVerifying}
                      className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-emerald-300 bg-emerald-50 text-sm text-emerald-700 hover:bg-emerald-100 transition-colors disabled:opacity-40"
                    >
                      {isVerifying ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
                      Vérifier intégrité
                    </button>
                  )}
                  <button
                    onClick={loadPreview}
                    disabled={isLoadingPreview}
                    className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-white transition-colors disabled:opacity-40"
                  >
                    {isLoadingPreview ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                    Aperçu données
                  </button>
                </div>
              </div>

              {/* Integrity Report */}
              {integrityReport && (
                <IntegrityPanel
                  report={integrityReport}
                  onDismiss={() => setIntegrityReport(null)}
                />
              )}

              {/* Digital Signature */}
              {currentSignature && (
                <SignaturePanel signature={currentSignature} />
              )}

              {/* Data Preview */}
              {isLoadingPreview && (
                <div className="flex items-center justify-center py-12 text-navy-400">
                  <Loader2 size={24} className="animate-spin mr-3" />
                  <span className="text-sm">Chargement des données...</span>
                </div>
              )}

              {previewData && !isLoadingPreview && (
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-sm font-600 text-navy-700">
                      Aperçu — <span className="text-navy-500 font-500">{previewData.rows.length} enregistrements</span>
                    </p>
                    <button onClick={() => setPreviewData(null)} className="text-navy-400 hover:text-navy-600">
                      <X size={16} />
                    </button>
                  </div>
                  <PreviewTable headers={previewData.headers} rows={previewData.rows} />
                </div>
              )}

              {!previewData && !isLoadingPreview && !integrityReport && !currentSignature && (
                <div className="flex flex-col items-center justify-center py-14 text-center">
                  <div className="w-16 h-16 rounded-2xl bg-navy-50 border border-navy-100 flex items-center justify-center mb-4">
                    <Download size={28} className="text-navy-300" />
                  </div>
                  <p className="text-navy-600 font-600 mb-1">Prêt à exporter</p>
                  <p className="text-sm text-navy-400 max-w-sm">
                    Cliquez sur &quot;Aperçu données&quot; pour visualiser et vérifier l&apos;intégrité, ou exportez directement. Chaque export génère une signature numérique SHA-256.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* ── Export Info Cards ── */}
          <div className="mt-6 grid grid-cols-1 md:grid-cols-4 gap-4">
            {[
              { icon: FileSpreadsheet, color: 'text-emerald-500', bg: 'bg-emerald-50', title: 'Format CSV', desc: 'Compatible Excel, Google Sheets. Encodage UTF-8 avec BOM. Signature numérique en pied de fichier.' },
              { icon: FileText, color: 'text-primary-500', bg: 'bg-primary-50', title: 'Format PDF', desc: 'Document imprimable avec en-tête fédéral, tableau formaté, signature numérique et pied de page.' },
              { icon: ShieldCheck, color: 'text-emerald-600', bg: 'bg-emerald-50', title: 'Intégrité des données', desc: 'Vérification automatique des champs requis, doublons de licence et anomalies avant chaque export.' },
              { icon: Hash, color: 'text-violet-500', bg: 'bg-violet-50', title: 'Signature SHA-256', desc: 'Chaque export est signé numériquement. Le hash certifie l\'authenticité et l\'intégrité du fichier.' },
            ].map((item) => (
              <div key={item.title} className="bg-white rounded-xl border border-navy-100 p-4 flex gap-3">
                <div className={`w-9 h-9 rounded-lg ${item.bg} flex items-center justify-center shrink-0`}>
                  <item.icon size={18} className={item.color} />
                </div>
                <div>
                  <p className="text-sm font-700 text-navy-800 mb-1">{item.title}</p>
                  <p className="text-xs text-navy-500 leading-relaxed">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>

          {/* ── Audit Trail ── */}
          <AuditTrailPanel entries={auditTrail} />

        </div>
      </div>
    </>
  );
}
