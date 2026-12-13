'use client';
import React, { useState, useCallback, useEffect } from 'react';
import TopBar from '@/components/TopBar';
import { Download, FileText, Users, Trophy, CreditCard, FileSpreadsheet, Loader2, CheckCircle2, AlertCircle, Filter, ChevronDown, X, BarChart3, ClipboardList, Lock, ShieldCheck, Eye } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { getPermissions } from '@/lib/rolePermissions';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type TabId = 'roster' | 'payments' | 'participation';
type ExportFormat = 'csv' | 'pdf';
type ExportStatus = 'idle' | 'loading' | 'done' | 'error';

interface Competition {
  id: string;
  name: string;
  discipline: string;
  date: string;
  location: string;
}

interface RosterRow {
  '#': number;
  'Athlète': string;
  'Licence': string;
  'Club': string;
  'Ligue': string;
  'Catégorie': string;
  'Genre': string;
  'Ceinture': string;
  'Statut Inscription': string;
  'Statut Paiement': string;
}

interface PaymentRow {
  'Athlète': string;
  'Licence': string;
  'Club': string;
  'Catégorie': string;
  'Montant (DT)': string;
  'Statut Paiement': string;
  'Méthode': string;
  'Date Paiement': string;
  'Référence': string;
}

interface ParticipationRow {
  'Athlète': string;
  'Licence': string;
  'Club': string;
  'Ligue': string;
  'Catégorie': string;
  'Présent': string;
  'Heure Pointage': string;
  'Résultat': string;
  'Médaille': string;
}

// ─── Mock Competitions ────────────────────────────────────────────────────────

const MOCK_COMPETITIONS: Competition[] = [
  { id: 'comp-1', name: 'Championnat National Kyorugi U18', discipline: 'Kyorugi', date: '12–14 Avr 2026', location: 'Tunis' },
  { id: 'comp-2', name: 'Championnat National Poomsae', discipline: 'Poomsae', date: '3–4 Mai 2026', location: 'Sfax' },
  { id: 'comp-3', name: 'Open Poomsae Ligue Nord', discipline: 'Poomsae', date: '20 Avr 2026', location: 'Bizerte' },
  { id: 'comp-4', name: 'Coupe Interclubs Kyorugi', discipline: 'Kyorugi', date: '10 Mai 2026', location: 'Sousse' },
  { id: 'comp-5', name: 'Open Ligue Sfax', discipline: 'Kyorugi', date: '22 Mar 2026', location: 'Sfax' },
];

// ─── Mock Roster Data ─────────────────────────────────────────────────────────

const MOCK_ROSTER: RosterRow[] = [
  { '#': 1, 'Athlète': 'Ahmed Ben Ali', 'Licence': 'TKD-2024-001', 'Club': 'Club Étoile Tunis', 'Ligue': 'Ligue Tunis', 'Catégorie': 'U18 -58kg', 'Genre': 'H', 'Ceinture': 'Noire 1er Dan', 'Statut Inscription': 'Confirmé', 'Statut Paiement': 'Payé' },
  { '#': 2, 'Athlète': 'Bilel Chaabane', 'Licence': 'TKD-2024-007', 'Club': 'Club Monastir TKD', 'Ligue': 'Ligue Centre', 'Catégorie': 'U18 -58kg', 'Genre': 'H', 'Ceinture': 'Noire 2e Dan', 'Statut Inscription': 'Confirmé', 'Statut Paiement': 'Payé' },
  { '#': 3, 'Athlète': 'Karim Bouazizi', 'Licence': 'TKD-2024-005', 'Club': 'Club Nabeul TKD', 'Ligue': 'Ligue Cap Bon', 'Catégorie': 'U18 -58kg', 'Genre': 'H', 'Ceinture': 'Noire 1er Dan', 'Statut Inscription': 'Confirmé', 'Statut Paiement': 'Payé' },
  { '#': 4, 'Athlète': 'Youssef Mansouri', 'Licence': 'TKD-2024-003', 'Club': 'Club Sousse Elite', 'Ligue': 'Ligue Sousse', 'Catégorie': 'Senior -80kg', 'Genre': 'H', 'Ceinture': 'Noire 2e Dan', 'Statut Inscription': 'Confirmé', 'Statut Paiement': 'Payé' },
  { '#': 5, 'Athlète': 'Nour Hamdi', 'Licence': 'TKD-2024-006', 'Club': 'Club Ariana TKD', 'Ligue': 'Ligue Tunis', 'Catégorie': 'U18 -49kg', 'Genre': 'F', 'Ceinture': 'Noire 1er Dan', 'Statut Inscription': 'Confirmé', 'Statut Paiement': 'Payé' },
  { '#': 6, 'Athlète': 'Sarra Khelifi', 'Licence': 'TKD-2024-004', 'Club': 'Club Bizerte TKD', 'Ligue': 'Ligue Nord', 'Catégorie': 'U15 -44kg', 'Genre': 'F', 'Ceinture': 'Bleue', 'Statut Inscription': 'Confirmé', 'Statut Paiement': 'Payé' },
  { '#': 7, 'Athlète': 'Fatma Trabelsi', 'Licence': 'TKD-2024-002', 'Club': 'Club Sfax TKD', 'Ligue': 'Ligue Sfax', 'Catégorie': 'Senior -67kg', 'Genre': 'F', 'Ceinture': 'Noire 1er Dan', 'Statut Inscription': 'En attente', 'Statut Paiement': 'En attente' },
  { '#': 8, 'Athlète': 'Ines Belhaj', 'Licence': 'TKD-2024-008', 'Club': 'Club Gafsa TKD', 'Ligue': 'Ligue Sud', 'Catégorie': 'U21 -57kg', 'Genre': 'F', 'Ceinture': 'Rouge', 'Statut Inscription': 'Confirmé', 'Statut Paiement': 'Payé' },
  { '#': 9, 'Athlète': 'Mohamed Jebali', 'Licence': 'TKD-2024-009', 'Club': 'Club Kairouan TKD', 'Ligue': 'Ligue Centre', 'Catégorie': 'U21 -68kg', 'Genre': 'H', 'Ceinture': 'Noire 1er Dan', 'Statut Inscription': 'Confirmé', 'Statut Paiement': 'Payé' },
  { '#': 10, 'Athlète': 'Rim Gharbi', 'Licence': 'TKD-2024-010', 'Club': 'Club Gabès TKD', 'Ligue': 'Ligue Sud', 'Catégorie': 'U15 -44kg', 'Genre': 'F', 'Ceinture': 'Verte', 'Statut Inscription': 'Annulé', 'Statut Paiement': 'Remboursé' },
];

