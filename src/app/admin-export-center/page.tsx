'use client';
import React, { useState, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Download, Trophy, FileText, FileSpreadsheet, Loader2, CheckCircle2, AlertCircle, Filter, ChevronDown, BarChart2, Medal, Target, Eye,  } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';

// ─── Types ────────────────────────────────────────────────────────────────────

type ExportFormat = 'csv' | 'pdf';
type ExportStatus = 'idle' | 'loading' | 'done' | 'error';
type ActiveTab = 'results' | 'rankings' | 'metrics';

interface FilterState {
  season: string;
  discipline: string;
  category: string;
  dateFrom: string;
  dateTo: string;
  club: string;
}

// ─── Mock Data ────────────────────────────────────────────────────────────────

const mockCompetitionResults = [
  { 'Rang': '🥇 1er', 'Athlète': 'Ahmed Ben Ali', 'Licence': 'TKD-2024-001', 'Club': 'Club Étoile Tunis', 'Catégorie': 'U18 -58kg', 'Discipline': 'Kyorugi', 'Score': '12-8', 'Compétition': 'Championnat National U18', 'Date': '14/04/2026', 'Ligue': 'Ligue Tunis' },
  { 'Rang': '🥈 2e', 'Athlète': 'Bilel Chaabane', 'Licence': 'TKD-2024-007', 'Club': 'Club Monastir TKD', 'Catégorie': 'U18 -58kg', 'Discipline': 'Kyorugi', 'Score': '8-12', 'Compétition': 'Championnat National U18', 'Date': '14/04/2026', 'Ligue': 'Ligue Centre' },
  { 'Rang': '🥉 3e', 'Athlète': 'Karim Bouazizi', 'Licence': 'TKD-2024-005', 'Club': 'Club Nabeul TKD', 'Catégorie': 'U18 -58kg', 'Discipline': 'Kyorugi', 'Score': '7-9', 'Compétition': 'Championnat National U18', 'Date': '14/04/2026', 'Ligue': 'Ligue Cap Bon' },
  { 'Rang': '🥇 1er', 'Athlète': 'Youssef Mansouri', 'Licence': 'TKD-2024-003', 'Club': 'Club Sousse Elite', 'Catégorie': 'Senior Homme Dan', 'Discipline': 'Poomsae', 'Score': '8.45', 'Compétition': 'Championnat National Poomsae', 'Date': '04/05/2026', 'Ligue': 'Ligue Sousse' },
  { 'Rang': '🥈 2e', 'Athlète': 'Nour Hamdi', 'Licence': 'TKD-2024-006', 'Club': 'Club Ariana TKD', 'Catégorie': 'U18 Femme Dan', 'Discipline': 'Poomsae', 'Score': '8.12', 'Compétition': 'Championnat National Poomsae', 'Date': '04/05/2026', 'Ligue': 'Ligue Tunis' },
  { 'Rang': '🥇 1er', 'Athlète': 'Sarra Khelifi', 'Licence': 'TKD-2024-004', 'Club': 'Club Bizerte TKD', 'Catégorie': 'U15 Couleur', 'Discipline': 'Poomsae', 'Score': '7.92', 'Compétition': 'Championnat National Poomsae', 'Date': '04/05/2026', 'Ligue': 'Ligue Nord' },
  { 'Rang': '🥈 2e', 'Athlète': 'Fatma Trabelsi', 'Licence': 'TKD-2024-002', 'Club': 'Club Sfax TKD', 'Catégorie': 'Senior -67kg', 'Discipline': 'Kyorugi', 'Score': '9-11', 'Compétition': 'Open Ligue Sfax', 'Date': '22/03/2026', 'Ligue': 'Ligue Sfax' },
  { 'Rang': '🥉 3e', 'Athlète': 'Ines Belhaj', 'Licence': 'TKD-2024-008', 'Club': 'Club Gafsa TKD', 'Catégorie': 'U21 -57kg', 'Discipline': 'Kyorugi', 'Score': '6-8', 'Compétition': 'Open Ligue Sfax', 'Date': '22/03/2026', 'Ligue': 'Ligue Sud' },
  { 'Rang': '🥇 1er', 'Athlète': 'Mohamed Gharbi', 'Licence': 'TKD-2024-009', 'Club': 'Club Gafsa TKD', 'Catégorie': 'U21 -80kg', 'Discipline': 'Kyorugi', 'Score': '15-6', 'Compétition': 'Coupe Interclubs', 'Date': '10/05/2026', 'Ligue': 'Ligue Sud' },
  { 'Rang': '🥉 3e', 'Athlète': 'Leila Hamdi', 'Licence': 'TKD-2024-010', 'Club': 'Club Kairouan TKD', 'Catégorie': 'Senior Femme Dan', 'Discipline': 'Poomsae', 'Score': '7.65', 'Compétition': 'Championnat National Poomsae', 'Date': '04/05/2026', 'Ligue': 'Ligue Centre' },
];

