'use client';
import React, { useState, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Trophy, MapPin, TrendingUp, DollarSign, Download, FileSpreadsheet, FileText, Loader2, CheckCircle2, AlertCircle, Filter, Calendar, Banknote, ChevronDown,  } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type ExportFormat = 'csv' | 'pdf';
type ExportStatus = 'idle' | 'loading' | 'done' | 'error';
type TabId = 'competition' | 'regional' | 'progression' | 'financial';

interface FilterState {
  season: string;
  dateFrom: string;
  dateTo: string;
  region: string;
  category: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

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

function downloadPDF(filename: string, title: string, headers: string[], rows: Record<string, unknown>[], subtitle?: string) {
  const tableRows = rows
    .map((r) => `<tr>${headers.map((h) => `<td>${r[h] ?? ''}</td>`).join('')}</tr>`)
    .join('');

  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8"/>
  <title>${title}</title>
  <style>
    body { font-family: Arial, sans-serif; font-size: 11px; margin: 20px; color: #1e293b; }
    .header { border-bottom: 2px solid #1e3a5f; padding-bottom: 12px; margin-bottom: 16px; }
    h1 { font-size: 16px; margin: 0 0 4px; color: #1e3a5f; }
    .subtitle { font-size: 10px; color: #64748b; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th { background: #1e3a5f; color: #fff; text-align: left; padding: 7px 8px; font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; }
    td { padding: 5px 8px; border-bottom: 1px solid #e2e8f0; }
    tr:nth-child(even) td { background: #f8fafc; }
    .footer { margin-top: 20px; font-size: 9px; color: #94a3b8; text-align: right; }
    @media print { body { margin: 0; } }
  </style>
</head>
<body>
  <div class="header">
    <h1>${title}</h1>
    <div class="subtitle">${subtitle ?? ''} — Généré le ${new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })} — TKD365 Fédération</div>
  </div>
  <table>
    <thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
    <tbody>${tableRows}</tbody>
  </table>
  <div class="footer">TKD365 — Rapport Fédéral Agrégé — Confidentiel</div>
  <script>window.onload = () => { window.print(); }<\/script>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank');
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  void filename;
}

// ─── Mock / Fallback Data ─────────────────────────────────────────────────────

const mockCompetitionSummaries = [
  { 'Compétition': 'Championnat National Kyorugi U18', 'Type': 'Kyorugi', 'Date': '12–14 Avr 2026', 'Lieu': 'Tunis', 'Inscrits': 312, 'Présents': 298, 'Bouts disputés': 487, 'Médailles décernées': 96, 'Clubs participants': 38, 'Statut': 'Terminée' },
  { 'Compétition': 'Open Poomsae Ligue Nord', 'Type': 'Poomsae', 'Date': '20 Avr 2026', 'Lieu': 'Bizerte', 'Inscrits': 148, 'Présents': 141, 'Bouts disputés': 0, 'Médailles décernées': 54, 'Clubs participants': 22, 'Statut': 'Terminée' },
  { 'Compétition': 'Championnat National Poomsae', 'Type': 'Poomsae', 'Date': '3–4 Mai 2026', 'Lieu': 'Sfax', 'Inscrits': 276, 'Présents': 261, 'Bouts disputés': 0, 'Médailles décernées': 84, 'Clubs participants': 41, 'Statut': 'Terminée' },
  { 'Compétition': 'Coupe Interclubs Kyorugi', 'Type': 'Kyorugi', 'Date': '10 Mai 2026', 'Lieu': 'Sousse', 'Inscrits': 189, 'Présents': 178, 'Bouts disputés': 312, 'Médailles décernées': 72, 'Clubs participants': 29, 'Statut': 'À venir' },
  { 'Compétition': 'Grand Prix Fédéral Senior', 'Type': 'Kyorugi', 'Date': '24–25 Mai 2026', 'Lieu': 'Tunis', 'Inscrits': 420, 'Présents': 0, 'Bouts disputés': 0, 'Médailles décernées': 0, 'Clubs participants': 52, 'Statut': 'Planifiée' },
  { 'Compétition': 'Championnat Régional Sfax', 'Type': 'Kyorugi', 'Date': '7 Juin 2026', 'Lieu': 'Sfax', 'Inscrits': 134, 'Présents': 0, 'Bouts disputés': 0, 'Médailles décernées': 0, 'Clubs participants': 18, 'Statut': 'Planifiée' },
];

const mockRegionalPerformance = [
  { 'Région': 'Grand Tunis', 'Clubs affiliés': 38, 'Athlètes licenciés': 1248, 'Compétitions organisées': 8, 'Médailles totales': 312, 'Or': 98, 'Argent': 112, 'Bronze': 102, 'Taux participation (%)': 91.4, 'Rang national': 1 },
  { 'Région': 'Sfax', 'Clubs affiliés': 24, 'Athlètes licenciés': 842, 'Compétitions organisées': 5, 'Médailles totales': 218, 'Or': 64, 'Argent': 78, 'Bronze': 76, 'Taux participation (%)': 88.7, 'Rang national': 2 },
  { 'Région': 'Sousse', 'Clubs affiliés': 21, 'Athlètes licenciés': 714, 'Compétitions organisées': 4, 'Médailles totales': 187, 'Or': 52, 'Argent': 68, 'Bronze': 67, 'Taux participation (%)': 86.2, 'Rang national': 3 },
  { 'Région': 'Bizerte', 'Clubs affiliés': 16, 'Athlètes licenciés': 498, 'Compétitions organisées': 3, 'Médailles totales': 124, 'Or': 38, 'Argent': 44, 'Bronze': 42, 'Taux participation (%)': 84.9, 'Rang national': 4 },
  { 'Région': 'Nabeul / Cap Bon', 'Clubs affiliés': 14, 'Athlètes licenciés': 412, 'Compétitions organisées': 2, 'Médailles totales': 98, 'Or': 28, 'Argent': 36, 'Bronze': 34, 'Taux participation (%)': 82.4, 'Rang national': 5 },
  { 'Région': 'Kairouan', 'Clubs affiliés': 11, 'Athlètes licenciés': 312, 'Compétitions organisées': 2, 'Médailles totales': 74, 'Or': 20, 'Argent': 28, 'Bronze': 26, 'Taux participation (%)': 79.8, 'Rang national': 6 },
  { 'Région': 'Gafsa', 'Clubs affiliés': 9, 'Athlètes licenciés': 248, 'Compétitions organisées': 1, 'Médailles totales': 56, 'Or': 14, 'Argent': 22, 'Bronze': 20, 'Taux participation (%)': 77.2, 'Rang national': 7 },
  { 'Région': 'Gabès', 'Clubs affiliés': 8, 'Athlètes licenciés': 198, 'Compétitions organisées': 1, 'Médailles totales': 42, 'Or': 10, 'Argent': 16, 'Bronze': 16, 'Taux participation (%)': 75.4, 'Rang national': 8 },
  { 'Région': 'Jendouba', 'Clubs affiliés': 7, 'Athlètes licenciés': 164, 'Compétitions organisées': 1, 'Médailles totales': 34, 'Or': 8, 'Argent': 12, 'Bronze': 14, 'Taux participation (%)': 73.1, 'Rang national': 9 },
  { 'Région': 'Médenine', 'Clubs affiliés': 6, 'Athlètes licenciés': 124, 'Compétitions organisées': 1, 'Médailles totales': 28, 'Or': 6, 'Argent': 10, 'Bronze': 12, 'Taux participation (%)': 71.8, 'Rang national': 10 },
];

const mockAthleteProgression = [
  { 'Athlète': 'Ahmed Ben Ali', 'Licence': 'TKD-2024-001', 'Club': 'Club Étoile Tunis', 'Ceinture actuelle': 'Noire 1er Dan', 'Ceinture début saison': 'Rouge', 'Passages réussis': 2, 'Compétitions': 8, 'Victoires': 6, 'Défaites': 2, 'Médailles': 4, 'Taux victoire (%)': 75.0, 'Points ranking': 1240 },
  { 'Athlète': 'Fatma Trabelsi', 'Licence': 'TKD-2024-002', 'Club': 'Club Sfax TKD', 'Ceinture actuelle': 'Noire 1er Dan', 'Ceinture début saison': 'Noire 1er Dan', 'Passages réussis': 0, 'Compétitions': 7, 'Victoires': 5, 'Défaites': 2, 'Médailles': 3, 'Taux victoire (%)': 71.4, 'Points ranking': 1080 },
  { 'Athlète': 'Youssef Mansouri', 'Licence': 'TKD-2024-003', 'Club': 'Club Sousse Elite', 'Ceinture actuelle': 'Noire 2e Dan', 'Ceinture début saison': 'Noire 1er Dan', 'Passages réussis': 1, 'Compétitions': 9, 'Victoires': 7, 'Défaites': 2, 'Médailles': 5, 'Taux victoire (%)': 77.8, 'Points ranking': 1420 },
  { 'Athlète': 'Sarra Khelifi', 'Licence': 'TKD-2024-004', 'Club': 'Club Bizerte TKD', 'Ceinture actuelle': 'Verte', 'Ceinture début saison': 'Jaune', 'Passages réussis': 2, 'Compétitions': 5, 'Victoires': 4, 'Défaites': 1, 'Médailles': 3, 'Taux victoire (%)': 80.0, 'Points ranking': 680 },
  { 'Athlète': 'Karim Bouazizi', 'Licence': 'TKD-2024-005', 'Club': 'Club Nabeul TKD', 'Ceinture actuelle': 'Noire 1er Dan', 'Ceinture début saison': 'Rouge', 'Passages réussis': 1, 'Compétitions': 6, 'Victoires': 3, 'Défaites': 3, 'Médailles': 2, 'Taux victoire (%)': 50.0, 'Points ranking': 720 },
  { 'Athlète': 'Leila Hamdi', 'Licence': 'TKD-2024-006', 'Club': 'Club Kairouan TKD', 'Ceinture actuelle': 'Bleue', 'Ceinture début saison': 'Verte', 'Passages réussis': 1, 'Compétitions': 4, 'Victoires': 3, 'Défaites': 1, 'Médailles': 2, 'Taux victoire (%)': 75.0, 'Points ranking': 540 },
  { 'Athlète': 'Mohamed Gharbi', 'Licence': 'TKD-2024-007', 'Club': 'Club Gafsa TKD', 'Ceinture actuelle': 'Rouge', 'Ceinture début saison': 'Bleue', 'Passages réussis': 1, 'Compétitions': 5, 'Victoires': 2, 'Défaites': 3, 'Médailles': 1, 'Taux victoire (%)': 40.0, 'Points ranking': 380 },
];

const mockFinancialReconciliation = [
  { 'Compétition / Poste': 'Championnat National Kyorugi U18', 'Type': 'Compétition', 'Frais inscrits (FCFA)': 9360, 'Frais encaissés (FCFA)': 8940, 'Remboursements (FCFA)': 120, 'Dépenses organisation (FCFA)': 4200, 'Solde net (FCFA)': 4620, 'Taux recouvrement (%)': 95.5, 'Statut': 'Réconcilié' },
  { 'Compétition / Poste': 'Open Poomsae Ligue Nord', 'Type': 'Compétition', 'Frais inscrits (FCFA)': 2960, 'Frais encaissés (FCFA)': 2820, 'Remboursements (FCFA)': 0, 'Dépenses organisation (FCFA)': 1800, 'Solde net (FCFA)': 1020, 'Taux recouvrement (%)': 95.3, 'Statut': 'Réconcilié' },
  { 'Compétition / Poste': 'Championnat National Poomsae', 'Type': 'Compétition', 'Frais inscrits (FCFA)': 8280, 'Frais encaissés (FCFA)': 7830, 'Remboursements (FCFA)': 60, 'Dépenses organisation (FCFA)': 3600, 'Solde net (FCFA)': 4170, 'Taux recouvrement (%)': 94.6, 'Statut': 'Réconcilié' },
  { 'Compétition / Poste': 'Cotisations Clubs — S1 2026', 'Type': 'Cotisation', 'Frais inscrits (FCFA)': 16200, 'Frais encaissés (FCFA)': 14850, 'Remboursements (FCFA)': 0, 'Dépenses organisation (FCFA)': 0, 'Solde net (FCFA)': 14850, 'Taux recouvrement (%)': 91.7, 'Statut': 'En cours' },
  { 'Compétition / Poste': 'Licences Athlètes — S1 2026', 'Type': 'Licence', 'Frais inscrits (FCFA)': 48120, 'Frais encaissés (FCFA)': 44640, 'Remboursements (FCFA)': 240, 'Dépenses organisation (FCFA)': 0, 'Solde net (FCFA)': 44400, 'Taux recouvrement (%)': 92.8, 'Statut': 'En cours' },
  { 'Compétition / Poste': 'Formations Arbitres & Coaches', 'Type': 'Formation', 'Frais inscrits (FCFA)': 3600, 'Frais encaissés (FCFA)': 3420, 'Remboursements (FCFA)': 0, 'Dépenses organisation (FCFA)': 2100, 'Solde net (FCFA)': 1320, 'Taux recouvrement (%)': 95.0, 'Statut': 'Réconcilié' },
  { 'Compétition / Poste': 'Coupe Interclubs Kyorugi', 'Type': 'Compétition', 'Frais inscrits (FCFA)': 5670, 'Frais encaissés (FCFA)': 0, 'Remboursements (FCFA)': 0, 'Dépenses organisation (FCFA)': 0, 'Solde net (FCFA)': 0, 'Taux recouvrement (%)': 0, 'Statut': 'À venir' },
];

// ─── Tab Config ───────────────────────────────────────────────────────────────

const TABS: { id: TabId; label: string; icon: React.ReactNode; color: string; accent: string; borderColor: string }[] = [
  { id: 'competition', label: 'Résumés Compétitions', icon: <Trophy size={16} />, color: 'text-amber-400', accent: 'bg-amber-500', borderColor: 'border-amber-500/30' },
  { id: 'regional', label: 'Performance Régionale', icon: <MapPin size={16} />, color: 'text-blue-400', accent: 'bg-blue-500', borderColor: 'border-blue-500/30' },
  { id: 'progression', label: 'Progression Athlètes', icon: <TrendingUp size={16} />, color: 'text-emerald-400', accent: 'bg-emerald-500', borderColor: 'border-emerald-500/30' },
  { id: 'financial', label: 'Réconciliation Financière', icon: <DollarSign size={16} />, color: 'text-violet-400', accent: 'bg-violet-500', borderColor: 'border-violet-500/30' },
];

// ─── KPI Summary Cards ────────────────────────────────────────────────────────

const summaryKPIs = [
  { label: 'Compétitions saison', value: '22', sub: '6 terminées · 16 planifiées', icon: Trophy, color: '#f59e0b', bg: 'from-amber-500/10 to-amber-600/5', border: 'border-amber-500/20' },
  { label: 'Régions couvertes', value: '10', sub: '148 clubs affiliés', icon: MapPin, color: '#3b82f6', bg: 'from-blue-500/10 to-blue-600/5', border: 'border-blue-500/20' },
  { label: 'Athlètes progressés', value: '1 284', sub: '+26.7% vs S-1', icon: TrendingUp, color: '#10b981', bg: 'from-emerald-500/10 to-emerald-600/5', border: 'border-emerald-500/20' },
  { label: 'Recettes totales (FCFA)', value: '82 500', sub: '93.1% recouvrement', icon: Banknote, color: '#8b5cf6', bg: 'from-violet-500/10 to-violet-600/5', border: 'border-violet-500/20' },
];

// ─── Main Component ───────────────────────────────────────────────────────────

export default function AdminFederationExportsPage() {
  const { showToast, toasts } = useToast();
  const [activeTab, setActiveTab] = useState<TabId>('competition');
  const [exportStatuses, setExportStatuses] = useState<Record<string, ExportStatus>>({});
  const [filters, setFilters] = useState<FilterState>({
    season: '2025-2026',
    dateFrom: '',
    dateTo: '',
    region: '',
    category: '',
  });
  const [showFilters, setShowFilters] = useState(false);

  const setStatus = useCallback((key: string, status: ExportStatus) => {
    setExportStatuses((prev) => ({ ...prev, [key]: status }));
  }, []);

  // ─── Export Handlers ─────────────────────────────────────────────────────

  const handleExportCompetition = useCallback(async (format: ExportFormat) => {
    const key = `competition-${format}`;
    setStatus(key, 'loading');
    try {
      const supabase = createClient();
      let rows: Record<string, unknown>[] = [];
      const { data } = await supabase
        .from('competitions')
        .select('name, type:comp_type, start_date:date_start, end_date:date_end, location, max_participants:capacity, status')
        .order('date_start', { ascending: false })
        .limit(100);
      rows = (data && data.length > 0) ? data.map((d) => ({
        'Compétition': d.name ?? '',
        'Type': d.type ?? '',
        'Date début': d.start_date ?? '',
        'Date fin': d.end_date ?? '',
        'Lieu': d.location ?? '',
        'Participants max': d.max_participants ?? 0,
        'Statut': d.status ?? '',
      })) : mockCompetitionSummaries;

      const headers = Object.keys(rows[0]);
      if (format === 'csv') {
        downloadCSV(`résumés-compétitions-${filters.season}.csv`, rowsToCSV(headers, rows));
      } else {
        downloadPDF('résumés-compétitions.pdf', 'Résumés des Compétitions — Rapport Fédéral', headers, rows, `Saison ${filters.season}`);
      }
      setStatus(key, 'done');
      showToast(`Export ${format.toUpperCase()} — Résumés Compétitions généré`, 'success');
    } catch {
      setStatus(key, 'error');
      showToast('Erreur lors de l\'export', 'error');
    }
  }, [filters.season, setStatus, showToast]);

  const handleExportRegional = useCallback(async (format: ExportFormat) => {
    const key = `regional-${format}`;
    setStatus(key, 'loading');
    try {
      const supabase = createClient();
      let rows: Record<string, unknown>[] = [];
      const { data } = await supabase
        .from('clubs')
        .select('region:district, name, status')
        .limit(200);
      rows = (data && data.length > 0) ? data.map((d) => ({
        'Région': d.region ?? '',
        'Club': d.name ?? '',
        'Statut': d.status ?? '',
      })) : mockRegionalPerformance;

      const headers = Object.keys(rows[0]);
      if (format === 'csv') {
        downloadCSV(`performance-régionale-${filters.season}.csv`, rowsToCSV(headers, rows));
      } else {
        downloadPDF('performance-régionale.pdf', 'Performance Régionale — Rapport Fédéral', headers, rows, `Saison ${filters.season}`);
      }
      setStatus(key, 'done');
      showToast(`Export ${format.toUpperCase()} — Performance Régionale généré`, 'success');
    } catch {
      setStatus(key, 'error');
      showToast('Erreur lors de l\'export', 'error');
    }
  }, [filters.season, setStatus, showToast]);

  const handleExportProgression = useCallback(async (format: ExportFormat) => {
    const key = `progression-${format}`;
    setStatus(key, 'loading');
    try {
      const supabase = createClient();
      let rows: Record<string, unknown>[] = [];
      const { data } = await supabase
        .from('user_profiles')
        .select('full_name, license_number:licence_no, role')
        .eq('role', 'athlete')
        .limit(200);
      rows = (data && data.length > 0) ? data.map((d) => ({
        'Athlète': d.full_name ?? '',
        'Licence': d.license_number ?? '',
        'Club': d.club_name ?? '',
        'Ceinture actuelle': d.belt_level ?? '',
      })) : mockAthleteProgression;

      const headers = Object.keys(rows[0]);
      if (format === 'csv') {
        downloadCSV(`progression-athlètes-${filters.season}.csv`, rowsToCSV(headers, rows));
      } else {
        downloadPDF('progression-athlètes.pdf', 'Progression des Athlètes — Rapport Fédéral', headers, rows, `Saison ${filters.season}`);
      }
      setStatus(key, 'done');
      showToast(`Export ${format.toUpperCase()} — Progression Athlètes généré`, 'success');
    } catch {
      setStatus(key, 'error');
      showToast('Erreur lors de l\'export', 'error');
    }
  }, [filters.season, setStatus, showToast]);

  const handleExportFinancial = useCallback(async (format: ExportFormat) => {
    const key = `financial-${format}`;
    setStatus(key, 'loading');
    try {
      const supabase = createClient();
      let rows: Record<string, unknown>[] = [];
      const { data } = await supabase
        .from('competition_invoices')
        .select('invoice_number, amount:total_amount, status:invoice_status, paid_at:payment_date, created_at, competitions(name)')
        .order('created_at', { ascending: false })
        .limit(200);
      rows = (data && data.length > 0) ? data.map((d) => ({
        'Poste': (d.competitions as { name?: string } | null)?.name ?? d.invoice_number ?? '',
        'Montant (FCFA)': d.amount ?? 0,
        'Statut': d.status ?? '',
        'Date paiement': d.paid_at ?? '',
        'Date création': d.created_at ?? '',
      })) : mockFinancialReconciliation;

      const headers = Object.keys(rows[0]);
      if (format === 'csv') {
        downloadCSV(`réconciliation-financière-${filters.season}.csv`, rowsToCSV(headers, rows));
      } else {
        downloadPDF('réconciliation-financière.pdf', 'Réconciliation Financière — Rapport Fédéral', headers, rows, `Saison ${filters.season}`);
      }
      setStatus(key, 'done');
      showToast(`Export ${format.toUpperCase()} — Réconciliation Financière généré`, 'success');
    } catch {
      setStatus(key, 'error');
      showToast('Erreur lors de l\'export', 'error');
    }
  }, [filters.season, setStatus, showToast]);

  const handleExport = useCallback((tab: TabId, format: ExportFormat) => {
    if (tab === 'competition') handleExportCompetition(format);
    else if (tab === 'regional') handleExportRegional(format);
    else if (tab === 'progression') handleExportProgression(format);
    else if (tab === 'financial') handleExportFinancial(format);
  }, [handleExportCompetition, handleExportRegional, handleExportProgression, handleExportFinancial]);

  // ─── Preview Data ─────────────────────────────────────────────────────────

  const previewData = {
    competition: mockCompetitionSummaries,
    regional: mockRegionalPerformance,
    progression: mockAthleteProgression,
    financial: mockFinancialReconciliation,
  };

  const currentData = previewData[activeTab];
  const currentHeaders = currentData.length > 0 ? Object.keys(currentData[0]) : [];
  const activeTabConfig = TABS.find((t) => t.id === activeTab)!;

  const csvKey = `${activeTab}-csv`;
  const pdfKey = `${activeTab}-pdf`;

  return (
    <div className="min-h-screen bg-slate-950">
      <TopBar />
      <ToastContainer toasts={toasts} />

      <div className="max-w-screen-xl mx-auto px-4 sm:px-6 py-8">

        {/* ── Header ── */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500/20 to-violet-500/20 border border-amber-500/20 flex items-center justify-center">
              <Download size={20} className="text-amber-400" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-white tracking-tight">Exports Fédéraux Agrégés</h1>
              <p className="text-slate-400 text-sm mt-0.5">Rapports consolidés — Compétitions · Régions · Athlètes · Finances</p>
            </div>
          </div>
        </div>

        {/* ── KPI Summary ── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {summaryKPIs.map((kpi) => {
            const Icon = kpi.icon;
            return (
              <div key={kpi.label} className={`bg-gradient-to-br ${kpi.bg} border ${kpi.border} rounded-2xl p-4`}>
                <div className="flex items-center gap-2 mb-3">
                  <div className="w-8 h-8 rounded-lg bg-slate-800/60 flex items-center justify-center">
                    <Icon size={16} style={{ color: kpi.color }} />
                  </div>
                  <span className="text-xs text-slate-400 font-medium">{kpi.label}</span>
                </div>
                <div className="text-2xl font-bold text-white">{kpi.value}</div>
                <div className="text-xs text-slate-500 mt-1">{kpi.sub}</div>
              </div>
            );
          })}
        </div>

        {/* ── Filters Bar ── */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 mb-6">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3 flex-wrap">
              <div className="flex items-center gap-2 bg-slate-800 border border-slate-700 rounded-xl px-3 py-2">
                <Calendar size={14} className="text-slate-400" />
                <select
                  value={filters.season}
                  onChange={(e) => setFilters((f) => ({ ...f, season: e.target.value }))}
                  className="bg-transparent text-sm text-white focus:outline-none"
                >
                  <option value="2025-2026">Saison 2025–2026</option>
                  <option value="2024-2025">Saison 2024–2025</option>
                  <option value="2023-2024">Saison 2023–2024</option>
                </select>
              </div>

              <button
                onClick={() => setShowFilters((v) => !v)}
                className="flex items-center gap-2 bg-slate-800 border border-slate-700 hover:border-slate-600 rounded-xl px-3 py-2 text-sm text-slate-300 transition-colors"
              >
                <Filter size={14} />
                Filtres avancés
                <ChevronDown size={13} className={`transition-transform ${showFilters ? 'rotate-180' : ''}`} />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500">Aperçu :</span>
              <span className="text-xs font-semibold text-white">{currentData.length} lignes</span>
            </div>
          </div>

          {showFilters && (
            <div className="mt-4 pt-4 border-t border-slate-800 grid grid-cols-2 md:grid-cols-4 gap-3">
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Date début</label>
                <input
                  type="date"
                  value={filters.dateFrom}
                  onChange={(e) => setFilters((f) => ({ ...f, dateFrom: e.target.value }))}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-slate-500"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Date fin</label>
                <input
                  type="date"
                  value={filters.dateTo}
                  onChange={(e) => setFilters((f) => ({ ...f, dateTo: e.target.value }))}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-slate-500"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Région</label>
                <select
                  value={filters.region}
                  onChange={(e) => setFilters((f) => ({ ...f, region: e.target.value }))}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-slate-500"
                >
                  <option value="">Toutes les régions</option>
                  <option value="Grand Tunis">Grand Tunis</option>
                  <option value="Sfax">Sfax</option>
                  <option value="Sousse">Sousse</option>
                  <option value="Bizerte">Bizerte</option>
                  <option value="Nabeul">Nabeul / Cap Bon</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Catégorie</label>
                <select
                  value={filters.category}
                  onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-slate-500"
                >
                  <option value="">Toutes catégories</option>
                  <option value="U12">U12</option>
                  <option value="U14">U14</option>
                  <option value="U16">U16</option>
                  <option value="U18">U18</option>
                  <option value="U21">U21</option>
                  <option value="Senior">Senior</option>
                  <option value="Vétéran">Vétéran</option>
                </select>
              </div>
            </div>
          )}
        </div>

        {/* ── Tabs ── */}
        <div className="flex gap-2 mb-6 overflow-x-auto pb-1">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium whitespace-nowrap transition-all ${
                activeTab === tab.id
                  ? 'bg-slate-800 border border-slate-600 text-white' :'text-slate-400 hover:text-slate-300 hover:bg-slate-900 border border-transparent'
              }`}
            >
              <span className={activeTab === tab.id ? tab.color : ''}>{tab.icon}</span>
              {tab.label}
            </button>
          ))}
        </div>

        {/* ── Report Panel ── */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">

          {/* Panel Header */}
          <div className={`border-b border-slate-800 p-5`}>
            <div className="flex items-center justify-between flex-wrap gap-4">
              <div className="flex items-center gap-3">
                <div className={`w-9 h-9 rounded-xl bg-slate-800 border ${activeTabConfig.borderColor} flex items-center justify-center`}>
                  <span className={activeTabConfig.color}>{activeTabConfig.icon}</span>
                </div>
                <div>
                  <h2 className="text-base font-semibold text-white">{activeTabConfig.label}</h2>
                  <p className="text-xs text-slate-400 mt-0.5">Saison {filters.season} · {currentData.length} enregistrements</p>
                </div>
              </div>

              {/* Export Buttons */}
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleExport(activeTab, 'csv')}
                  disabled={exportStatuses[csvKey] === 'loading'}
                  className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 disabled:cursor-not-allowed text-white text-sm font-medium px-4 py-2 rounded-xl transition-colors"
                >
                  {exportStatuses[csvKey] === 'loading' ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : exportStatuses[csvKey] === 'done' ? (
                    <CheckCircle2 size={14} />
                  ) : exportStatuses[csvKey] === 'error' ? (
                    <AlertCircle size={14} />
                  ) : (
                    <FileSpreadsheet size={14} />
                  )}
                  CSV
                </button>
                <button
                  onClick={() => handleExport(activeTab, 'pdf')}
                  disabled={exportStatuses[pdfKey] === 'loading'}
                  className="flex items-center gap-2 bg-rose-600 hover:bg-rose-500 disabled:opacity-60 disabled:cursor-not-allowed text-white text-sm font-medium px-4 py-2 rounded-xl transition-colors"
                >
                  {exportStatuses[pdfKey] === 'loading' ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : exportStatuses[pdfKey] === 'done' ? (
                    <CheckCircle2 size={14} />
                  ) : exportStatuses[pdfKey] === 'error' ? (
                    <AlertCircle size={14} />
                  ) : (
                    <FileText size={14} />
                  )}
                  PDF
                </button>
              </div>
            </div>
          </div>

          {/* Tab-specific summary stats */}
          <div className="px-5 py-4 border-b border-slate-800/60">
            {activeTab === 'competition' && (
              <div className="flex gap-6 flex-wrap">
                <div className="text-center"><div className="text-lg font-bold text-white">22</div><div className="text-xs text-slate-400">Compétitions</div></div>
                <div className="text-center"><div className="text-lg font-bold text-amber-400">6</div><div className="text-xs text-slate-400">Terminées</div></div>
                <div className="text-center"><div className="text-lg font-bold text-blue-400">16</div><div className="text-xs text-slate-400">Planifiées</div></div>
                <div className="text-center"><div className="text-lg font-bold text-emerald-400">1 936</div><div className="text-xs text-slate-400">Bouts disputés</div></div>
                <div className="text-center"><div className="text-lg font-bold text-violet-400">306</div><div className="text-xs text-slate-400">Médailles décernées</div></div>
              </div>
            )}
            {activeTab === 'regional' && (
              <div className="flex gap-6 flex-wrap">
                <div className="text-center"><div className="text-lg font-bold text-white">10</div><div className="text-xs text-slate-400">Régions</div></div>
                <div className="text-center"><div className="text-lg font-bold text-blue-400">148</div><div className="text-xs text-slate-400">Clubs affiliés</div></div>
                <div className="text-center"><div className="text-lg font-bold text-emerald-400">4 760</div><div className="text-xs text-slate-400">Athlètes</div></div>
                <div className="text-center"><div className="text-lg font-bold text-amber-400">1 173</div><div className="text-xs text-slate-400">Médailles totales</div></div>
                <div className="text-center"><div className="text-lg font-bold text-violet-400">82.0%</div><div className="text-xs text-slate-400">Taux participation moy.</div></div>
              </div>
            )}
            {activeTab === 'progression' && (
              <div className="flex gap-6 flex-wrap">
                <div className="text-center"><div className="text-lg font-bold text-white">4 812</div><div className="text-xs text-slate-400">Athlètes licenciés</div></div>
                <div className="text-center"><div className="text-lg font-bold text-emerald-400">1 284</div><div className="text-xs text-slate-400">Passages réussis</div></div>
                <div className="text-center"><div className="text-lg font-bold text-amber-400">68.4%</div><div className="text-xs text-slate-400">Taux victoire moyen</div></div>
                <div className="text-center"><div className="text-lg font-bold text-blue-400">89.8%</div><div className="text-xs text-slate-400">Taux rétention</div></div>
              </div>
            )}
            {activeTab === 'financial' && (
              <div className="flex gap-6 flex-wrap">
                <div className="text-center"><div className="text-lg font-bold text-white">94 190</div><div className="text-xs text-slate-400">Frais inscrits (FCFA)</div></div>
                <div className="text-center"><div className="text-lg font-bold text-emerald-400">82 500</div><div className="text-xs text-slate-400">Encaissés (FCFA)</div></div>
                <div className="text-center"><div className="text-lg font-bold text-rose-400">420</div><div className="text-xs text-slate-400">Remboursements (FCFA)</div></div>
                <div className="text-center"><div className="text-lg font-bold text-amber-400">93.1%</div><div className="text-xs text-slate-400">Taux recouvrement</div></div>
                <div className="text-center"><div className="text-lg font-bold text-violet-400">65 380</div><div className="text-xs text-slate-400">Solde net (FCFA)</div></div>
              </div>
            )}
          </div>

          {/* Data Preview Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-800">
                  {currentHeaders.map((h) => (
                    <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {currentData.map((row, i) => (
                  <tr key={i} className="border-b border-slate-800/50 hover:bg-slate-800/30 transition-colors">
                    {currentHeaders.map((h) => {
                      const val = row[h];
                      const isStatus = h === 'Statut';
                      const statusColors: Record<string, string> = {
                        'Terminée': 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
                        'Réconcilié': 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
                        'En cours': 'bg-blue-500/10 text-blue-400 border-blue-500/20',
                        'Planifiée': 'bg-amber-500/10 text-amber-400 border-amber-500/20',
                        'À venir': 'bg-slate-500/10 text-slate-400 border-slate-500/20',
                      };
                      return (
                        <td key={h} className="px-4 py-3 text-slate-300 whitespace-nowrap">
                          {isStatus && typeof val === 'string' && statusColors[val] ? (
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${statusColors[val]}`}>
                              {val}
                            </span>
                          ) : (
                            String(val ?? '')
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Footer */}
          <div className="px-5 py-3 border-t border-slate-800 flex items-center justify-between">
            <span className="text-xs text-slate-500">Aperçu des données · Saison {filters.season}</span>
            <div className="flex items-center gap-3">
              <button
                onClick={() => handleExport(activeTab, 'csv')}
                disabled={exportStatuses[csvKey] === 'loading'}
                className="flex items-center gap-1.5 text-xs text-emerald-400 hover:text-emerald-300 disabled:opacity-50 transition-colors"
              >
                <FileSpreadsheet size={12} />
                Télécharger CSV
              </button>
              <span className="text-slate-700">·</span>
              <button
                onClick={() => handleExport(activeTab, 'pdf')}
                disabled={exportStatuses[pdfKey] === 'loading'}
                className="flex items-center gap-1.5 text-xs text-rose-400 hover:text-rose-300 disabled:opacity-50 transition-colors"
              >
                <FileText size={12} />
                Imprimer PDF
              </button>
            </div>
          </div>
        </div>

        {/* ── All Reports Quick Export ── */}
        <div className="mt-6 bg-slate-900 border border-slate-800 rounded-2xl p-5">
          <div className="flex items-center justify-between flex-wrap gap-4">
            <div>
              <h3 className="text-sm font-semibold text-white">Export global — Tous les rapports</h3>
              <p className="text-xs text-slate-400 mt-0.5">Générer les 4 rapports fédéraux en une seule opération</p>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={() => {
                  handleExportCompetition('csv');
                  handleExportRegional('csv');
                  handleExportProgression('csv');
                  handleExportFinancial('csv');
                }}
                className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-sm font-medium px-4 py-2 rounded-xl transition-colors"
              >
                <FileSpreadsheet size={14} className="text-emerald-400" />
                Tout exporter CSV
              </button>
              <button
                onClick={() => {
                  handleExportCompetition('pdf');
                  handleExportRegional('pdf');
                  handleExportProgression('pdf');
                  handleExportFinancial('pdf');
                }}
                className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-sm font-medium px-4 py-2 rounded-xl transition-colors"
              >
                <FileText size={14} className="text-rose-400" />
                Tout exporter PDF
              </button>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