// ─── Mock Payment Data ────────────────────────────────────────────────────────

const MOCK_PAYMENTS: PaymentRow[] = [
  { 'Athlète': 'Ahmed Ben Ali', 'Licence': 'TKD-2024-001', 'Club': 'Club Étoile Tunis', 'Catégorie': 'U18 -58kg', 'Montant (DT)': '45.00', 'Statut Paiement': 'Payé', 'Méthode': 'Virement', 'Date Paiement': '2026-03-15', 'Référence': 'PAY-2026-0001' },
  { 'Athlète': 'Bilel Chaabane', 'Licence': 'TKD-2024-007', 'Club': 'Club Monastir TKD', 'Catégorie': 'U18 -58kg', 'Montant (DT)': '45.00', 'Statut Paiement': 'Payé', 'Méthode': 'Espèces', 'Date Paiement': '2026-03-18', 'Référence': 'PAY-2026-0002' },
  { 'Athlète': 'Karim Bouazizi', 'Licence': 'TKD-2024-005', 'Club': 'Club Nabeul TKD', 'Catégorie': 'U18 -58kg', 'Montant (DT)': '45.00', 'Statut Paiement': 'Payé', 'Méthode': 'Chèque', 'Date Paiement': '2026-03-20', 'Référence': 'PAY-2026-0003' },
  { 'Athlète': 'Youssef Mansouri', 'Licence': 'TKD-2024-003', 'Club': 'Club Sousse Elite', 'Catégorie': 'Senior -80kg', 'Montant (DT)': '55.00', 'Statut Paiement': 'Payé', 'Méthode': 'Virement', 'Date Paiement': '2026-03-12', 'Référence': 'PAY-2026-0004' },
  { 'Athlète': 'Nour Hamdi', 'Licence': 'TKD-2024-006', 'Club': 'Club Ariana TKD', 'Catégorie': 'U18 -49kg', 'Montant (DT)': '45.00', 'Statut Paiement': 'Payé', 'Méthode': 'Virement', 'Date Paiement': '2026-03-14', 'Référence': 'PAY-2026-0005' },
  { 'Athlète': 'Sarra Khelifi', 'Licence': 'TKD-2024-004', 'Club': 'Club Bizerte TKD', 'Catégorie': 'U15 -44kg', 'Montant (DT)': '35.00', 'Statut Paiement': 'Payé', 'Méthode': 'Espèces', 'Date Paiement': '2026-03-22', 'Référence': 'PAY-2026-0006' },
  { 'Athlète': 'Fatma Trabelsi', 'Licence': 'TKD-2024-002', 'Club': 'Club Sfax TKD', 'Catégorie': 'Senior -67kg', 'Montant (DT)': '55.00', 'Statut Paiement': 'En attente', 'Méthode': '—', 'Date Paiement': '—', 'Référence': '—' },
  { 'Athlète': 'Ines Belhaj', 'Licence': 'TKD-2024-008', 'Club': 'Club Gafsa TKD', 'Catégorie': 'U21 -57kg', 'Montant (DT)': '45.00', 'Statut Paiement': 'Payé', 'Méthode': 'Virement', 'Date Paiement': '2026-03-25', 'Référence': 'PAY-2026-0007' },
  { 'Athlète': 'Mohamed Jebali', 'Licence': 'TKD-2024-009', 'Club': 'Club Kairouan TKD', 'Catégorie': 'U21 -68kg', 'Montant (DT)': '45.00', 'Statut Paiement': 'Payé', 'Méthode': 'Chèque', 'Date Paiement': '2026-03-28', 'Référence': 'PAY-2026-0008' },
  { 'Athlète': 'Rim Gharbi', 'Licence': 'TKD-2024-010', 'Club': 'Club Gabès TKD', 'Catégorie': 'U15 -44kg', 'Montant (DT)': '35.00', 'Statut Paiement': 'Remboursé', 'Méthode': 'Virement', 'Date Paiement': '2026-04-01', 'Référence': 'PAY-2026-0009' },
];