const mockAthleteRankings = [
  { 'Rang': 1, 'Athlète': 'Youssef Mansouri', 'Licence': 'TKD-2024-003', 'Club': 'Club Sousse Elite', 'Ligue': 'Ligue Sousse', 'Ceinture': 'Noire 2e Dan', 'Discipline': 'Poomsae', 'Catégorie': 'Senior Homme', 'Points': 1420, 'Or': 4, 'Argent': 2, 'Bronze': 1, 'Compétitions': 9, 'Taux victoire (%)': 77.8 },
  { 'Rang': 2, 'Athlète': 'Ahmed Ben Ali', 'Licence': 'TKD-2024-001', 'Club': 'Club Étoile Tunis', 'Ligue': 'Ligue Tunis', 'Ceinture': 'Noire 1er Dan', 'Discipline': 'Kyorugi', 'Catégorie': 'U18 -58kg', 'Points': 1240, 'Or': 3, 'Argent': 2, 'Bronze': 2, 'Compétitions': 8, 'Taux victoire (%)': 75.0 },
  { 'Rang': 3, 'Athlète': 'Fatma Trabelsi', 'Licence': 'TKD-2024-002', 'Club': 'Club Sfax TKD', 'Ligue': 'Ligue Sfax', 'Ceinture': 'Noire 1er Dan', 'Discipline': 'Kyorugi', 'Catégorie': 'Senior -67kg', 'Points': 1080, 'Or': 2, 'Argent': 3, 'Bronze': 1, 'Compétitions': 7, 'Taux victoire (%)': 71.4 },
  { 'Rang': 4, 'Athlète': 'Sarra Khelifi', 'Licence': 'TKD-2024-004', 'Club': 'Club Bizerte TKD', 'Ligue': 'Ligue Nord', 'Ceinture': 'Verte', 'Discipline': 'Poomsae', 'Catégorie': 'U15 Couleur', 'Points': 980, 'Or': 3, 'Argent': 1, 'Bronze': 1, 'Compétitions': 5, 'Taux victoire (%)': 80.0 },
  { 'Rang': 5, 'Athlète': 'Karim Bouazizi', 'Licence': 'TKD-2024-005', 'Club': 'Club Nabeul TKD', 'Ligue': 'Ligue Cap Bon', 'Ceinture': 'Noire 1er Dan', 'Discipline': 'Kyorugi', 'Catégorie': 'U21 -68kg', 'Points': 720, 'Or': 1, 'Argent': 2, 'Bronze': 2, 'Compétitions': 6, 'Taux victoire (%)': 50.0 },
  { 'Rang': 6, 'Athlète': 'Nour Hamdi', 'Licence': 'TKD-2024-006', 'Club': 'Club Ariana TKD', 'Ligue': 'Ligue Tunis', 'Ceinture': 'Noire 1er Dan', 'Discipline': 'Poomsae', 'Catégorie': 'U18 Femme', 'Points': 690, 'Or': 1, 'Argent': 2, 'Bronze': 1, 'Compétitions': 6, 'Taux victoire (%)': 66.7 },
  { 'Rang': 7, 'Athlète': 'Leila Hamdi', 'Licence': 'TKD-2024-010', 'Club': 'Club Kairouan TKD', 'Ligue': 'Ligue Centre', 'Ceinture': 'Bleue', 'Discipline': 'Poomsae', 'Catégorie': 'Senior Femme', 'Points': 540, 'Or': 1, 'Argent': 1, 'Bronze': 2, 'Compétitions': 4, 'Taux victoire (%)': 75.0 },
  { 'Rang': 8, 'Athlète': 'Bilel Chaabane', 'Licence': 'TKD-2024-007', 'Club': 'Club Monastir TKD', 'Ligue': 'Ligue Centre', 'Ceinture': 'Noire 2e Dan', 'Discipline': 'Kyorugi', 'Catégorie': 'Senior -74kg', 'Points': 480, 'Or': 0, 'Argent': 3, 'Bronze': 2, 'Compétitions': 7, 'Taux victoire (%)': 42.9 },
  { 'Rang': 9, 'Athlète': 'Mohamed Gharbi', 'Licence': 'TKD-2024-009', 'Club': 'Club Gafsa TKD', 'Ligue': 'Ligue Sud', 'Ceinture': 'Rouge', 'Discipline': 'Kyorugi', 'Catégorie': 'U21 -80kg', 'Points': 380, 'Or': 1, 'Argent': 0, 'Bronze': 1, 'Compétitions': 5, 'Taux victoire (%)': 40.0 },
  { 'Rang': 10, 'Athlète': 'Ines Belhaj', 'Licence': 'TKD-2024-008', 'Club': 'Club Gafsa TKD', 'Ligue': 'Ligue Sud', 'Ceinture': 'Rouge', 'Discipline': 'Kyorugi', 'Catégorie': 'U21 -57kg', 'Points': 310, 'Or': 0, 'Argent': 1, 'Bronze': 2, 'Compétitions': 5, 'Taux victoire (%)': 40.0 },
];

