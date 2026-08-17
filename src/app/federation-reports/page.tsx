'use client';
import React, { useState, useCallback, useEffect } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { FileText, FileSpreadsheet, Filter, Search, Trophy, Users, CreditCard, Loader2, CheckCircle2, AlertCircle, FileDown, BarChart2, ChevronDown, X, ClipboardList, Medal, Banknote, UserCheck, AlertTriangle, Hash,  } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type ReportTab = 'competition' | 'payment' | 'athlete';
type ExportFormat = 'csv' | 'pdf';
type ExportStatus = 'idle' | 'loading' | 'done' | 'error';

interface DateFilters {
  dateFrom: string;
  dateTo: string;
  competition: string;
  club: string;
  ligue: string;
  status: string;
  search: string;
}

interface CompetitionReportRow {
  competition: string;
  date: string;
  discipline: string;
  location: string;
  total_athletes: number;
  total_clubs: number;
  total_entries: number;
  paid_entries: number;
  pending_entries: number;
  gold: number;
  silver: number;
  bronze: number;
  revenue: string;
  status: string;
}

interface PaymentReportRow {
  athlete: string;
  license: string;
  club: string;
  competition: string;
  amount: string;
  method: string;
  reference: string;
  date: string;
  status: string;
  verified_by: string;
}

interface AthleteReportRow {
  full_name: string;
  license: string;
  club: string;
  ligue: string;
  belt: string;
  gender: string;
  birth_year: string;
  license_status: string;
  competitions: number;
  medals: number;
  points: number;
  last_competition: string;
  status: string;
}

// ─── Mock Data ────────────────────────────────────────────────────────────────

const MOCK_COMPETITION_REPORT: CompetitionReportRow[] = [
  { competition: 'Championnat National U18', date: '14/04/2026', discipline: 'Kyorugi', location: 'Tunis', total_athletes: 128, total_clubs: 24, total_entries: 142, paid_entries: 138, pending_entries: 4, gold: 8, silver: 8, bronze: 16, revenue: '7 100 TND', status: 'Terminé' },
  { competition: 'Championnat National Poomsae', date: '04/05/2026', discipline: 'Poomsae', location: 'Sousse', total_athletes: 96, total_clubs: 18, total_entries: 110, paid_entries: 105, pending_entries: 5, gold: 6, silver: 6, bronze: 12, revenue: '5 500 TND', status: 'Terminé' },
  { competition: 'Open Ligue Sfax', date: '22/03/2026', discipline: 'Kyorugi', location: 'Sfax', total_athletes: 64, total_clubs: 12, total_entries: 72, paid_entries: 70, pending_entries: 2, gold: 4, silver: 4, bronze: 8, revenue: '3 600 TND', status: 'Terminé' },
  { competition: 'Coupe Interclubs', date: '10/05/2026', discipline: 'Kyorugi', location: 'Monastir', total_athletes: 80, total_clubs: 16, total_entries: 88, paid_entries: 82, pending_entries: 6, gold: 5, silver: 5, bronze: 10, revenue: '4 400 TND', status: 'En cours' },
  { competition: 'Championnat Régional Nord', date: '28/05/2026', discipline: 'Poomsae', location: 'Bizerte', total_athletes: 48, total_clubs: 10, total_entries: 54, paid_entries: 40, pending_entries: 14, gold: 3, silver: 3, bronze: 6, revenue: '2 700 TND', status: 'Planifié' },
  { competition: 'Grand Prix Tunis', date: '15/06/2026', discipline: 'Kyorugi', location: 'Tunis', total_athletes: 0, total_clubs: 0, total_entries: 22, paid_entries: 18, pending_entries: 4, gold: 0, silver: 0, bronze: 0, revenue: '1 100 TND', status: 'Planifié' },
];