// ─── Mock Participation Data ──────────────────────────────────────────────────

const MOCK_PARTICIPATION: ParticipationRow[] = [
  { 'Athlète': 'Ahmed Ben Ali', 'Licence': 'TKD-2024-001', 'Club': 'Club Étoile Tunis', 'Ligue': 'Ligue Tunis', 'Catégorie': 'U18 -58kg', 'Présent': 'Oui', 'Heure Pointage': '08:32', 'Résultat': '1er', 'Médaille': '🥇 Or' },
  { 'Athlète': 'Bilel Chaabane', 'Licence': 'TKD-2024-007', 'Club': 'Club Monastir TKD', 'Ligue': 'Ligue Centre', 'Catégorie': 'U18 -58kg', 'Présent': 'Oui', 'Heure Pointage': '08:45', 'Résultat': '2e', 'Médaille': '🥈 Argent' },
  { 'Athlète': 'Karim Bouazizi', 'Licence': 'TKD-2024-005', 'Club': 'Club Nabeul TKD', 'Ligue': 'Ligue Cap Bon', 'Catégorie': 'U18 -58kg', 'Présent': 'Oui', 'Heure Pointage': '08:51', 'Résultat': '3e', 'Médaille': '🥉 Bronze' },
  { 'Athlète': 'Youssef Mansouri', 'Licence': 'TKD-2024-003', 'Club': 'Club Sousse Elite', 'Ligue': 'Ligue Sousse', 'Catégorie': 'Senior -80kg', 'Présent': 'Oui', 'Heure Pointage': '09:10', 'Résultat': '1er', 'Médaille': '🥇 Or' },
  { 'Athlète': 'Nour Hamdi', 'Licence': 'TKD-2024-006', 'Club': 'Club Ariana TKD', 'Ligue': 'Ligue Tunis', 'Catégorie': 'U18 -49kg', 'Présent': 'Oui', 'Heure Pointage': '09:05', 'Résultat': '2e', 'Médaille': '🥈 Argent' },
  { 'Athlète': 'Sarra Khelifi', 'Licence': 'TKD-2024-004', 'Club': 'Club Bizerte TKD', 'Ligue': 'Ligue Nord', 'Catégorie': 'U15 -44kg', 'Présent': 'Oui', 'Heure Pointage': '08:58', 'Résultat': '1er', 'Médaille': '🥇 Or' },
  { 'Athlète': 'Fatma Trabelsi', 'Licence': 'TKD-2024-002', 'Club': 'Club Sfax TKD', 'Ligue': 'Ligue Sfax', 'Catégorie': 'Senior -67kg', 'Présent': 'Non', 'Heure Pointage': '—', 'Résultat': 'Forfait', 'Médaille': '—' },
  { 'Athlète': 'Ines Belhaj', 'Licence': 'TKD-2024-008', 'Club': 'Club Gafsa TKD', 'Ligue': 'Ligue Sud', 'Catégorie': 'U21 -57kg', 'Présent': 'Oui', 'Heure Pointage': '09:22', 'Résultat': '3e', 'Médaille': '🥉 Bronze' },
  { 'Athlète': 'Mohamed Jebali', 'Licence': 'TKD-2024-009', 'Club': 'Club Kairouan TKD', 'Ligue': 'Ligue Centre', 'Catégorie': 'U21 -68kg', 'Présent': 'Oui', 'Heure Pointage': '09:30', 'Résultat': '4e', 'Médaille': '—' },
  { 'Athlète': 'Rim Gharbi', 'Licence': 'TKD-2024-010', 'Club': 'Club Gabès TKD', 'Ligue': 'Ligue Sud', 'Catégorie': 'U15 -44kg', 'Présent': 'Non', 'Heure Pointage': '—', 'Résultat': 'Annulé', 'Médaille': '—' },
];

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