const mockPerformanceMetrics = [
  { 'Athlète': 'Ahmed Ben Ali', 'Licence': 'TKD-2024-001', 'Club': 'Club Étoile Tunis', 'Coach': 'Coach Kamel Ayari', 'Discipline': 'Kyorugi', 'Compétitions jouées': 8, 'Victoires': 6, 'Défaites': 2, 'Taux victoire (%)': 75.0, 'Médailles': 4, 'Points marqués': 87, 'Points encaissés': 42, 'Diff. points': '+45', 'Passages grade': 2, 'Ceinture actuelle': 'Noire 1er Dan', 'Progression': '↑ Excellent' },
  { 'Athlète': 'Youssef Mansouri', 'Licence': 'TKD-2024-003', 'Club': 'Club Sousse Elite', 'Coach': 'Coach Sami Triki', 'Discipline': 'Poomsae', 'Compétitions jouées': 9, 'Victoires': 7, 'Défaites': 2, 'Taux victoire (%)': 77.8, 'Médailles': 5, 'Points marqués': 0, 'Points encaissés': 0, 'Diff. points': 'N/A', 'Passages grade': 1, 'Ceinture actuelle': 'Noire 2e Dan', 'Progression': '↑ Excellent' },
  { 'Athlète': 'Fatma Trabelsi', 'Licence': 'TKD-2024-002', 'Club': 'Club Sfax TKD', 'Coach': 'Coach Rim Bouzid', 'Discipline': 'Kyorugi', 'Compétitions jouées': 7, 'Victoires': 5, 'Défaites': 2, 'Taux victoire (%)': 71.4, 'Médailles': 3, 'Points marqués': 64, 'Points encaissés': 38, 'Diff. points': '+26', 'Passages grade': 0, 'Ceinture actuelle': 'Noire 1er Dan', 'Progression': '→ Stable' },
  { 'Athlète': 'Sarra Khelifi', 'Licence': 'TKD-2024-004', 'Club': 'Club Bizerte TKD', 'Coach': 'Coach Hedi Mrad', 'Discipline': 'Poomsae', 'Compétitions jouées': 5, 'Victoires': 4, 'Défaites': 1, 'Taux victoire (%)': 80.0, 'Médailles': 3, 'Points marqués': 0, 'Points encaissés': 0, 'Diff. points': 'N/A', 'Passages grade': 2, 'Ceinture actuelle': 'Verte', 'Progression': '↑ Très bon' },
  { 'Athlète': 'Karim Bouazizi', 'Licence': 'TKD-2024-005', 'Club': 'Club Nabeul TKD', 'Coach': 'Coach Nabil Jlassi', 'Discipline': 'Kyorugi', 'Compétitions jouées': 6, 'Victoires': 3, 'Défaites': 3, 'Taux victoire (%)': 50.0, 'Médailles': 2, 'Points marqués': 48, 'Points encaissés': 52, 'Diff. points': '-4', 'Passages grade': 1, 'Ceinture actuelle': 'Noire 1er Dan', 'Progression': '→ À améliorer' },
  { 'Athlète': 'Nour Hamdi', 'Licence': 'TKD-2024-006', 'Club': 'Club Ariana TKD', 'Coach': 'Coach Kamel Ayari', 'Discipline': 'Poomsae', 'Compétitions jouées': 6, 'Victoires': 4, 'Défaites': 2, 'Taux victoire (%)': 66.7, 'Médailles': 2, 'Points marqués': 0, 'Points encaissés': 0, 'Diff. points': 'N/A', 'Passages grade': 0, 'Ceinture actuelle': 'Noire 1er Dan', 'Progression': '→ Stable' },
  { 'Athlète': 'Bilel Chaabane', 'Licence': 'TKD-2024-007', 'Club': 'Club Monastir TKD', 'Coach': 'Coach Sami Triki', 'Discipline': 'Kyorugi', 'Compétitions jouées': 7, 'Victoires': 3, 'Défaites': 4, 'Taux victoire (%)': 42.9, 'Médailles': 2, 'Points marqués': 52, 'Points encaissés': 68, 'Diff. points': '-16', 'Passages grade': 0, 'Ceinture actuelle': 'Noire 2e Dan', 'Progression': '↓ En baisse' },
  { 'Athlète': 'Ines Belhaj', 'Licence': 'TKD-2024-008', 'Club': 'Club Gafsa TKD', 'Coach': 'Coach Rim Bouzid', 'Discipline': 'Kyorugi', 'Compétitions jouées': 5, 'Victoires': 2, 'Défaites': 3, 'Taux victoire (%)': 40.0, 'Médailles': 1, 'Points marqués': 34, 'Points encaissés': 44, 'Diff. points': '-10', 'Passages grade': 0, 'Ceinture actuelle': 'Rouge', 'Progression': '↓ En baisse' },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function escapeCSV(val: unknown): string {
  const str = val == null ? '' : String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) return `"${str.replace(/"/g, '""')}"`;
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
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

function downloadPDF(title: string, subtitle: string, headers: string[], rows: Record<string, unknown>[]) {
  const tableRows = rows.map((r, i) => {
    const bg = i % 2 === 0 ? '#f8fafc' : '#ffffff';
    return `<tr>${headers.map((h) => `<td style="background:${bg};">${r[h] ?? ''}</td>`).join('')}</tr>`;
  }).join('');

  const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/><title>${title}</title>
<style>
  body{font-family:Arial,sans-serif;font-size:10px;margin:20px;color:#1e293b;}
  .header{border-bottom:3px solid #F97316;padding-bottom:12px;margin-bottom:16px;display:flex;justify-content:space-between;align-items:flex-end;}
  h1{font-size:15px;margin:0 0 3px;color:#0f172a;}
  .subtitle{font-size:9px;color:#64748b;}
  .badge{font-size:8px;font-weight:700;padding:2px 8px;border-radius:20px;background:#fff7ed;color:#ea580c;border:1px solid #fed7aa;}
  table{width:100%;border-collapse:collapse;margin-top:4px;}
  th{background:#0f172a;color:#fff;text-align:left;padding:6px 8px;font-size:9px;text-transform:uppercase;letter-spacing:0.06em;}
  td{padding:5px 8px;border-bottom:1px solid #e2e8f0;font-size:9px;}
  .footer{margin-top:16px;font-size:8px;color:#94a3b8;display:flex;justify-content:space-between;}
  @media print{body{margin:0;}}
</style></head><body>
<div class="header">
  <div>
    <h1>${title}</h1>
    <div class="subtitle">${subtitle} — Généré le ${new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}</div>
  </div>
  <span class="badge">TKD365 Fédération</span>
</div>
<table>
  <thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
  <tbody>${tableRows}</tbody>
</table>
<div class="footer">
  <span>TKD365 — Document Officiel Fédéral — Confidentiel</span>
  <span>Imprimé le ${new Date().toLocaleDateString('fr-FR')}</span>
</div>
<script>window.onload=()=>{window.print();}<\/script>
</body></html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank');
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// ─── Status Icon ──────────────────────────────────────────────────────────────

function StatusIcon({ status }: { status: ExportStatus }) {
  if (status === 'loading') return <Loader2 size={14} className="animate-spin text-primary-500 shrink-0" />;
  if (status === 'done') return <CheckCircle2 size={14} className="text-secondary-600 shrink-0" />;
  if (status === 'error') return <AlertCircle size={14} className="text-red-500 shrink-0" />;
  return null;
}

// ─── Export Button ────────────────────────────────────────────────────────────

interface ExportBtnProps {
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  disabled: boolean;
  variant: 'csv' | 'pdf';
}

function ExportBtn({ label, icon, onClick, disabled, variant }: ExportBtnProps) {
  const base = 'flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-600 transition-all duration-150 disabled:opacity-40 disabled:cursor-not-allowed border';
  const styles = {
    csv: 'bg-secondary-600 text-white border-secondary-600 hover:bg-secondary-700',
    pdf: 'bg-navy-800 text-white border-navy-800 hover:bg-navy-900',
  };
  return (
    <button onClick={onClick} disabled={disabled} className={`${base} ${styles[variant]}`}>
      {icon}
      {label}
    </button>
  );
}

// ─── Preview Table ────────────────────────────────────────────────────────────

function PreviewTable({ rows, maxRows = 5 }: { rows: Record<string, unknown>[]; maxRows?: number }) {
  if (!rows.length) return null;
  const headers = Object.keys(rows[0]);
  const preview = rows.slice(0, maxRows);
  return (
    <div className="overflow-x-auto rounded-xl border border-navy-100 mt-4">
      <table className="w-full text-xs">
        <thead>
          <tr className="bg-navy-800">
            {headers.map((h) => (
              <th key={h} className="text-left px-3 py-2.5 text-navy-200 font-600 uppercase tracking-wide text-[10px] whitespace-nowrap">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {preview.map((row, i) => (
            <tr key={i} className={i % 2 === 0 ? 'bg-white' : 'bg-navy-50'}>
              {headers.map((h) => (
                <td key={h} className="px-3 py-2 text-navy-700 whitespace-nowrap">{String(row[h] ?? '')}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > maxRows && (
        <div className="px-4 py-2 bg-navy-50 border-t border-navy-100 text-xs text-navy-400 text-center">
          + {rows.length - maxRows} lignes supplémentaires dans l'export complet
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AdminExportCenterPage() {
  const { showToast, toasts } = useToast();
  const [activeTab, setActiveTab] = useState<ActiveTab>('results');
  const [statuses, setStatuses] = useState<Record<string, ExportStatus>>({});
  const [showFilters, setShowFilters] = useState(false);
  const [previewTab, setPreviewTab] = useState<ActiveTab | null>(null);
  const [filters, setFilters] = useState<FilterState>({
    season: '2025-2026',
    discipline: '',
    category: '',
    dateFrom: '',
    dateTo: '',
    club: '',
  });

  const setStatus = useCallback((key: string, s: ExportStatus) => {
    setStatuses((prev) => ({ ...prev, [key]: s }));
  }, []);

  const filterRows = useCallback(<T extends Record<string, unknown>>(rows: T[]): T[] => {
    return rows.filter((r) => {
      if (filters.discipline && String(r['Discipline'] ?? '').toLowerCase() !== filters.discipline.toLowerCase()) return false;
      if (filters.club && !String(r['Club'] ?? '').toLowerCase().includes(filters.club.toLowerCase())) return false;
      return true;
    });
  }, [filters]);

  // ── Export: Competition Results ────────────────────────────────────────────

  const handleResultsExport = useCallback(async (format: ExportFormat) => {
    const key = `results-${format}`;
    setStatus(key, 'loading');
    try {
      const supabase = createClient();
      let rows: Record<string, unknown>[] = [];
      const { data } = await supabase
        .from('competition_outcomes')
        .select('rank_position, athlete_name, license_number, club_name, category_name, discipline, score_display, competition_name, competition_date, ligue')
        .order('competition_date', { ascending: false })
        .limit(200);

      if (data && data.length > 0) {
        const medalMap: Record<number, string> = { 1: '🥇 1er', 2: '🥈 2e', 3: '🥉 3e' };
        rows = data.map((r) => ({
          'Rang': medalMap[r.rank_position as number] ?? `${r.rank_position}e`,
          'Athlète': r.athlete_name ?? '',
          'Licence': r.license_number ?? '',
          'Club': r.club_name ?? '',
          'Catégorie': r.category_name ?? '',
          'Discipline': r.discipline ?? '',
          'Score': r.score_display ?? '',
          'Compétition': r.competition_name ?? '',
          'Date': r.competition_date ?? '',
          'Ligue': r.ligue ?? '',
        }));
      } else {
        rows = mockCompetitionResults;
      }

      const filtered = filterRows(rows);
      const headers = Object.keys(filtered[0] ?? rows[0]);
      const title = 'Résultats des Compétitions';
      const subtitle = `Saison ${filters.season}${filters.discipline ? ` — ${filters.discipline}` : ''}`;

      if (format === 'csv') {
        downloadCSV(`resultats-competitions-${filters.season}.csv`, rowsToCSV(headers, filtered));
        showToast('Export CSV — Résultats généré avec succès', 'success');
      } else {
        downloadPDF(title, subtitle, headers, filtered);
        showToast('Export PDF — Résultats ouvert pour impression', 'success');
      }
      setStatus(key, 'done');
    } catch {
      setStatus(key, 'error');
      showToast('Erreur lors de l\'export des résultats', 'error');
    }
  }, [filters, filterRows, setStatus, showToast]);

  // ── Export: Athlete Rankings ───────────────────────────────────────────────

  const handleRankingsExport = useCallback(async (format: ExportFormat) => {
    const key = `rankings-${format}`;
    setStatus(key, 'loading');
    try {
      const supabase = createClient();
      let rows: Record<string, unknown>[] = [];
      const { data } = await supabase
        .from('athlete_rankings')
        .select('rank_position, athlete_name, license_number, club_name, ligue, belt_level, discipline, category_name, total_points, gold_medals, silver_medals, bronze_medals, competitions_count, win_rate')
        .order('rank_position')
        .limit(200);

      if (data && data.length > 0) {
        rows = data.map((r) => ({
          'Rang': r.rank_position ?? 0,
          'Athlète': r.athlete_name ?? '',
          'Licence': r.license_number ?? '',
          'Club': r.club_name ?? '',
          'Ligue': r.ligue ?? '',
          'Ceinture': r.belt_level ?? '',
          'Discipline': r.discipline ?? '',
          'Catégorie': r.category_name ?? '',
          'Points': r.total_points ?? 0,
          'Or': r.gold_medals ?? 0,
          'Argent': r.silver_medals ?? 0,
          'Bronze': r.bronze_medals ?? 0,
          'Compétitions': r.competitions_count ?? 0,
          'Taux victoire (%)': r.win_rate ?? 0,
        }));
      } else {
        rows = mockAthleteRankings;
      }

      const filtered = filterRows(rows);
      const headers = Object.keys(filtered[0] ?? rows[0]);
      const title = 'Classement des Athlètes';
      const subtitle = `Saison ${filters.season}${filters.discipline ? ` — ${filters.discipline}` : ''}`;

      if (format === 'csv') {
        downloadCSV(`classement-athletes-${filters.season}.csv`, rowsToCSV(headers, filtered));
        showToast('Export CSV — Classements généré avec succès', 'success');
      } else {
        downloadPDF(title, subtitle, headers, filtered);
        showToast('Export PDF — Classements ouvert pour impression', 'success');
      }
      setStatus(key, 'done');
    } catch {
      setStatus(key, 'error');
      showToast('Erreur lors de l\'export des classements', 'error');
    }
  }, [filters, filterRows, setStatus, showToast]);

  // ── Export: Performance Metrics ────────────────────────────────────────────

  const handleMetricsExport = useCallback(async (format: ExportFormat) => {
    const key = `metrics-${format}`;
    setStatus(key, 'loading');
    try {
      const supabase = createClient();
      let rows: Record<string, unknown>[] = [];
      const { data } = await supabase
        .from('athlete_performance_metrics')
        .select('athlete_name, license_number, club_name, coach_name, discipline, competitions_played, wins, losses, win_rate, medals_total, points_scored, points_conceded, grade_passages, current_belt, progression_label')
        .order('athlete_name')
        .limit(200);

      if (data && data.length > 0) {
        rows = data.map((r) => ({
          'Athlète': r.athlete_name ?? '',
          'Licence': r.license_number ?? '',
          'Club': r.club_name ?? '',
          'Coach': r.coach_name ?? '',
          'Discipline': r.discipline ?? '',
          'Compétitions jouées': r.competitions_played ?? 0,
          'Victoires': r.wins ?? 0,
          'Défaites': r.losses ?? 0,
          'Taux victoire (%)': r.win_rate ?? 0,
          'Médailles': r.medals_total ?? 0,
          'Points marqués': r.points_scored ?? 0,
          'Points encaissés': r.points_conceded ?? 0,
          'Passages grade': r.grade_passages ?? 0,
          'Ceinture actuelle': r.current_belt ?? '',
          'Progression': r.progression_label ?? '',
        }));
      } else {
        rows = mockPerformanceMetrics;
      }

      const filtered = filterRows(rows);
      const headers = Object.keys(filtered[0] ?? rows[0]);
      const title = 'Métriques de Performance des Athlètes';
      const subtitle = `Saison ${filters.season}${filters.club ? ` — ${filters.club}` : ''}`;

      if (format === 'csv') {
        downloadCSV(`metriques-performance-${filters.season}.csv`, rowsToCSV(headers, filtered));
        showToast('Export CSV — Métriques généré avec succès', 'success');
      } else {
        downloadPDF(title, subtitle, headers, filtered);
        showToast('Export PDF — Métriques ouvert pour impression', 'success');
      }
      setStatus(key, 'done');
    } catch {
      setStatus(key, 'error');
      showToast('Erreur lors de l\'export des métriques', 'error');
    }
  }, [filters, filterRows, setStatus, showToast]);

  // ── KPI Summary ────────────────────────────────────────────────────────────

  const kpis = [
    { label: 'Résultats disponibles', value: `${mockCompetitionResults.length}`, sub: '3 compétitions · saison en cours', icon: Trophy, color: 'text-amber-500', bg: 'bg-amber-50', border: 'border-amber-100' },
    { label: 'Athlètes classés', value: `${mockAthleteRankings.length}`, sub: 'Kyorugi + Poomsae', icon: Medal, color: 'text-primary-500', bg: 'bg-primary-50', border: 'border-primary-100' },
    { label: 'Métriques de performance', value: `${mockPerformanceMetrics.length}`, sub: 'Avec données coach', icon: BarChart2, color: 'text-blue-500', bg: 'bg-blue-50', border: 'border-blue-100' },
    { label: 'Formats d\'export', value: '2', sub: 'CSV · PDF impression', icon: Download, color: 'text-secondary-600', bg: 'bg-secondary-50', border: 'border-secondary-100' },
  ];

  const tabs: { id: ActiveTab; label: string; icon: React.ReactNode; accent: string; accentBg: string }[] = [
    { id: 'results', label: 'Résultats Compétitions', icon: <Trophy size={15} />, accent: 'text-amber-600', accentBg: 'bg-amber-500' },
    { id: 'rankings', label: 'Classements Athlètes', icon: <Medal size={15} />, accent: 'text-primary-600', accentBg: 'bg-primary-500' },
    { id: 'metrics', label: 'Métriques Performance', icon: <BarChart2 size={15} />, accent: 'text-blue-600', accentBg: 'bg-blue-500' },
  ];

  const activeData = activeTab === 'results' ? mockCompetitionResults : activeTab === 'rankings' ? mockAthleteRankings : mockPerformanceMetrics;
  const filteredData = filterRows(activeData as Record<string, unknown>[]);

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <ToastContainer toasts={toasts} onRemove={(id) => {}} />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* ── Page Header ── */}
        <div className="mb-8">
          <div className="flex items-start justify-between flex-wrap gap-4">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <div className="w-8 h-8 rounded-lg bg-primary-500 flex items-center justify-center">
                  <Download size={16} className="text-white" />
                </div>
                <span className="text-xs font-700 text-primary-600 uppercase tracking-widest">Administration</span>
              </div>
              <h1 className="text-2xl font-800 text-navy-900">Centre d'Export Admin</h1>
              <p className="text-sm text-navy-500 mt-1">Exportez les résultats, classements et métriques pour les dossiers fédéraux et la revue des coaches.</p>
            </div>
            <button
              onClick={() => setShowFilters(!showFilters)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl border text-sm font-600 transition-all ${showFilters ? 'bg-primary-50 border-primary-200 text-primary-700' : 'bg-white border-navy-200 text-navy-700 hover:border-navy-300'}`}
            >
              <Filter size={15} />
              Filtres
              <ChevronDown size={14} className={`transition-transform ${showFilters ? 'rotate-180' : ''}`} />
            </button>
          </div>
        </div>

        {/* ── Filters Panel ── */}
        {showFilters && (
          <div className="bg-white rounded-2xl border border-navy-100 p-5 mb-6 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-700 text-navy-800 flex items-center gap-2"><Filter size={14} /> Filtres d'export</h3>
              <button onClick={() => setFilters({ season: '2025-2026', discipline: '', category: '', dateFrom: '', dateTo: '', club: '' })} className="text-xs text-navy-400 hover:text-primary-600 transition-colors">Réinitialiser</button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div>
                <label className="block text-xs font-600 text-navy-500 mb-1">Saison</label>
                <select value={filters.season} onChange={(e) => setFilters((p) => ({ ...p, season: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-navy-200 text-xs text-navy-700 bg-white focus:outline-none focus:border-primary-400">
                  <option>2025-2026</option>
                  <option>2024-2025</option>
                  <option>2023-2024</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-500 mb-1">Discipline</label>
                <select value={filters.discipline} onChange={(e) => setFilters((p) => ({ ...p, discipline: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-navy-200 text-xs text-navy-700 bg-white focus:outline-none focus:border-primary-400">
                  <option value="">Toutes</option>
                  <option>Kyorugi</option>
                  <option>Poomsae</option>
                  <option>Casse</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-500 mb-1">Catégorie</label>
                <select value={filters.category} onChange={(e) => setFilters((p) => ({ ...p, category: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-navy-200 text-xs text-navy-700 bg-white focus:outline-none focus:border-primary-400">
                  <option value="">Toutes</option>
                  <option>U15</option>
                  <option>U18</option>
                  <option>U21</option>
                  <option>Senior</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-500 mb-1">Club</label>
                <input type="text" placeholder="Filtrer par club…" value={filters.club} onChange={(e) => setFilters((p) => ({ ...p, club: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-navy-200 text-xs text-navy-700 bg-white focus:outline-none focus:border-primary-400 placeholder-navy-300" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-500 mb-1">Date début</label>
                <input type="date" value={filters.dateFrom} onChange={(e) => setFilters((p) => ({ ...p, dateFrom: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-navy-200 text-xs text-navy-700 bg-white focus:outline-none focus:border-primary-400" />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-500 mb-1">Date fin</label>
                <input type="date" value={filters.dateTo} onChange={(e) => setFilters((p) => ({ ...p, dateTo: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-navy-200 text-xs text-navy-700 bg-white focus:outline-none focus:border-primary-400" />
              </div>
            </div>
          </div>
        )}

        {/* ── KPI Row ── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {kpis.map((k) => (
            <div key={k.label} className={`bg-white rounded-2xl border ${k.border} p-4 flex items-center gap-3`}>
              <div className={`w-10 h-10 rounded-xl ${k.bg} flex items-center justify-center shrink-0`}>
                <k.icon size={18} className={k.color} />
              </div>
              <div className="min-w-0">
                <p className="text-xl font-800 text-navy-900">{k.value}</p>
                <p className="text-xs font-600 text-navy-700 truncate">{k.label}</p>
                <p className="text-[10px] text-navy-400 truncate">{k.sub}</p>
              </div>
            </div>
          ))}
        </div>

        {/* ── Tab Navigation ── */}
        <div className="flex gap-1 bg-white rounded-2xl border border-navy-100 p-1.5 mb-6 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-600 transition-all whitespace-nowrap flex-1 justify-center ${activeTab === t.id ? 'bg-navy-900 text-white shadow-sm' : 'text-navy-500 hover:text-navy-700 hover:bg-navy-50'}`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>

        {/* ── Export Cards ── */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">

          {/* Results Card */}
          {activeTab === 'results' && (
            <div className="lg:col-span-3 grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* CSV Export */}
              <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                <div className="h-1 bg-secondary-600" />
                <div className="p-6">
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-xl bg-secondary-50 flex items-center justify-center">
                        <FileSpreadsheet size={20} className="text-secondary-600" />
                      </div>
                      <div>
                        <h3 className="font-700 text-navy-800">Export CSV</h3>
                        <span className="text-xs text-secondary-600 font-600 bg-secondary-50 px-2 py-0.5 rounded-full">Tableur / Excel</span>
                      </div>
                    </div>
                    <StatusIcon status={statuses['results-csv'] ?? 'idle'} />
                  </div>
                  <p className="text-sm text-navy-500 mb-5 leading-relaxed">Exportez tous les résultats de compétitions au format CSV pour traitement dans Excel, Google Sheets ou tout logiciel fédéral.</p>
                  <div className="grid grid-cols-3 gap-2 mb-5">
                    {[{ label: 'Résultats', value: String(filteredData.length) }, { label: 'Compétitions', value: '3' }, { label: 'Saison', value: filters.season }].map((s) => (
                      <div key={s.label} className="bg-navy-50 rounded-xl p-3 text-center">
                        <p className="text-base font-800 text-navy-800 truncate">{s.value}</p>
                        <p className="text-[10px] text-navy-400 mt-0.5">{s.label}</p>
                      </div>
                    ))}
                  </div>
                  <ExportBtn label="Télécharger CSV" icon={<Download size={14} />} onClick={() => handleResultsExport('csv')} disabled={statuses['results-csv'] === 'loading'} variant="csv" />
                </div>
              </div>

              {/* PDF Export */}
              <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                <div className="h-1 bg-navy-800" />
                <div className="p-6">
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-xl bg-navy-50 flex items-center justify-center">
                        <FileText size={20} className="text-navy-700" />
                      </div>
                      <div>
                        <h3 className="font-700 text-navy-800">Export PDF</h3>
                        <span className="text-xs text-navy-600 font-600 bg-navy-100 px-2 py-0.5 rounded-full">Impression officielle</span>
                      </div>
                    </div>
                    <StatusIcon status={statuses['results-pdf'] ?? 'idle'} />
                  </div>
                  <p className="text-sm text-navy-500 mb-5 leading-relaxed">Générez un rapport PDF officiel des résultats, formaté pour les archives fédérales et la distribution aux coaches et officiels.</p>
                  <div className="grid grid-cols-3 gap-2 mb-5">
                    {[{ label: 'Médailles', value: '10' }, { label: 'Disciplines', value: '2' }, { label: 'Format', value: 'A4' }].map((s) => (
                      <div key={s.label} className="bg-navy-50 rounded-xl p-3 text-center">
                        <p className="text-base font-800 text-navy-800">{s.value}</p>
                        <p className="text-[10px] text-navy-400 mt-0.5">{s.label}</p>
                      </div>
                    ))}
                  </div>
                  <ExportBtn label="Générer PDF" icon={<FileText size={14} />} onClick={() => handleResultsExport('pdf')} disabled={statuses['results-pdf'] === 'loading'} variant="pdf" />
                </div>
              </div>
            </div>
          )}

          {/* Rankings Card */}
          {activeTab === 'rankings' && (
            <div className="lg:col-span-3 grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                <div className="h-1 bg-secondary-600" />
                <div className="p-6">
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-xl bg-secondary-50 flex items-center justify-center">
                        <FileSpreadsheet size={20} className="text-secondary-600" />
                      </div>
                      <div>
                        <h3 className="font-700 text-navy-800">Classements CSV</h3>
                        <span className="text-xs text-secondary-600 font-600 bg-secondary-50 px-2 py-0.5 rounded-full">Tableur / Excel</span>
                      </div>
                    </div>
                    <StatusIcon status={statuses['rankings-csv'] ?? 'idle'} />
                  </div>
                  <p className="text-sm text-navy-500 mb-5 leading-relaxed">Exportez le classement complet des athlètes avec points, médailles et taux de victoire pour analyse par les coaches et la fédération.</p>
                  <div className="grid grid-cols-3 gap-2 mb-5">
                    {[{ label: 'Athlètes', value: String(filteredData.length) }, { label: 'Disciplines', value: '2' }, { label: 'Saison', value: filters.season }].map((s) => (
                      <div key={s.label} className="bg-navy-50 rounded-xl p-3 text-center">
                        <p className="text-base font-800 text-navy-800 truncate">{s.value}</p>
                        <p className="text-[10px] text-navy-400 mt-0.5">{s.label}</p>
                      </div>
                    ))}
                  </div>
                  <ExportBtn label="Télécharger CSV" icon={<Download size={14} />} onClick={() => handleRankingsExport('csv')} disabled={statuses['rankings-csv'] === 'loading'} variant="csv" />
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                <div className="h-1 bg-navy-800" />
                <div className="p-6">
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-xl bg-navy-50 flex items-center justify-center">
                        <FileText size={20} className="text-navy-700" />
                      </div>
                      <div>
                        <h3 className="font-700 text-navy-800">Classements PDF</h3>
                        <span className="text-xs text-navy-600 font-600 bg-navy-100 px-2 py-0.5 rounded-full">Rapport officiel</span>
                      </div>
                    </div>
                    <StatusIcon status={statuses['rankings-pdf'] ?? 'idle'} />
                  </div>
                  <p className="text-sm text-navy-500 mb-5 leading-relaxed">Rapport PDF du classement national formaté pour les archives fédérales, remise de prix et communication officielle.</p>
                  <div className="grid grid-cols-3 gap-2 mb-5">
                    {[{ label: 'Top classés', value: '10' }, { label: 'Clubs', value: '8' }, { label: 'Format', value: 'A4' }].map((s) => (
                      <div key={s.label} className="bg-navy-50 rounded-xl p-3 text-center">
                        <p className="text-base font-800 text-navy-800">{s.value}</p>
                        <p className="text-[10px] text-navy-400 mt-0.5">{s.label}</p>
                      </div>
                    ))}
                  </div>
                  <ExportBtn label="Générer PDF" icon={<FileText size={14} />} onClick={() => handleRankingsExport('pdf')} disabled={statuses['rankings-pdf'] === 'loading'} variant="pdf" />
                </div>
              </div>
            </div>
          )}

          {/* Metrics Card */}
          {activeTab === 'metrics' && (
            <div className="lg:col-span-3 grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                <div className="h-1 bg-secondary-600" />
                <div className="p-6">
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-xl bg-secondary-50 flex items-center justify-center">
                        <FileSpreadsheet size={20} className="text-secondary-600" />
                      </div>
                      <div>
                        <h3 className="font-700 text-navy-800">Métriques CSV</h3>
                        <span className="text-xs text-secondary-600 font-600 bg-secondary-50 px-2 py-0.5 rounded-full">Analyse coach</span>
                      </div>
                    </div>
                    <StatusIcon status={statuses['metrics-csv'] ?? 'idle'} />
                  </div>
                  <p className="text-sm text-navy-500 mb-5 leading-relaxed">Exportez les métriques détaillées de performance par athlète — victoires, défaites, progression de grade, données coach — pour revue et analyse.</p>
                  <div className="grid grid-cols-3 gap-2 mb-5">
                    {[{ label: 'Athlètes', value: String(filteredData.length) }, { label: 'Indicateurs', value: '15' }, { label: 'Saison', value: filters.season }].map((s) => (
                      <div key={s.label} className="bg-navy-50 rounded-xl p-3 text-center">
                        <p className="text-base font-800 text-navy-800 truncate">{s.value}</p>
                        <p className="text-[10px] text-navy-400 mt-0.5">{s.label}</p>
                      </div>
                    ))}
                  </div>
                  <ExportBtn label="Télécharger CSV" icon={<Download size={14} />} onClick={() => handleMetricsExport('csv')} disabled={statuses['metrics-csv'] === 'loading'} variant="csv" />
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
                <div className="h-1 bg-navy-800" />
                <div className="p-6">
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-xl bg-navy-50 flex items-center justify-center">
                        <FileText size={20} className="text-navy-700" />
                      </div>
                      <div>
                        <h3 className="font-700 text-navy-800">Métriques PDF</h3>
                        <span className="text-xs text-navy-600 font-600 bg-navy-100 px-2 py-0.5 rounded-full">Rapport coach</span>
                      </div>
                    </div>
                    <StatusIcon status={statuses['metrics-pdf'] ?? 'idle'} />
                  </div>
                  <p className="text-sm text-navy-500 mb-5 leading-relaxed">Rapport PDF des métriques de performance pour distribution aux coaches, avec indicateurs de progression et recommandations de suivi.</p>
                  <div className="grid grid-cols-3 gap-2 mb-5">
                    {[{ label: 'Coaches', value: '5' }, { label: 'Clubs', value: '8' }, { label: 'Format', value: 'A4' }].map((s) => (
                      <div key={s.label} className="bg-navy-50 rounded-xl p-3 text-center">
                        <p className="text-base font-800 text-navy-800">{s.value}</p>
                        <p className="text-[10px] text-navy-400 mt-0.5">{s.label}</p>
                      </div>
                    ))}
                  </div>
                  <ExportBtn label="Générer PDF" icon={<FileText size={14} />} onClick={() => handleMetricsExport('pdf')} disabled={statuses['metrics-pdf'] === 'loading'} variant="pdf" />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ── Data Preview ── */}
        <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100">
            <div className="flex items-center gap-2">
              <Eye size={16} className="text-navy-500" />
              <h3 className="font-700 text-navy-800 text-sm">Aperçu des données</h3>
              <span className="text-xs text-navy-400 bg-navy-50 px-2 py-0.5 rounded-full">{filteredData.length} lignes</span>
              {(filters.discipline || filters.club) && (
                <span className="text-xs text-primary-600 bg-primary-50 px-2 py-0.5 rounded-full font-600">Filtré</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-navy-400">5 premières lignes affichées</span>
            </div>
          </div>
          <div className="p-4">
            <PreviewTable rows={filteredData as Record<string, unknown>[]} maxRows={5} />
          </div>
        </div>

        {/* ── Usage Note ── */}
        <div className="mt-6 bg-primary-50 border border-primary-100 rounded-2xl p-4 flex items-start gap-3">
          <Target size={16} className="text-primary-600 mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-700 text-primary-800 mb-1">Usage des exports</p>
            <p className="text-xs text-primary-700 leading-relaxed">
              Les exports CSV sont destinés à l'analyse dans Excel/Google Sheets et aux systèmes fédéraux. Les exports PDF sont formatés pour l'impression officielle, les archives fédérales et la distribution aux coaches. Tous les documents sont marqués <strong>TKD365 Fédération — Confidentiel</strong>.
            </p>
          </div>
        </div>

      </main>
    </div>
  );
}