const MOCK_PAYMENT_REPORT: PaymentReportRow[] = [
  { athlete: 'Ahmed Ben Ali', license: 'TKD-2024-001', club: 'Club Étoile Tunis', competition: 'Championnat National U18', amount: '50 TND', method: 'Virement', reference: 'VIR-2026-0041', date: '01/04/2026', status: 'Vérifié', verified_by: 'Admin Fédération' },
  { athlete: 'Fatma Trabelsi', license: 'TKD-2024-002', club: 'Club Sfax TKD', competition: 'Open Ligue Sfax', amount: '50 TND', method: 'Mobile Money', reference: 'MM-2026-0087', date: '10/03/2026', status: 'Vérifié', verified_by: 'Admin Fédération' },
  { athlete: 'Youssef Mansouri', license: 'TKD-2024-003', club: 'Club Sousse Elite', competition: 'Championnat National Poomsae', amount: '50 TND', method: 'Espèces', reference: 'ESP-2026-0023', date: '20/04/2026', status: 'Vérifié', verified_by: 'Staff Sousse' },
  { athlete: 'Sarra Khelifi', license: 'TKD-2024-004', club: 'Club Bizerte TKD', competition: 'Championnat National Poomsae', amount: '50 TND', method: 'Chèque', reference: 'CHQ-2026-0012', date: '20/04/2026', status: 'Vérifié', verified_by: 'Admin Fédération' },
  { athlete: 'Karim Bouazizi', license: 'TKD-2024-005', club: 'Club Nabeul TKD', competition: 'Championnat National U18', amount: '50 TND', method: 'Virement', reference: 'VIR-2026-0042', date: '02/04/2026', status: 'Vérifié', verified_by: 'Admin Fédération' },
  { athlete: 'Nour Hamdi', license: 'TKD-2024-006', club: 'Club Ariana TKD', competition: 'Championnat National Poomsae', amount: '50 TND', method: 'Mobile Money', reference: 'MM-2026-0091', date: '21/04/2026', status: 'En attente', verified_by: '—' },
  { athlete: 'Bilel Chaabane', license: 'TKD-2024-007', club: 'Club Monastir TKD', competition: 'Championnat National U18', amount: '50 TND', method: 'Virement', reference: 'VIR-2026-0043', date: '03/04/2026', status: 'Vérifié', verified_by: 'Admin Fédération' },
  { athlete: 'Ines Belhaj', license: 'TKD-2024-008', club: 'Club Gafsa TKD', competition: 'Open Ligue Sfax', amount: '50 TND', method: 'Espèces', reference: 'ESP-2026-0031', date: '11/03/2026', status: 'Vérifié', verified_by: 'Staff Sfax' },
  { athlete: 'Mohamed Gharbi', license: 'TKD-2024-009', club: 'Club Gafsa TKD', competition: 'Coupe Interclubs', amount: '50 TND', method: 'Mobile Money', reference: 'MM-2026-0104', date: '28/04/2026', status: 'Vérifié', verified_by: 'Admin Fédération' },
  { athlete: 'Leila Hamdi', license: 'TKD-2024-010', club: 'Club Kairouan TKD', competition: 'Championnat National Poomsae', amount: '50 TND', method: 'Chèque', reference: 'CHQ-2026-0015', date: '22/04/2026', status: 'Rejeté', verified_by: 'Admin Fédération' },
  { athlete: 'Rami Jebali', license: 'TKD-2024-011', club: 'Club Ariana TKD', competition: 'Coupe Interclubs', amount: '50 TND', method: 'Virement', reference: 'VIR-2026-0055', date: '29/04/2026', status: 'En attente', verified_by: '—' },
  { athlete: 'Hana Dridi', license: 'TKD-2024-012', club: 'Club Étoile Tunis', competition: 'Championnat National U18', amount: '50 TND', method: 'Mobile Money', reference: 'MM-2026-0112', date: '04/04/2026', status: 'Vérifié', verified_by: 'Admin Fédération' },
];

const MOCK_ATHLETE_REPORT: AthleteReportRow[] = [
  { full_name: 'Ahmed Ben Ali', license: 'TKD-2024-001', club: 'Club Étoile Tunis', ligue: 'Ligue Tunis', belt: 'Noire 1er Dan', gender: 'H', birth_year: '2008', license_status: 'Valide', competitions: 8, medals: 4, points: 1240, last_competition: '14/04/2026', status: 'Actif' },
  { full_name: 'Fatma Trabelsi', license: 'TKD-2024-002', club: 'Club Sfax TKD', ligue: 'Ligue Sfax', belt: 'Noire 1er Dan', gender: 'F', birth_year: '2001', license_status: 'Valide', competitions: 7, medals: 3, points: 1080, last_competition: '22/03/2026', status: 'Actif' },
  { full_name: 'Youssef Mansouri', license: 'TKD-2024-003', club: 'Club Sousse Elite', ligue: 'Ligue Sousse', belt: 'Noire 2e Dan', gender: 'H', birth_year: '1999', license_status: 'Valide', competitions: 9, medals: 5, points: 1420, last_competition: '04/05/2026', status: 'Actif' },
  { full_name: 'Sarra Khelifi', license: 'TKD-2024-004', club: 'Club Bizerte TKD', ligue: 'Ligue Nord', belt: 'Verte', gender: 'F', birth_year: '2011', license_status: 'Valide', competitions: 5, medals: 3, points: 980, last_competition: '04/05/2026', status: 'Actif' },
  { full_name: 'Karim Bouazizi', license: 'TKD-2024-005', club: 'Club Nabeul TKD', ligue: 'Ligue Cap Bon', belt: 'Noire 1er Dan', gender: 'H', birth_year: '2005', license_status: 'Valide', competitions: 6, medals: 2, points: 720, last_competition: '14/04/2026', status: 'Actif' },
  { full_name: 'Nour Hamdi', license: 'TKD-2024-006', club: 'Club Ariana TKD', ligue: 'Ligue Tunis', belt: 'Noire 1er Dan', gender: 'F', birth_year: '2008', license_status: 'Valide', competitions: 6, medals: 2, points: 690, last_competition: '04/05/2026', status: 'Actif' },
  { full_name: 'Bilel Chaabane', license: 'TKD-2024-007', club: 'Club Monastir TKD', ligue: 'Ligue Centre', belt: 'Noire 2e Dan', gender: 'H', birth_year: '1998', license_status: 'Valide', competitions: 7, medals: 2, points: 480, last_competition: '14/04/2026', status: 'Actif' },
  { full_name: 'Ines Belhaj', license: 'TKD-2024-008', club: 'Club Gafsa TKD', ligue: 'Ligue Sud', belt: 'Rouge', gender: 'F', birth_year: '2005', license_status: 'Expirée', competitions: 5, medals: 1, points: 310, last_competition: '22/03/2026', status: 'Actif' },
  { full_name: 'Mohamed Gharbi', license: 'TKD-2024-009', club: 'Club Gafsa TKD', ligue: 'Ligue Sud', belt: 'Rouge', gender: 'H', birth_year: '2005', license_status: 'Valide', competitions: 5, medals: 1, points: 380, last_competition: '10/05/2026', status: 'Actif' },
  { full_name: 'Leila Hamdi', license: 'TKD-2024-010', club: 'Club Kairouan TKD', ligue: 'Ligue Centre', belt: 'Bleue', gender: 'F', birth_year: '2002', license_status: 'Suspendue', competitions: 4, medals: 2, points: 540, last_competition: '04/05/2026', status: 'Suspendu' },
  { full_name: 'Rami Jebali', license: 'TKD-2024-011', club: 'Club Ariana TKD', ligue: 'Ligue Tunis', belt: 'Jaune', gender: 'H', birth_year: '2012', license_status: 'Valide', competitions: 2, medals: 0, points: 120, last_competition: '10/05/2026', status: 'Actif' },
  { full_name: 'Hana Dridi', license: 'TKD-2024-012', club: 'Club Étoile Tunis', ligue: 'Ligue Tunis', belt: 'Noire 1er Dan', gender: 'F', birth_year: '2007', license_status: 'Valide', competitions: 6, medals: 3, points: 870, last_competition: '14/04/2026', status: 'Actif' },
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
  const lines = [headers.join(',')];
  for (const row of rows) {
    lines.push(headers.map((h) => escapeCSV(row[h])).join(','));
  }
  return lines.join('\n');
}