function downloadPDF(title: string, headers: string[], rows: Record<string, unknown>[], subtitle?: string) {
  const tableRows = rows
    .map((r) => `<tr>${headers.map((h) => `<td>${r[h] ?? ''}</td>`).join('')}</tr>`)
    .join('');

  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8"/>
  <title>${title}</title>
  <style>
    body { font-family: Arial, sans-serif; font-size: 10px; margin: 20px; color: #1e293b; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #1e3a5f; padding-bottom: 10px; margin-bottom: 14px; }
    .header-left h1 { font-size: 15px; margin: 0 0 3px; color: #1e3a5f; }
    .header-left .sub { font-size: 9px; color: #64748b; }
    .header-right { font-size: 9px; color: #94a3b8; text-align: right; }
    .badge { display: inline-block; background: #f0f9ff; border: 1px solid #bae6fd; color: #0369a1; padding: 2px 8px; border-radius: 4px; font-size: 9px; font-weight: 600; margin-bottom: 8px; }
    table { width: 100%; border-collapse: collapse; margin-top: 6px; }
    th { background: #1e3a5f; color: #fff; text-align: left; padding: 6px 8px; font-size: 9px; text-transform: uppercase; letter-spacing: 0.05em; border: 1px solid #1e3a5f; }
    td { padding: 4px 8px; border: 1px solid #e2e8f0; font-size: 9px; }
    tr:nth-child(even) td { background: #f8fafc; }
    .footer { margin-top: 14px; font-size: 8px; color: #94a3b8; text-align: right; border-top: 1px solid #e2e8f0; padding-top: 6px; }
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
  <div class="badge">DOCUMENT FÉDÉRAL CONFIDENTIEL</div>
  <table>
    <thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
    <tbody>${tableRows}</tbody>
  </table>
  <div class="footer">TKD365 Fédération — ${rows.length} enregistrement(s) — Document confidentiel — ${new Date().toLocaleDateString('fr-FR')}</div>
  <script>window.onload = () => { window.print(); }<\/script>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank');
  setTimeout(() => URL.revokeObjectURL(url), 12000);
}

// ─── Tab Config ───────────────────────────────────────────────────────────────

const TABS: { id: TabId; label: string; icon: React.ReactNode; accent: string; border: string }[] = [
  { id: 'roster', label: 'Listes des Athlètes', icon: <Users size={15} />, accent: 'text-blue-600', border: 'border-blue-500' },
  { id: 'payments', label: 'Récapitulatif Paiements', icon: <CreditCard size={15} />, accent: 'text-emerald-600', border: 'border-emerald-500' },
  { id: 'participation', label: 'Rapports de Participation', icon: <BarChart3 size={15} />, accent: 'text-amber-600', border: 'border-amber-500' },
];

// ─── Preview Table ────────────────────────────────────────────────────────────

function PreviewTable({ headers, rows }: { headers: string[]; rows: Record<string, unknown>[] }) {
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
            <tr key={i} className={i % 2 === 0 ? 'bg-white' : 'bg-navy-50/40'}>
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

// ─── Export Button ────────────────────────────────────────────────────────────

function ExportBtn({ label, onClick, status, variant = 'csv' }: {
  label: string;
  onClick: () => void;
  status: ExportStatus;
  variant?: 'csv' | 'pdf';
}) {
  const isLoading = status === 'loading';
  const isDone = status === 'done';
  const isError = status === 'error';
  const base = 'flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-600 transition-all duration-150 disabled:opacity-40 disabled:cursor-not-allowed border';
  const styles = {
    csv: 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700',
    pdf: 'bg-primary-600 text-white border-primary-600 hover:bg-primary-700',
  };
  return (
    <button onClick={onClick} disabled={isLoading} className={`${base} ${styles[variant]}`}>
      {isLoading ? <Loader2 size={14} className="animate-spin" /> : isDone ? <CheckCircle2 size={14} /> : isError ? <AlertCircle size={14} /> : variant === 'csv' ? <FileSpreadsheet size={14} /> : <FileText size={14} />}
      {label}
    </button>
  );
}

// ─── Payment Summary KPIs ─────────────────────────────────────────────────────

function PaymentKPIs({ rows }: { rows: PaymentRow[] }) {
  const paid = rows.filter((r) => r['Statut Paiement'] === 'Payé');
  const pending = rows.filter((r) => r['Statut Paiement'] === 'En attente');
  const refunded = rows.filter((r) => r['Statut Paiement'] === 'Remboursé');
  const totalAmount = paid.reduce((sum, r) => sum + parseFloat(r['Montant (DT)'] || '0'), 0);

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
      {[
        { label: 'Total Encaissé', value: `${totalAmount.toFixed(2)} DT`, sub: `${paid.length} paiements`, color: 'text-emerald-600', bg: 'bg-emerald-50', border: 'border-emerald-200' },
        { label: 'En Attente', value: `${pending.length}`, sub: 'paiements', color: 'text-amber-600', bg: 'bg-amber-50', border: 'border-amber-200' },
        { label: 'Remboursés', value: `${refunded.length}`, sub: 'dossiers', color: 'text-red-500', bg: 'bg-red-50', border: 'border-red-200' },
        { label: 'Total Inscrits', value: `${rows.length}`, sub: 'athlètes', color: 'text-blue-600', bg: 'bg-blue-50', border: 'border-blue-200' },
      ].map((kpi) => (
        <div key={kpi.label} className={`rounded-xl border ${kpi.border} ${kpi.bg} px-4 py-3`}>
          <p className="text-[11px] text-navy-500 mb-0.5">{kpi.label}</p>
          <p className={`text-lg font-700 ${kpi.color}`}>{kpi.value}</p>
          <p className="text-[10px] text-navy-400">{kpi.sub}</p>
        </div>
      ))}
    </div>
  );
}

// ─── Participation KPIs ───────────────────────────────────────────────────────

function ParticipationKPIs({ rows }: { rows: ParticipationRow[] }) {
  const present = rows.filter((r) => r['Présent'] === 'Oui').length;
  const absent = rows.filter((r) => r['Présent'] === 'Non').length;
  const medals = rows.filter((r) => r['Médaille'] !== '—' && r['Médaille'] !== '').length;
  const rate = rows.length > 0 ? Math.round((present / rows.length) * 100) : 0;

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
      {[
        { label: 'Taux de Présence', value: `${rate}%`, sub: `${present}/${rows.length} athlètes`, color: 'text-blue-600', bg: 'bg-blue-50', border: 'border-blue-200' },
        { label: 'Présents', value: `${present}`, sub: 'athlètes pointés', color: 'text-emerald-600', bg: 'bg-emerald-50', border: 'border-emerald-200' },
        { label: 'Absents / Forfait', value: `${absent}`, sub: 'non présentés', color: 'text-red-500', bg: 'bg-red-50', border: 'border-red-200' },
        { label: 'Médailles', value: `${medals}`, sub: 'décernées', color: 'text-amber-600', bg: 'bg-amber-50', border: 'border-amber-200' },
      ].map((kpi) => (
        <div key={kpi.label} className={`rounded-xl border ${kpi.border} ${kpi.bg} px-4 py-3`}>
          <p className="text-[11px] text-navy-500 mb-0.5">{kpi.label}</p>
          <p className={`text-lg font-700 ${kpi.color}`}>{kpi.value}</p>
          <p className="text-[10px] text-navy-400">{kpi.sub}</p>
        </div>
      ))}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function FederationCompetitionExportsPage() {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const perms = getPermissions(profile?.role, profile?.is_super_admin);

  // Access guard
  const canAccess = perms.canAccessAdminGroup || perms.canExportData;

  const [activeTab, setActiveTab] = useState<TabId>('roster');
  const [selectedCompetition, setSelectedCompetition] = useState<string>(MOCK_COMPETITIONS[0].id);
  const [competitions, setCompetitions] = useState<Competition[]>(MOCK_COMPETITIONS);
  const [compDropdownOpen, setCompDropdownOpen] = useState(false);

  // Filter states
  const [filterCategory, setFilterCategory] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterGender, setFilterGender] = useState('');

  // Export statuses
  const [csvStatus, setCsvStatus] = useState<ExportStatus>('idle');
  const [pdfStatus, setPdfStatus] = useState<ExportStatus>('idle');

  // Load competitions from Supabase
  useEffect(() => {
    const supabase = createClient();
    supabase
      .from('competitions')
      .select('id, name, discipline:comp_type, start_date:date_start, location')
      .order('date_start', { ascending: false })
      .then(({ data }) => {
        if (data && data.length > 0) {
          const mapped: Competition[] = data.map((c) => ({
            id: c.id,
            name: c.name,
            discipline: c.discipline ?? '—',
            date: c.start_date ? new Date(c.start_date).toLocaleDateString('fr-FR') : '—',
            location: c.location ?? '—',
          }));
          setCompetitions(mapped);
          setSelectedCompetition(mapped[0].id);
        }
      });
  }, []);

  const selectedComp = competitions.find((c) => c.id === selectedCompetition) ?? competitions[0];

  // Filtered data helpers
  const filteredRoster = MOCK_ROSTER.filter((r) => {
    if (filterCategory && r['Catégorie'] !== filterCategory) return false;
    if (filterStatus && r['Statut Inscription'] !== filterStatus) return false;
    if (filterGender && r['Genre'] !== filterGender) return false;
    return true;
  });

  const filteredPayments = MOCK_PAYMENTS.filter((r) => {
    if (filterCategory && r['Catégorie'] !== filterCategory) return false;
    if (filterStatus && r['Statut Paiement'] !== filterStatus) return false;
    return true;
  });

  const filteredParticipation = MOCK_PARTICIPATION.filter((r) => {
    if (filterCategory && r['Catégorie'] !== filterCategory) return false;
    if (filterStatus && r['Présent'] !== filterStatus) return false;
    return true;
  });

  const rosterHeaders = Object.keys(MOCK_ROSTER[0]) as string[];
  const paymentHeaders = Object.keys(MOCK_PAYMENTS[0]) as string[];
  const participationHeaders = Object.keys(MOCK_PARTICIPATION[0]) as string[];

  const getActiveData = (): { headers: string[]; rows: Record<string, unknown>[]; label: string } => {
    if (activeTab === 'roster') return { headers: rosterHeaders, rows: filteredRoster as unknown as Record<string, unknown>[], label: 'Liste des Athlètes' };
    if (activeTab === 'payments') return { headers: paymentHeaders, rows: filteredPayments as unknown as Record<string, unknown>[], label: 'Récapitulatif Paiements' };
    return { headers: participationHeaders, rows: filteredParticipation as unknown as Record<string, unknown>[], label: 'Rapport de Participation' };
  };

  const handleExportCSV = useCallback(async () => {
    setCsvStatus('loading');
    await new Promise((r) => setTimeout(r, 700));
    try {
      const { headers, rows, label } = getActiveData();
      const csv = rowsToCSV(headers, rows);
      const compName = selectedComp?.name?.replace(/\s+/g, '_') ?? 'competition';
      downloadCSV(`TKD365_${label.replace(/\s+/g, '_')}_${compName}_${new Date().toISOString().slice(0, 10)}.csv`, csv);
      setCsvStatus('done');
      showToast('Export CSV généré avec succès', 'success');
      setTimeout(() => setCsvStatus('idle'), 3000);
    } catch {
      setCsvStatus('error');
      showToast('Erreur lors de la génération CSV', 'error');
      setTimeout(() => setCsvStatus('idle'), 3000);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, selectedCompetition, filterCategory, filterStatus, filterGender, selectedComp]);

  const handleExportPDF = useCallback(async () => {
    setPdfStatus('loading');
    await new Promise((r) => setTimeout(r, 800));
    try {
      const { headers, rows, label } = getActiveData();
      const subtitle = `${selectedComp?.name ?? ''} — ${selectedComp?.date ?? ''} — ${selectedComp?.location ?? ''}`;
      downloadPDF(`${label} — ${selectedComp?.name ?? ''}`, headers, rows, subtitle);
      setPdfStatus('done');
      showToast('Export PDF ouvert dans un nouvel onglet', 'success');
      setTimeout(() => setPdfStatus('idle'), 3000);
    } catch {
      setPdfStatus('error');
      showToast('Erreur lors de la génération PDF', 'error');
      setTimeout(() => setPdfStatus('idle'), 3000);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, selectedCompetition, filterCategory, filterStatus, filterGender, selectedComp]);

  // Access denied
  if (!canAccess) {
    return (
      <div className="min-h-screen bg-navy-50 flex flex-col">
        <TopBar />
        <div className="flex-1 flex items-center justify-center p-8">
          <div className="bg-white rounded-2xl border border-navy-100 shadow-sm p-10 text-center max-w-md">
            <div className="w-14 h-14 rounded-2xl bg-red-50 border border-red-200 flex items-center justify-center mx-auto mb-4">
              <Lock size={24} className="text-red-500" />
            </div>
            <h2 className="text-lg font-700 text-navy-800 mb-2">Accès Restreint</h2>
            <p className="text-sm text-navy-500">Cette section est réservée aux administrateurs fédéraux autorisés.</p>
          </div>
        </div>
      </div>
    );
  }

  const categories = Array.from(new Set(MOCK_ROSTER.map((r) => r['Catégorie'])));

  return (
    <div className="min-h-screen bg-navy-50 flex flex-col">
      <TopBar />
      <ToastContainer />

      <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 py-6">

        {/* ── Page Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-8 h-8 rounded-lg bg-primary-600 flex items-center justify-center">
                <Download size={16} className="text-white" />
              </div>
              <h1 className="text-xl font-700 text-navy-900">Exports par Compétition</h1>
              <span className="text-[11px] bg-red-50 text-red-600 border border-red-200 px-2 py-0.5 rounded-full font-600 flex items-center gap-1">
                <ShieldCheck size={10} /> Fédération uniquement
              </span>
            </div>
            <p className="text-sm text-navy-500 ml-10">
              Exportez les listes d&apos;athlètes, récapitulatifs de paiements et rapports de participation par compétition en CSV ou PDF.
            </p>
          </div>
        </div>

        {/* ── Competition Selector ── */}
        <div className="bg-white rounded-2xl border border-navy-100 shadow-sm p-4 mb-5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex items-center gap-2 shrink-0">
              <Trophy size={16} className="text-amber-500" />
              <span className="text-sm font-600 text-navy-700">Compétition :</span>
            </div>
            <div className="relative flex-1 max-w-md">
              <button
                onClick={() => setCompDropdownOpen(!compDropdownOpen)}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-navy-200 bg-navy-50 text-sm text-navy-700 hover:border-primary-400 transition-colors"
              >
                <span className="truncate font-500">{selectedComp?.name ?? 'Sélectionner une compétition'}</span>
                <ChevronDown size={14} className={`shrink-0 transition-transform ${compDropdownOpen ? 'rotate-180' : ''}`} />
              </button>
              {compDropdownOpen && (
                <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-navy-200 rounded-xl shadow-lg z-20 overflow-hidden">
                  {competitions.map((comp) => (
                    <button
                      key={comp.id}
                      onClick={() => { setSelectedCompetition(comp.id); setCompDropdownOpen(false); }}
                      className={`w-full text-left px-4 py-2.5 text-sm hover:bg-navy-50 transition-colors ${selectedCompetition === comp.id ? 'bg-primary-50 text-primary-700 font-600' : 'text-navy-700'}`}
                    >
                      <span className="block font-500">{comp.name}</span>
                      <span className="text-[11px] text-navy-400">{comp.discipline} · {comp.date} · {comp.location}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            {selectedComp && (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded-full font-600">{selectedComp.discipline}</span>
                <span className="text-[11px] text-navy-400">{selectedComp.date}</span>
                <span className="text-[11px] text-navy-400">📍 {selectedComp.location}</span>
              </div>
            )}
          </div>
        </div>

        {/* ── Tabs ── */}
        <div className="flex gap-1 bg-white rounded-2xl border border-navy-100 shadow-sm p-1.5 mb-5 overflow-x-auto">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => { setActiveTab(tab.id); setFilterCategory(''); setFilterStatus(''); setFilterGender(''); }}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-600 whitespace-nowrap transition-all duration-150 flex-1 justify-center ${
                activeTab === tab.id
                  ? `bg-navy-800 text-white shadow-sm`
                  : 'text-navy-500 hover:text-navy-700 hover:bg-navy-50'
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>

        {/* ── Main Export Panel ── */}
        <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">

          {/* Panel Header */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 py-4 border-b border-navy-100 bg-navy-50/40">
            <div className="flex items-center gap-2">
              {activeTab === 'roster' && <Users size={16} className="text-blue-600" />}
              {activeTab === 'payments' && <CreditCard size={16} className="text-emerald-600" />}
              {activeTab === 'participation' && <BarChart3 size={16} className="text-amber-600" />}
              <span className="text-sm font-700 text-navy-800">
                {activeTab === 'roster' && 'Liste des Athlètes Inscrits'}
                {activeTab === 'payments' && 'Récapitulatif des Paiements'}
                {activeTab === 'participation' && 'Rapport de Participation'}
              </span>
              <span className="text-xs text-navy-400 font-500">
                — {selectedComp?.name}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <ExportBtn label="Exporter CSV" onClick={handleExportCSV} status={csvStatus} variant="csv" />
              <ExportBtn label="Exporter PDF" onClick={handleExportPDF} status={pdfStatus} variant="pdf" />
            </div>
          </div>

          {/* Filters */}
          <div className="px-5 py-3 border-b border-navy-100 bg-white">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs text-navy-500">
                <Filter size={12} />
                <span className="font-600">Filtres :</span>
              </div>

              {/* Category filter */}
              <select
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                className="text-xs border border-navy-200 rounded-lg px-2.5 py-1.5 text-navy-700 bg-white focus:outline-none focus:border-primary-400"
              >
                <option value="">Toutes catégories</option>
                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>

              {/* Status filter — varies by tab */}
              {activeTab === 'roster' && (
                <>
                  <select
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value)}
                    className="text-xs border border-navy-200 rounded-lg px-2.5 py-1.5 text-navy-700 bg-white focus:outline-none focus:border-primary-400"
                  >
                    <option value="">Tous statuts</option>
                    <option value="Confirmé">Confirmé</option>
                    <option value="En attente">En attente</option>
                    <option value="Annulé">Annulé</option>
                  </select>
                  <select
                    value={filterGender}
                    onChange={(e) => setFilterGender(e.target.value)}
                    className="text-xs border border-navy-200 rounded-lg px-2.5 py-1.5 text-navy-700 bg-white focus:outline-none focus:border-primary-400"
                  >
                    <option value="">Tous genres</option>
                    <option value="H">Hommes</option>
                    <option value="F">Femmes</option>
                  </select>
                </>
              )}
              {activeTab === 'payments' && (
                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="text-xs border border-navy-200 rounded-lg px-2.5 py-1.5 text-navy-700 bg-white focus:outline-none focus:border-primary-400"
                >
                  <option value="">Tous statuts</option>
                  <option value="Payé">Payé</option>
                  <option value="En attente">En attente</option>
                  <option value="Remboursé">Remboursé</option>
                </select>
              )}
              {activeTab === 'participation' && (
                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="text-xs border border-navy-200 rounded-lg px-2.5 py-1.5 text-navy-700 bg-white focus:outline-none focus:border-primary-400"
                >
                  <option value="">Tous</option>
                  <option value="Oui">Présents</option>
                  <option value="Non">Absents</option>
                </select>
              )}

              {(filterCategory || filterStatus || filterGender) && (
                <button
                  onClick={() => { setFilterCategory(''); setFilterStatus(''); setFilterGender(''); }}
                  className="flex items-center gap-1 text-xs text-red-500 hover:text-red-700 font-600"
                >
                  <X size={11} /> Effacer
                </button>
              )}

              <span className="ml-auto text-xs text-navy-400 font-500">
                {activeTab === 'roster' && `${filteredRoster.length} athlète(s)`}
                {activeTab === 'payments' && `${filteredPayments.length} paiement(s)`}
                {activeTab === 'participation' && `${filteredParticipation.length} entrée(s)`}
              </span>
            </div>
          </div>

          {/* KPIs for payments and participation */}
          {activeTab === 'payments' && (
            <div className="px-5 pt-4">
              <PaymentKPIs rows={filteredPayments} />
            </div>
          )}
          {activeTab === 'participation' && (
            <div className="px-5 pt-4">
              <ParticipationKPIs rows={filteredParticipation} />
            </div>
          )}

          {/* Preview Table */}
          <div className="p-5">
            <div className="flex items-center gap-2 mb-3">
              <Eye size={13} className="text-navy-400" />
              <span className="text-xs font-600 text-navy-500 uppercase tracking-wide">Aperçu des données</span>
            </div>

            {activeTab === 'roster' && (
              filteredRoster.length > 0
                ? <PreviewTable headers={rosterHeaders} rows={filteredRoster as unknown as Record<string, unknown>[]} />
                : <EmptyState />
            )}
            {activeTab === 'payments' && (
              filteredPayments.length > 0
                ? <PreviewTable headers={paymentHeaders} rows={filteredPayments as unknown as Record<string, unknown>[]} />
                : <EmptyState />
            )}
            {activeTab === 'participation' && (
              filteredParticipation.length > 0
                ? <PreviewTable headers={participationHeaders} rows={filteredParticipation as unknown as Record<string, unknown>[]} />
                : <EmptyState />
            )}
          </div>

          {/* Footer note */}
          <div className="px-5 py-3 border-t border-navy-100 bg-navy-50/30 flex items-center gap-2">
            <ClipboardList size={12} className="text-navy-400 shrink-0" />
            <p className="text-[11px] text-navy-400">
              Les exports incluent toutes les lignes correspondant aux filtres actifs. Les fichiers PDF s&apos;ouvrent dans un nouvel onglet pour impression. Les fichiers CSV sont encodés en UTF-8 avec BOM pour compatibilité Excel.
            </p>
          </div>
        </div>

      </main>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-center">
      <div className="w-10 h-10 rounded-xl bg-navy-100 flex items-center justify-center mb-3">
        <Filter size={18} className="text-navy-400" />
      </div>
      <p className="text-sm font-600 text-navy-600 mb-1">Aucune donnée</p>
      <p className="text-xs text-navy-400">Aucun enregistrement ne correspond aux filtres sélectionnés.</p>
    </div>
  );
}