function downloadCSV(content: string, filename: string) {
  const blob = new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function downloadPDF(title: string, subtitle: string, headers: string[], rows: string[][], filename: string) {
  const now = new Date().toLocaleDateString('fr-FR');
  const tableRows = rows
    .map((r) => `<tr>${r.map((c) => `<td style="padding:6px 10px;border-bottom:1px solid #e5e7eb;font-size:10px;">${c}</td>`).join('')}</tr>`)
    .join('');
  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${title}</title>
  <style>
    body{font-family:'DM Sans',sans-serif;margin:32px;color:#1e293b;}
    .header{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:24px;padding-bottom:16px;border-bottom:2px solid #1e3a5f;}
    h1{font-size:20px;font-weight:700;color:#1e3a5f;margin:0 0 4px;}
    .subtitle{font-size:12px;color:#64748b;}
    .meta{font-size:11px;color:#94a3b8;text-align:right;}
    .summary{display:flex;gap:16px;margin-bottom:20px;}
    .kpi{background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:10px 16px;flex:1;}
    .kpi-label{font-size:10px;color:#64748b;text-transform:uppercase;letter-spacing:0.05em;}
    .kpi-value{font-size:18px;font-weight:700;color:#1e3a5f;margin-top:2px;}
    table{width:100%;border-collapse:collapse;}
    th{background:#1e3a5f;color:#fff;padding:8px 10px;font-size:10px;text-align:left;font-weight:600;}
    tr:nth-child(even){background:#f8fafc;}
    .footer{margin-top:24px;padding-top:12px;border-top:1px solid #e2e8f0;font-size:10px;color:#94a3b8;display:flex;justify-content:space-between;}
  </style>
  </head><body>
  <div class="header">
    <div><h1>${title}</h1><div class="subtitle">${subtitle}</div></div>
    <div class="meta">Généré le ${now}<br/>TKD365 — Fédération</div>
  </div>
  <table><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${tableRows}</tbody></table>
  <div class="footer"><span>TKD365 — Rapport Fédéral Officiel</span><span>Total : ${rows.length} enregistrement(s)</span></div>
  </body></html>`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, '_blank');
  if (win) {
    win.onload = () => {
      win.print();
      URL.revokeObjectURL(url);
    };
  }
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function FederationReportsPage() {
  const { addToast } = useToast();
  const { user } = useAuth();

  const [activeTab, setActiveTab] = useState<ReportTab>('competition');
  const [filters, setFilters] = useState<DateFilters>({
    dateFrom: '',
    dateTo: '',
    competition: '',
    club: '',
    ligue: '',
    status: '',
    search: '',
  });
  const [showFilters, setShowFilters] = useState(true);
  const [exportStatus, setExportStatus] = useState<ExportStatus>('idle');
  const [customSummary, setCustomSummary] = useState('');
  const [previewRows, setPreviewRows] = useState(10);

  // ─── Filtered Data ──────────────────────────────────────────────────────────

  const filteredCompetitions = MOCK_COMPETITION_REPORT.filter((r) => {
    const q = filters.search.toLowerCase();
    return (
      (!q || r.competition.toLowerCase().includes(q) || r.location.toLowerCase().includes(q) || r.discipline.toLowerCase().includes(q)) &&
      (!filters.competition || r.competition === filters.competition) &&
      (!filters.status || r.status === filters.status)
    );
  });

  const filteredPayments = MOCK_PAYMENT_REPORT.filter((r) => {
    const q = filters.search.toLowerCase();
    return (
      (!q || r.athlete.toLowerCase().includes(q) || r.license.toLowerCase().includes(q) || r.club.toLowerCase().includes(q) || r.reference.toLowerCase().includes(q)) &&
      (!filters.competition || r.competition === filters.competition) &&
      (!filters.club || r.club === filters.club) &&
      (!filters.status || r.status === filters.status)
    );
  });

  const filteredAthletes = MOCK_ATHLETE_REPORT.filter((r) => {
    const q = filters.search.toLowerCase();
    return (
      (!q || r.full_name.toLowerCase().includes(q) || r.license.toLowerCase().includes(q) || r.club.toLowerCase().includes(q)) &&
      (!filters.club || r.club === filters.club) &&
      (!filters.ligue || r.ligue === filters.ligue) &&
      (!filters.status || r.status === filters.status)
    );
  });

  // ─── KPI Summaries ──────────────────────────────────────────────────────────

  const competitionKPIs = {
    total: filteredCompetitions.length,
    totalAthletes: filteredCompetitions.reduce((s, r) => s + r.total_athletes, 0),
    totalEntries: filteredCompetitions.reduce((s, r) => s + r.total_entries, 0),
    totalMedals: filteredCompetitions.reduce((s, r) => s + r.gold + r.silver + r.bronze, 0),
  };

  const paymentKPIs = {
    total: filteredPayments.length,
    verified: filteredPayments.filter((r) => r.status === 'Vérifié').length,
    pending: filteredPayments.filter((r) => r.status === 'En attente').length,
    rejected: filteredPayments.filter((r) => r.status === 'Rejeté').length,
  };

  const athleteKPIs = {
    total: filteredAthletes.length,
    active: filteredAthletes.filter((r) => r.status === 'Actif').length,
    licensed: filteredAthletes.filter((r) => r.license_status === 'Valide').length,
    totalMedals: filteredAthletes.reduce((s, r) => s + r.medals, 0),
  };

  // ─── Export Handlers ────────────────────────────────────────────────────────

  const handleExport = useCallback(
    async (format: ExportFormat) => {
      setExportStatus('loading');
      await new Promise((r) => setTimeout(r, 600));

      try {
        const now = new Date().toISOString().slice(0, 10);

        if (activeTab === 'competition') {
          const headers = ['Compétition', 'Date', 'Discipline', 'Lieu', 'Athlètes', 'Clubs', 'Inscriptions', 'Payées', 'En attente', 'Or', 'Argent', 'Bronze', 'Revenus', 'Statut'];
          const rows = filteredCompetitions.map((r) => ({
            Compétition: r.competition, Date: r.date, Discipline: r.discipline, Lieu: r.location,
            Athlètes: r.total_athletes, Clubs: r.total_clubs, Inscriptions: r.total_entries,
            Payées: r.paid_entries, 'En attente': r.pending_entries,
            Or: r.gold, Argent: r.silver, Bronze: r.bronze, Revenus: r.revenue, Statut: r.status,
          }));
          if (format === 'csv') {
            downloadCSV(rowsToCSV(headers, rows), `rapport-competitions-${now}.csv`);
          } else {
            const pdfRows = filteredCompetitions.map((r) => [r.competition, r.date, r.discipline, r.location, String(r.total_athletes), String(r.total_entries), r.revenue, r.status]);
            downloadPDF('Rapport Compétitions — Fédération', `${filteredCompetitions.length} compétition(s) • Généré le ${now}`, ['Compétition', 'Date', 'Discipline', 'Lieu', 'Athlètes', 'Inscriptions', 'Revenus', 'Statut'], pdfRows, `rapport-competitions-${now}.pdf`);
          }
        } else if (activeTab === 'payment') {
          const headers = ['Athlète', 'Licence', 'Club', 'Compétition', 'Montant', 'Méthode', 'Référence', 'Date', 'Statut', 'Vérifié par'];
          const rows = filteredPayments.map((r) => ({
            Athlète: r.athlete, Licence: r.license, Club: r.club, Compétition: r.competition,
            Montant: r.amount, Méthode: r.method, Référence: r.reference, Date: r.date,
            Statut: r.status, 'Vérifié par': r.verified_by,
          }));
          if (format === 'csv') {
            downloadCSV(rowsToCSV(headers, rows), `rapport-paiements-${now}.csv`);
          } else {
            const pdfRows = filteredPayments.map((r) => [r.athlete, r.license, r.club, r.competition, r.amount, r.method, r.date, r.status]);
            downloadPDF('Rapport Paiements — Fédération', `${filteredPayments.length} paiement(s) • Généré le ${now}`, ['Athlète', 'Licence', 'Club', 'Compétition', 'Montant', 'Méthode', 'Date', 'Statut'], pdfRows, `rapport-paiements-${now}.pdf`);
          }
        } else {
          const headers = ['Nom', 'Licence', 'Club', 'Ligue', 'Ceinture', 'Genre', 'Naissance', 'Licence Statut', 'Compétitions', 'Médailles', 'Points', 'Dernière Compét.', 'Statut'];
          const rows = filteredAthletes.map((r) => ({
            Nom: r.full_name, Licence: r.license, Club: r.club, Ligue: r.ligue,
            Ceinture: r.belt, Genre: r.gender, Naissance: r.birth_year,
            'Licence Statut': r.license_status, Compétitions: r.competitions,
            Médailles: r.medals, Points: r.points, 'Dernière Compét.': r.last_competition, Statut: r.status,
          }));
          if (format === 'csv') {
            downloadCSV(rowsToCSV(headers, rows), `rapport-athletes-${now}.csv`);
          } else {
            const pdfRows = filteredAthletes.map((r) => [r.full_name, r.license, r.club, r.ligue, r.belt, r.license_status, String(r.competitions), String(r.medals), String(r.points), r.status]);
            downloadPDF('Rapport Athlètes — Fédération', `${filteredAthletes.length} athlète(s) • Généré le ${now}`, ['Nom', 'Licence', 'Club', 'Ligue', 'Ceinture', 'Licence', 'Compétitions', 'Médailles', 'Points', 'Statut'], pdfRows, `rapport-athletes-${now}.pdf`);
          }
        }

        // Log to audit
        try {
          const supabase = createClient();
          await supabase.from('audit_logs').insert({
            user_id: user?.id ?? null,
            action: 'export',
            entity_type: 'federation_report',
            entity_id: null,
            description: `Rapport ${activeTab} exporté en ${format.toUpperCase()} — ${filteredCompetitions.length + filteredPayments.length + filteredAthletes.length} lignes`,
            status: 'success',
            metadata: { tab: activeTab, format, filters: JSON.stringify(filters) },
          });
        } catch { /* non-blocking */ }

        setExportStatus('done');
        addToast({ type: 'success', message: `Rapport exporté en ${format.toUpperCase()} avec succès` });
        setTimeout(() => setExportStatus('idle'), 2500);
      } catch {
        setExportStatus('error');
        addToast({ type: 'error', message: 'Erreur lors de l\'export du rapport' });
        setTimeout(() => setExportStatus('idle'), 3000);
      }
    },
    [activeTab, filteredCompetitions, filteredPayments, filteredAthletes, filters, user, addToast]
  );

  const resetFilters = () => {
    setFilters({ dateFrom: '', dateTo: '', competition: '', club: '', ligue: '', status: '', search: '' });
  };

  const activeFilterCount = Object.values(filters).filter(Boolean).length;

  // ─── Tab Config ─────────────────────────────────────────────────────────────

  const tabs: { id: ReportTab; label: string; icon: React.ReactNode; count: number }[] = [
    { id: 'competition', label: 'Compétitions', icon: <Trophy className="w-4 h-4" />, count: filteredCompetitions.length },
    { id: 'payment', label: 'Paiements', icon: <CreditCard className="w-4 h-4" />, count: filteredPayments.length },
    { id: 'athlete', label: 'Athlètes', icon: <Users className="w-4 h-4" />, count: filteredAthletes.length },
  ];

  // ─── Unique filter options ──────────────────────────────────────────────────

  const competitionOptions = [...new Set(MOCK_COMPETITION_REPORT.map((r) => r.competition))];
  const clubOptions = [...new Set([...MOCK_PAYMENT_REPORT.map((r) => r.club), ...MOCK_ATHLETE_REPORT.map((r) => r.club)])];
  const ligueOptions = [...new Set(MOCK_ATHLETE_REPORT.map((r) => r.ligue))];

  const competitionStatusOptions = ['Terminé', 'En cours', 'Planifié'];
  const paymentStatusOptions = ['Vérifié', 'En attente', 'Rejeté'];
  const athleteStatusOptions = ['Actif', 'Suspendu', 'Inactif'];

  const statusOptions =
    activeTab === 'competition' ? competitionStatusOptions :
    activeTab === 'payment' ? paymentStatusOptions :
    athleteStatusOptions;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer />

      <div className="max-w-screen-2xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-8">

        {/* ── Page Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4 mb-6 sm:mb-8">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center flex-shrink-0">
                <FileText className="w-4 h-4 text-white" />
              </div>
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900" style={{ fontFamily: 'DM Sans, sans-serif' }}>
                Rapports Fédération
              </h1>
            </div>
            <p className="text-xs sm:text-sm text-slate-500 ml-10">
              Générez et exportez des rapports en CSV ou PDF
            </p>
          </div>

          {/* Export Buttons */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => handleExport('csv')}
              disabled={exportStatus === 'loading'}
              className="flex items-center gap-2 px-3 sm:px-4 py-2.5 sm:py-2 bg-emerald-600 hover:bg-emerald-700 active:scale-95 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-all min-h-[44px] sm:min-h-0"
            >
              {exportStatus === 'loading' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : exportStatus === 'done' ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <FileSpreadsheet className="w-4 h-4" />
              )}
              <span className="hidden sm:inline">Exporter </span>CSV
            </button>
            <button
              onClick={() => handleExport('pdf')}
              disabled={exportStatus === 'loading'}
              className="flex items-center gap-2 px-3 sm:px-4 py-2.5 sm:py-2 bg-rose-600 hover:bg-rose-700 active:scale-95 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-all min-h-[44px] sm:min-h-0"
            >
              {exportStatus === 'loading' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileDown className="w-4 h-4" />
              )}
              <span className="hidden sm:inline">Exporter </span>PDF
            </button>
          </div>
        </div>

        {/* ── Tabs ── */}
        <div className="flex items-center gap-1 mb-6 bg-white border border-slate-200 rounded-xl p-1 w-full sm:w-fit overflow-x-auto">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => { setActiveTab(tab.id); resetFilters(); }}
              className={`flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2.5 sm:py-2 rounded-lg text-xs sm:text-sm font-medium transition-all whitespace-nowrap flex-1 sm:flex-none justify-center min-h-[44px] sm:min-h-0 ${
                activeTab === tab.id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {tab.icon}
              {tab.label}
              <span className={`text-xs px-1.5 py-0.5 rounded-full font-semibold ${
                activeTab === tab.id ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
              }`}>
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        {/* ── KPI Strip ── */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 mb-6">
          {activeTab === 'competition' && (
            <>
              <KpiCard icon={<Trophy className="w-5 h-5 text-orange-500" />} label="Compétitions" value={competitionKPIs.total} bg="bg-orange-50" />
              <KpiCard icon={<Users className="w-5 h-5 text-blue-500" />} label="Athlètes total" value={competitionKPIs.totalAthletes} bg="bg-blue-50" />
              <KpiCard icon={<ClipboardList className="w-5 h-5 text-violet-500" />} label="Inscriptions" value={competitionKPIs.totalEntries} bg="bg-violet-50" />
              <KpiCard icon={<Medal className="w-5 h-5 text-yellow-500" />} label="Médailles" value={competitionKPIs.totalMedals} bg="bg-yellow-50" />
            </>
          )}
          {activeTab === 'payment' && (
            <>
              <KpiCard icon={<Banknote className="w-5 h-5 text-slate-500" />} label="Total paiements" value={paymentKPIs.total} bg="bg-slate-50" />
              <KpiCard icon={<CheckCircle2 className="w-5 h-5 text-emerald-500" />} label="Vérifiés" value={paymentKPIs.verified} bg="bg-emerald-50" />
              <KpiCard icon={<AlertTriangle className="w-5 h-5 text-amber-500" />} label="En attente" value={paymentKPIs.pending} bg="bg-amber-50" />
              <KpiCard icon={<AlertCircle className="w-5 h-5 text-rose-500" />} label="Rejetés" value={paymentKPIs.rejected} bg="bg-rose-50" />
            </>
          )}
          {activeTab === 'athlete' && (
            <>
              <KpiCard icon={<Users className="w-5 h-5 text-indigo-500" />} label="Athlètes" value={athleteKPIs.total} bg="bg-indigo-50" />
              <KpiCard icon={<UserCheck className="w-5 h-5 text-emerald-500" />} label="Actifs" value={athleteKPIs.active} bg="bg-emerald-50" />
              <KpiCard icon={<Hash className="w-5 h-5 text-blue-500" />} label="Licenciés valides" value={athleteKPIs.licensed} bg="bg-blue-50" />
              <KpiCard icon={<Medal className="w-5 h-5 text-yellow-500" />} label="Médailles total" value={athleteKPIs.totalMedals} bg="bg-yellow-50" />
            </>
          )}
        </div>

        {/* ── Filters ── */}
        <div className="bg-white border border-slate-200 rounded-xl mb-6">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
            <button
              onClick={() => setShowFilters((v) => !v)}
              className="flex items-center gap-2 text-sm font-medium text-slate-700 hover:text-slate-900 min-h-[44px] sm:min-h-0"
            >
              <Filter className="w-4 h-4" />
              Filtres
              {activeFilterCount > 0 && (
                <span className="bg-indigo-600 text-white text-xs px-1.5 py-0.5 rounded-full font-semibold">
                  {activeFilterCount}
                </span>
              )}
              <ChevronDown className={`w-4 h-4 transition-transform ${showFilters ? 'rotate-180' : ''}`} />
            </button>
            {activeFilterCount > 0 && (
              <button onClick={resetFilters} className="flex items-center gap-1 text-xs text-slate-500 hover:text-rose-600 transition-colors min-h-[44px] sm:min-h-0 px-2">
                <X className="w-3 h-3" /> Réinitialiser
              </button>
            )}
          </div>

          {showFilters && (
            <div className="p-3 sm:p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* Search */}
              <div className="relative sm:col-span-2 lg:col-span-2">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="Rechercher…"
                  value={filters.search}
                  onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
                  className="w-full pl-9 pr-3 py-2.5 sm:py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 min-h-[44px] sm:min-h-0"
                />
              </div>

              {/* Date From */}
              <div>
                <label className="block text-xs text-slate-500 mb-1">Date début</label>
                <input
                  type="date"
                  value={filters.dateFrom}
                  onChange={(e) => setFilters((f) => ({ ...f, dateFrom: e.target.value }))}
                  className="w-full px-3 py-2.5 sm:py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 min-h-[44px] sm:min-h-0"
                />
              </div>

              {/* Date To */}
              <div>
                <label className="block text-xs text-slate-500 mb-1">Date fin</label>
                <input
                  type="date"
                  value={filters.dateTo}
                  onChange={(e) => setFilters((f) => ({ ...f, dateTo: e.target.value }))}
                  className="w-full px-3 py-2.5 sm:py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 min-h-[44px] sm:min-h-0"
                />
              </div>

              {/* Competition filter (competition & payment tabs) */}
              {(activeTab === 'competition' || activeTab === 'payment') && (
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Compétition</label>
                  <select
                    value={filters.competition}
                    onChange={(e) => setFilters((f) => ({ ...f, competition: e.target.value }))}
                    className="w-full px-3 py-2.5 sm:py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white min-h-[44px] sm:min-h-0"
                  >
                    <option value="">Toutes</option>
                    {competitionOptions.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
              )}

              {/* Club filter (payment & athlete tabs) */}
              {(activeTab === 'payment' || activeTab === 'athlete') && (
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Club</label>
                  <select
                    value={filters.club}
                    onChange={(e) => setFilters((f) => ({ ...f, club: e.target.value }))}
                    className="w-full px-3 py-2.5 sm:py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white min-h-[44px] sm:min-h-0"
                  >
                    <option value="">Tous</option>
                    {clubOptions.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
              )}

              {/* Ligue filter (athlete tab) */}
              {activeTab === 'athlete' && (
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Ligue</label>
                  <select
                    value={filters.ligue}
                    onChange={(e) => setFilters((f) => ({ ...f, ligue: e.target.value }))}
                    className="w-full px-3 py-2.5 sm:py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white min-h-[44px] sm:min-h-0"
                  >
                    <option value="">Toutes</option>
                    {ligueOptions.map((l) => <option key={l} value={l}>{l}</option>)}
                  </select>
                </div>
              )}

              {/* Status */}
              <div>
                <label className="block text-xs text-slate-500 mb-1">Statut</label>
                <select
                  value={filters.status}
                  onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
                  className="w-full px-3 py-2.5 sm:py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white min-h-[44px] sm:min-h-0"
                >
                  <option value="">Tous</option>
                  {statusOptions.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>
          )}
        </div>

        {/* ── Custom Summary ── */}
        <div className="bg-white border border-slate-200 rounded-xl mb-6 p-3 sm:p-4">
          <label className="block text-sm font-medium text-slate-700 mb-2">
            <BarChart2 className="w-4 h-4 inline mr-1 text-indigo-500" />
            Résumé personnalisé (inclus dans le PDF)
          </label>
          <textarea
            value={customSummary}
            onChange={(e) => setCustomSummary(e.target.value)}
            placeholder="Ajoutez des notes, observations ou un résumé exécutif à inclure dans le rapport exporté…"
            rows={3}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
          />
        </div>

        {/* ── Data Table ── */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-3 sm:px-4 py-3 border-b border-slate-100">
            <span className="text-sm font-medium text-slate-700">
              {activeTab === 'competition' && `${filteredCompetitions.length} compétition(s)`}
              {activeTab === 'payment' && `${filteredPayments.length} paiement(s)`}
              {activeTab === 'athlete' && `${filteredAthletes.length} athlète(s)`}
            </span>
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400 hidden sm:inline">Afficher</span>
              <select
                value={previewRows}
                onChange={(e) => setPreviewRows(Number(e.target.value))}
                className="text-xs border border-slate-200 rounded px-2 py-1.5 sm:py-1 focus:outline-none focus:ring-1 focus:ring-indigo-500 min-h-[36px] sm:min-h-0"
              >
                {[10, 25, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
              <span className="text-xs text-slate-400 hidden sm:inline">lignes</span>
            </div>
          </div>

          <div className="overflow-x-auto">
            {/* Competition Table */}
            {activeTab === 'competition' && (
              <table className="w-full text-sm min-w-[800px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-100">
                    {['Compétition', 'Date', 'Discipline', 'Lieu', 'Athlètes', 'Inscriptions', 'Payées', 'Or', 'Argent', 'Bronze', 'Revenus', 'Statut'].map((h) => (
                      <th key={h} className="px-3 sm:px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {filteredCompetitions.slice(0, previewRows).map((r, i) => (
                    <tr key={i} className="hover:bg-slate-50 transition-colors">
                      <td className="px-3 sm:px-4 py-3 font-medium text-slate-900 whitespace-nowrap">{r.competition}</td>
                      <td className="px-3 sm:px-4 py-3 text-slate-600 whitespace-nowrap">{r.date}</td>
                      <td className="px-3 sm:px-4 py-3">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${r.discipline === 'Kyorugi' ? 'bg-orange-100 text-orange-700' : 'bg-violet-100 text-violet-700'}`}>
                          {r.discipline}
                        </span>
                      </td>
                      <td className="px-3 sm:px-4 py-3 text-slate-600">{r.location}</td>
                      <td className="px-3 sm:px-4 py-3 text-slate-700 font-medium">{r.total_athletes}</td>
                      <td className="px-3 sm:px-4 py-3 text-slate-700">{r.total_entries}</td>
                      <td className="px-3 sm:px-4 py-3 text-emerald-600 font-medium">{r.paid_entries}</td>
                      <td className="px-3 sm:px-4 py-3 text-yellow-600 font-semibold">{r.gold}</td>
                      <td className="px-3 sm:px-4 py-3 text-slate-500 font-semibold">{r.silver}</td>
                      <td className="px-3 sm:px-4 py-3 text-amber-700 font-semibold">{r.bronze}</td>
                      <td className="px-3 sm:px-4 py-3 text-indigo-700 font-semibold whitespace-nowrap">{r.revenue}</td>
                      <td className="px-3 sm:px-4 py-3">
                        <StatusBadge status={r.status} type="competition" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {/* Payment Table */}
            {activeTab === 'payment' && (
              <table className="w-full text-sm min-w-[900px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-100">
                    {['Athlète', 'Licence', 'Club', 'Compétition', 'Montant', 'Méthode', 'Référence', 'Date', 'Statut', 'Vérifié par'].map((h) => (
                      <th key={h} className="px-3 sm:px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {filteredPayments.slice(0, previewRows).map((r, i) => (
                    <tr key={i} className="hover:bg-slate-50 transition-colors">
                      <td className="px-3 sm:px-4 py-3 font-medium text-slate-900 whitespace-nowrap">{r.athlete}</td>
                      <td className="px-3 sm:px-4 py-3 text-slate-500 font-mono text-xs">{r.license}</td>
                      <td className="px-3 sm:px-4 py-3 text-slate-600 whitespace-nowrap">{r.club}</td>
                      <td className="px-3 sm:px-4 py-3 text-slate-600 whitespace-nowrap max-w-[180px] truncate">{r.competition}</td>
                      <td className="px-3 sm:px-4 py-3 font-semibold text-indigo-700">{r.amount}</td>
                      <td className="px-3 sm:px-4 py-3">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700">{r.method}</span>
                      </td>
                      <td className="px-3 sm:px-4 py-3 text-slate-500 font-mono text-xs">{r.reference}</td>
                      <td className="px-3 sm:px-4 py-3 text-slate-600 whitespace-nowrap">{r.date}</td>
                      <td className="px-3 sm:px-4 py-3">
                        <StatusBadge status={r.status} type="payment" />
                      </td>
                      <td className="px-3 sm:px-4 py-3 text-slate-500 text-xs">{r.verified_by}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {/* Athlete Table */}
            {activeTab === 'athlete' && (
              <table className="w-full text-sm min-w-[900px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-100">
                    {['Nom', 'Licence', 'Club', 'Ligue', 'Ceinture', 'Genre', 'Licence', 'Compétitions', 'Médailles', 'Points', 'Dernière Compét.', 'Statut'].map((h) => (
                      <th key={h} className="px-3 sm:px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {filteredAthletes.slice(0, previewRows).map((r, i) => (
                    <tr key={i} className="hover:bg-slate-50 transition-colors">
                      <td className="px-3 sm:px-4 py-3 font-medium text-slate-900 whitespace-nowrap">{r.full_name}</td>
                      <td className="px-3 sm:px-4 py-3 text-slate-500 font-mono text-xs">{r.license}</td>
                      <td className="px-3 sm:px-4 py-3 text-slate-600 whitespace-nowrap">{r.club}</td>
                      <td className="px-3 sm:px-4 py-3 text-slate-500 text-xs">{r.ligue}</td>
                      <td className="px-3 sm:px-4 py-3">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700">{r.belt}</span>
                      </td>
                      <td className="px-3 sm:px-4 py-3 text-slate-600">{r.gender}</td>
                      <td className="px-3 sm:px-4 py-3">
                        <StatusBadge status={r.license_status} type="license" />
                      </td>
                      <td className="px-3 sm:px-4 py-3 text-center font-medium text-slate-700">{r.competitions}</td>
                      <td className="px-3 sm:px-4 py-3 text-center font-semibold text-yellow-600">{r.medals}</td>
                      <td className="px-3 sm:px-4 py-3 text-center font-semibold text-indigo-700">{r.points}</td>
                      <td className="px-3 sm:px-4 py-3 text-slate-500 text-xs whitespace-nowrap">{r.last_competition}</td>
                      <td className="px-3 sm:px-4 py-3">
                        <StatusBadge status={r.status} type="athlete" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {/* Pagination info */}
          <div className="px-3 sm:px-4 py-3 border-t border-slate-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
            <span className="text-xs text-slate-400">
              Affichage de {Math.min(previewRows, activeTab === 'competition' ? filteredCompetitions.length : activeTab === 'payment' ? filteredPayments.length : filteredAthletes.length)} sur {activeTab === 'competition' ? filteredCompetitions.length : activeTab === 'payment' ? filteredPayments.length : filteredAthletes.length} résultat(s)
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => handleExport('csv')}
                disabled={exportStatus === 'loading'}
                className="flex items-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 active:scale-95 rounded-lg transition-all disabled:opacity-50 min-h-[40px] sm:min-h-0"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" /> CSV
              </button>
              <button
                onClick={() => handleExport('pdf')}
                disabled={exportStatus === 'loading'}
                className="flex items-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 active:scale-95 rounded-lg transition-all disabled:opacity-50 min-h-[40px] sm:min-h-0"
              >
                <FileDown className="w-3.5 h-3.5" /> PDF
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function KpiCard({ icon, label, value, bg }: { icon: React.ReactNode; label: string; value: number; bg: string }) {
  return (
    <div className={`${bg} border border-slate-200 rounded-xl p-4 flex items-center gap-3`}>
      <div className="flex-shrink-0">{icon}</div>
      <div>
        <div className="text-xs text-slate-500 font-medium">{label}</div>
        <div className="text-xl font-bold text-slate-900" style={{ fontFamily: 'DM Sans, sans-serif' }}>{value.toLocaleString('fr-FR')}</div>
      </div>
    </div>
  );
}

function StatusBadge({ status, type }: { status: string; type: 'competition' | 'payment' | 'license' | 'athlete' }) {
  const map: Record<string, string> = {
    // competition
    Terminé: 'bg-slate-100 text-slate-700',
    'En cours': 'bg-blue-100 text-blue-700',
    Planifié: 'bg-amber-100 text-amber-700',
    // payment
    Vérifié: 'bg-emerald-100 text-emerald-700',
    'En attente': 'bg-amber-100 text-amber-700',
    Rejeté: 'bg-rose-100 text-rose-700',
    // license
    Valide: 'bg-emerald-100 text-emerald-700',
    Expirée: 'bg-amber-100 text-amber-700',
    Suspendue: 'bg-rose-100 text-rose-700',
    // athlete
    Actif: 'bg-emerald-100 text-emerald-700',
    Suspendu: 'bg-rose-100 text-rose-700',
    Inactif: 'bg-slate-100 text-slate-500',
  };
  const cls = map[status] ?? 'bg-slate-100 text-slate-600';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${cls}`}>
      {status}
    </span>
  );
}
