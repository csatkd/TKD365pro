'use client';
import React, { useState, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { Download, FileText, FileSpreadsheet, Filter, Search, Trophy, Users, ClipboardList, Loader2, CheckCircle2, AlertCircle, RefreshCw, FileDown, Shield, BarChart3, TrendingUp, Medal, Star, Building2, ChevronDown, ChevronUp, Eye,  } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type ActiveTab = 'competition_results' | 'athlete_rankings' | 'audit_logs' | 'federation_stats';
type ExportFormat = 'csv' | 'pdf';
type ExportStatus = 'idle' | 'loading' | 'done' | 'error';

interface CompetitionResult {
  rank: number;
  athlete: string;
  license: string;
  club: string;
  ligue: string;
  category: string;
  discipline: string;
  competition: string;
  date: string;
  score: string;
  medal: string;
}

interface AthleteRanking {
  rank: number;
  athlete: string;
  license: string;
  club: string;
  ligue: string;
  belt: string;
  category: string;
  gender: string;
  competitions: number;
  wins: number;
  losses: number;
  medals: number;
  points: number;
  trend: 'up' | 'down' | 'stable';
}

interface AuditLog {
  id: string;
  timestamp: string;
  user: string;
  role: string;
  action: string;
  entity: string;
  entity_name: string;
  status: 'success' | 'warning' | 'error';
  ip: string;
  details: string;
}

interface FederationStat {
  category: string;
  metric: string;
  value: string | number;
  change: string;
  trend: 'up' | 'down' | 'stable';
  period: string;
}

// ─── Mock Data ────────────────────────────────────────────────────────────────

const COMPETITION_RESULTS: CompetitionResult[] = [
  { rank: 1, athlete: 'Ahmed Ben Ali', license: 'TKD-2024-001', club: 'Club Étoile Tunis', ligue: 'Ligue Tunis', category: 'U18 -58kg', discipline: 'Kyorugi', competition: 'Championnat National U18', date: '14/04/2026', score: '12-8', medal: '🥇 Or' },
  { rank: 2, athlete: 'Bilel Chaabane', license: 'TKD-2024-007', club: 'Club Monastir TKD', ligue: 'Ligue Centre', category: 'U18 -58kg', discipline: 'Kyorugi', competition: 'Championnat National U18', date: '14/04/2026', score: '8-12', medal: '🥈 Argent' },
  { rank: 3, athlete: 'Karim Bouazizi', license: 'TKD-2024-005', club: 'Club Nabeul TKD', ligue: 'Ligue Cap Bon', category: 'U18 -58kg', discipline: 'Kyorugi', competition: 'Championnat National U18', date: '14/04/2026', score: '7-9', medal: '🥉 Bronze' },
  { rank: 1, athlete: 'Youssef Mansouri', license: 'TKD-2024-003', club: 'Club Sousse Elite', ligue: 'Ligue Sousse', category: 'Senior Homme Dan', discipline: 'Poomsae', competition: 'Championnat National Poomsae', date: '04/05/2026', score: '8.45', medal: '🥇 Or' },
  { rank: 2, athlete: 'Nour Hamdi', license: 'TKD-2024-006', club: 'Club Ariana TKD', ligue: 'Ligue Tunis', category: 'U18 Femme Dan', discipline: 'Poomsae', competition: 'Championnat National Poomsae', date: '04/05/2026', score: '8.12', medal: '🥈 Argent' },
  { rank: 1, athlete: 'Sarra Khelifi', license: 'TKD-2024-004', club: 'Club Bizerte TKD', ligue: 'Ligue Nord', category: 'U15 Couleur', discipline: 'Poomsae', competition: 'Championnat National Poomsae', date: '04/05/2026', score: '7.92', medal: '🥇 Or' },
  { rank: 2, athlete: 'Fatma Trabelsi', license: 'TKD-2024-002', club: 'Club Sfax TKD', ligue: 'Ligue Sfax', category: 'Senior -67kg', discipline: 'Kyorugi', competition: 'Open Ligue Sfax', date: '22/03/2026', score: '9-11', medal: '🥈 Argent' },
  { rank: 3, athlete: 'Ines Belhaj', license: 'TKD-2024-008', club: 'Club Gafsa TKD', ligue: 'Ligue Sud', category: 'U21 -57kg', discipline: 'Kyorugi', competition: 'Open Ligue Sfax', date: '22/03/2026', score: '6-8', medal: '🥉 Bronze' },
  { rank: 1, athlete: 'Mohamed Gharbi', license: 'TKD-2024-009', club: 'Club Gafsa TKD', ligue: 'Ligue Sud', category: 'U21 -80kg', discipline: 'Kyorugi', competition: 'Coupe Interclubs', date: '10/05/2026', score: '15-6', medal: '🥇 Or' },
  { rank: 3, athlete: 'Leila Hamdi', license: 'TKD-2024-010', club: 'Club Kairouan TKD', ligue: 'Ligue Centre', category: 'Senior Femme Dan', discipline: 'Poomsae', competition: 'Championnat National Poomsae', date: '04/05/2026', score: '7.65', medal: '🥉 Bronze' },
  { rank: 1, athlete: 'Rami Jebali', license: 'TKD-2024-011', club: 'Club Tunis Elite', ligue: 'Ligue Tunis', category: 'Senior -80kg', discipline: 'Kyorugi', competition: 'Coupe Interclubs', date: '10/05/2026', score: '11-7', medal: '🥇 Or' },
  { rank: 2, athlete: 'Amira Bouzid', license: 'TKD-2024-012', club: 'Club Ariana TKD', ligue: 'Ligue Tunis', category: 'U21 -53kg', discipline: 'Kyorugi', competition: 'Open Ligue Sfax', date: '22/03/2026', score: '8-10', medal: '🥈 Argent' },
];

const ATHLETE_RANKINGS: AthleteRanking[] = [
  { rank: 1, athlete: 'Youssef Mansouri', license: 'TKD-2024-003', club: 'Club Sousse Elite', ligue: 'Ligue Sousse', belt: 'Noire 2e Dan', category: 'Senior Homme Dan', gender: 'H', competitions: 9, wins: 7, losses: 2, medals: 5, points: 1420, trend: 'up' },
  { rank: 2, athlete: 'Ahmed Ben Ali', license: 'TKD-2024-001', club: 'Club Étoile Tunis', ligue: 'Ligue Tunis', belt: 'Noire 1er Dan', category: 'U18 -58kg', gender: 'H', competitions: 8, wins: 6, losses: 2, medals: 4, points: 1240, trend: 'up' },
  { rank: 3, athlete: 'Fatma Trabelsi', license: 'TKD-2024-002', club: 'Club Sfax TKD', ligue: 'Ligue Sfax', belt: 'Noire 1er Dan', category: 'Senior -67kg', gender: 'F', competitions: 7, wins: 5, losses: 2, medals: 3, points: 1080, trend: 'stable' },
  { rank: 4, athlete: 'Sarra Khelifi', license: 'TKD-2024-004', club: 'Club Bizerte TKD', ligue: 'Ligue Nord', belt: 'Verte', category: 'U15 Couleur', gender: 'F', competitions: 5, wins: 4, losses: 1, medals: 3, points: 980, trend: 'up' },
  { rank: 5, athlete: 'Karim Bouazizi', license: 'TKD-2024-005', club: 'Club Nabeul TKD', ligue: 'Ligue Cap Bon', belt: 'Noire 1er Dan', category: 'U21 -68kg', gender: 'H', competitions: 6, wins: 3, losses: 3, medals: 2, points: 720, trend: 'down' },
  { rank: 6, athlete: 'Nour Hamdi', license: 'TKD-2024-006', club: 'Club Ariana TKD', ligue: 'Ligue Tunis', belt: 'Noire 1er Dan', category: 'U18 Femme Dan', gender: 'F', competitions: 6, wins: 4, losses: 2, medals: 2, points: 690, trend: 'up' },
  { rank: 7, athlete: 'Bilel Chaabane', license: 'TKD-2024-007', club: 'Club Monastir TKD', ligue: 'Ligue Centre', belt: 'Noire 2e Dan', category: 'Senior -74kg', gender: 'H', competitions: 7, wins: 3, losses: 4, medals: 2, points: 480, trend: 'down' },
  { rank: 8, athlete: 'Leila Hamdi', license: 'TKD-2024-010', club: 'Club Kairouan TKD', ligue: 'Ligue Centre', belt: 'Bleue', category: 'Senior Femme Dan', gender: 'F', competitions: 4, wins: 3, losses: 1, medals: 2, points: 540, trend: 'stable' },
  { rank: 9, athlete: 'Mohamed Gharbi', license: 'TKD-2024-009', club: 'Club Gafsa TKD', ligue: 'Ligue Sud', belt: 'Rouge', category: 'U21 -80kg', gender: 'H', competitions: 5, wins: 2, losses: 3, medals: 1, points: 380, trend: 'up' },
  { rank: 10, athlete: 'Ines Belhaj', license: 'TKD-2024-008', club: 'Club Gafsa TKD', ligue: 'Ligue Sud', belt: 'Rouge', category: 'U21 -57kg', gender: 'F', competitions: 5, wins: 2, losses: 3, medals: 1, points: 310, trend: 'stable' },
  { rank: 11, athlete: 'Rami Jebali', license: 'TKD-2024-011', club: 'Club Tunis Elite', ligue: 'Ligue Tunis', belt: 'Noire 1er Dan', category: 'Senior -80kg', gender: 'H', competitions: 4, wins: 3, losses: 1, medals: 2, points: 620, trend: 'up' },
  { rank: 12, athlete: 'Amira Bouzid', license: 'TKD-2024-012', club: 'Club Ariana TKD', ligue: 'Ligue Tunis', belt: 'Noire 1er Dan', category: 'U21 -53kg', gender: 'F', competitions: 4, wins: 2, losses: 2, medals: 1, points: 410, trend: 'stable' },
];

const AUDIT_LOGS: AuditLog[] = [
  { id: 'AL-001', timestamp: '29/08/2026 18:42:11', user: 'Admin Fédéral', role: 'federation', action: 'export', entity: 'competition', entity_name: 'Championnat National U18', status: 'success', ip: '196.203.12.44', details: 'Export CSV résultats — 48 lignes' },
  { id: 'AL-002', timestamp: '29/08/2026 17:30:05', user: 'Directeur Technique', role: 'staff', action: 'approve', entity: 'athlete', entity_name: 'Ahmed Ben Ali', status: 'success', ip: '196.203.12.55', details: 'Approbation dossier inscription compétition' },
  { id: 'AL-003', timestamp: '29/08/2026 16:15:22', user: 'Admin Fédéral', role: 'federation', action: 'update', entity: 'competition', entity_name: 'Open Ligue Sfax', status: 'success', ip: '196.203.12.44', details: 'Changement statut: Inscriptions → Clôturé' },
  { id: 'AL-004', timestamp: '29/08/2026 15:08:47', user: 'Super Admin', role: 'super_admin', action: 'create', entity: 'user', entity_name: 'Nouveau Staff Arbitre', status: 'success', ip: '196.203.10.1', details: 'Création compte staff arbitre — rôle assigné' },
  { id: 'AL-005', timestamp: '29/08/2026 14:55:33', user: 'Staff Technique', role: 'staff', action: 'delete', entity: 'grade', entity_name: 'Passage Grade #2024-089', status: 'warning', ip: '196.203.12.67', details: 'Suppression passage grade — données archivées' },
  { id: 'AL-006', timestamp: '29/08/2026 13:40:18', user: 'Admin Fédéral', role: 'federation', action: 'export', entity: 'athlete', entity_name: 'Classement National', status: 'success', ip: '196.203.12.44', details: 'Export PDF classements — 120 athlètes' },
  { id: 'AL-007', timestamp: '29/08/2026 12:22:09', user: 'Directeur Club', role: 'club_manager', action: 'login', entity: 'user', entity_name: 'Session Club Étoile Tunis', status: 'success', ip: '196.203.15.88', details: 'Connexion réussie — session initiée' },
  { id: 'AL-008', timestamp: '29/08/2026 11:05:44', user: 'Staff Technique', role: 'staff', action: 'assign', entity: 'competition', entity_name: 'Coupe Interclubs', status: 'success', ip: '196.203.12.67', details: 'Assignation arbitres tatamis 1-4' },
  { id: 'AL-009', timestamp: '29/08/2026 10:30:15', user: 'Admin Fédéral', role: 'federation', action: 'reject', entity: 'athlete', entity_name: 'Inscription Refusée #2026-445', status: 'error', ip: '196.203.12.44', details: 'Rejet inscription — certificat médical expiré' },
  { id: 'AL-010', timestamp: '29/08/2026 09:18:52', user: 'Super Admin', role: 'super_admin', action: 'archive', entity: 'competition', entity_name: 'Saison 2025 — Archives', status: 'success', ip: '196.203.10.1', details: 'Archivage saison 2025 — 24 compétitions' },
  { id: 'AL-011', timestamp: '28/08/2026 22:45:30', user: 'Admin Fédéral', role: 'federation', action: 'update', entity: 'setting', entity_name: 'Config Système', status: 'success', ip: '196.203.12.44', details: 'Mise à jour paramètres notifications email' },
  { id: 'AL-012', timestamp: '28/08/2026 20:10:07', user: 'Staff Technique', role: 'staff', action: 'create', entity: 'competition', entity_name: 'Championnat Régional Automne 2026', status: 'success', ip: '196.203.12.67', details: 'Création compétition — phase configuration' },
];

const FEDERATION_STATS: FederationStat[] = [
  { category: 'Athlètes', metric: 'Total athlètes licenciés', value: 3847, change: '+12.4%', trend: 'up', period: 'vs saison 2025' },
  { category: 'Athlètes', metric: 'Athlètes actifs (6 derniers mois)', value: 2614, change: '+8.1%', trend: 'up', period: 'vs saison 2025' },
  { category: 'Athlètes', metric: 'Nouvelles licences (2026)', value: 487, change: '+22.3%', trend: 'up', period: 'vs 2025' },
  { category: 'Athlètes', metric: 'Taux de renouvellement', value: '84.2%', change: '+3.1%', trend: 'up', period: 'vs saison 2025' },
  { category: 'Compétitions', metric: 'Compétitions organisées (2026)', value: 24, change: '+4', trend: 'up', period: 'vs 2025' },
  { category: 'Compétitions', metric: 'Total participations', value: 8920, change: '+18.7%', trend: 'up', period: 'vs 2025' },
  { category: 'Compétitions', metric: 'Médailles distribuées', value: 1248, change: '+15.2%', trend: 'up', period: 'vs 2025' },
  { category: 'Compétitions', metric: 'Taux de présence moyen', value: '91.3%', change: '-1.2%', trend: 'down', period: 'vs 2025' },
  { category: 'Clubs', metric: 'Clubs affiliés', value: 142, change: '+7', trend: 'up', period: 'vs 2025' },
  { category: 'Clubs', metric: 'Clubs actifs', value: 128, change: '+5', trend: 'up', period: 'vs 2025' },
  { category: 'Clubs', metric: 'Ligues régionales', value: 12, change: '0', trend: 'stable', period: 'inchangé' },
  { category: 'Clubs', metric: 'Moyenne athlètes/club', value: 27.1, change: '+1.8', trend: 'up', period: 'vs 2025' },
  { category: 'Finances', metric: 'Revenus licences (DT)', value: '192 350', change: '+14.6%', trend: 'up', period: 'vs 2025' },
  { category: 'Finances', metric: 'Revenus inscriptions (DT)', value: '89 240', change: '+21.3%', trend: 'up', period: 'vs 2025' },
  { category: 'Finances', metric: 'Paiements en attente (DT)', value: '12 480', change: '-8.4%', trend: 'down', period: 'vs 2025' },
  { category: 'Finances', metric: 'Taux de recouvrement', value: '93.7%', change: '+2.1%', trend: 'up', period: 'vs 2025' },
];

// ─── CSV / PDF Helpers ────────────────────────────────────────────────────────

function toCSV(rows: Record<string, unknown>[]): string {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]);
  const escape = (v: unknown) => {
    const s = String(v ?? '');
    return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers.join(','), ...rows.map((r) => headers.map((h) => escape(r[h])).join(','))].join('\n');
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
    .map((r) => `<tr>${r.map((c) => `<td style="padding:5px 8px;border-bottom:1px solid #e5e7eb;font-size:10px;">${c}</td>`).join('')}</tr>`)
    .join('');
  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${title}</title>
  <style>
    body{font-family:'DM Sans',sans-serif;margin:32px;color:#1e293b;}
    .header{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:24px;padding-bottom:16px;border-bottom:2px solid #1e3a5f;}
    h1{font-size:18px;font-weight:700;margin:0 0 4px;}
    .subtitle{font-size:12px;color:#64748b;}
    .meta{font-size:11px;color:#94a3b8;text-align:right;}
    table{width:100%;border-collapse:collapse;margin-top:8px;}
    th{background:#1e3a5f;color:#fff;padding:7px 8px;font-size:10px;text-align:left;font-weight:600;}
    tr:nth-child(even){background:#f8fafc;}
    .footer{margin-top:20px;font-size:10px;color:#94a3b8;text-align:center;border-top:1px solid #e5e7eb;padding-top:12px;}
  </style></head><body>
  <div class="header">
    <div><h1>${title}</h1><div class="subtitle">${subtitle}</div></div>
    <div class="meta">TKD365 Admin Export<br/>Généré le ${now}</div>
  </div>
  <table><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
  <tbody>${tableRows}</tbody></table>
  <div class="footer">Document officiel — Fédération Tunisienne de Taekwondo — TKD365 Platform</div>
  </body></html>`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, '_blank');
  if (win) {
    win.onload = () => { win.print(); URL.revokeObjectURL(url); };
  }
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function StatCard({ label, value, change, trend }: { label: string; value: string | number; change: string; trend: 'up' | 'down' | 'stable' }) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4">
      <p className="text-xs text-slate-500 mb-1 font-medium">{label}</p>
      <p className="text-xl font-bold text-slate-900">{value}</p>
      <p className={`text-xs mt-1 font-semibold flex items-center gap-1 ${trend === 'up' ? 'text-emerald-600' : trend === 'down' ? 'text-red-500' : 'text-slate-400'}`}>
        {trend === 'up' ? <TrendingUp className="w-3 h-3" /> : trend === 'down' ? <ChevronDown className="w-3 h-3" /> : <span className="w-3 h-3 inline-block" />}
        {change}
      </p>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function AdminExportDashboardPage() {
  const { isAuthorized, isLoading } = useStaffGuard(['federation']);
  const { addToast, toasts, removeToast } = useToast();

  const [activeTab, setActiveTab] = useState<ActiveTab>('competition_results');
  const [search, setSearch] = useState('');
  const [filterDiscipline, setFilterDiscipline] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterRole, setFilterRole] = useState('');
  const [filterStatCategory, setFilterStatCategory] = useState('');
  const [showFilters, setShowFilters] = useState(true);
  const [exportStatus, setExportStatus] = useState<ExportStatus>('idle');
  const [expandedLog, setExpandedLog] = useState<string | null>(null);

  // ─── Filtered data ────────────────────────────────────────────────────────

  const filteredResults = COMPETITION_RESULTS.filter((r) => {
    const q = search.toLowerCase();
    return (
      (!q || r.athlete.toLowerCase().includes(q) || r.club.toLowerCase().includes(q) || r.competition.toLowerCase().includes(q)) &&
      (!filterDiscipline || r.discipline === filterDiscipline) &&
      (!filterCategory || r.category === filterCategory)
    );
  });

  const filteredRankings = ATHLETE_RANKINGS.filter((r) => {
    const q = search.toLowerCase();
    return (
      (!q || r.athlete.toLowerCase().includes(q) || r.club.toLowerCase().includes(q) || r.license.toLowerCase().includes(q)) &&
      (!filterCategory || r.category === filterCategory)
    );
  });

  const filteredAuditLogs = AUDIT_LOGS.filter((r) => {
    const q = search.toLowerCase();
    return (
      (!q || r.user.toLowerCase().includes(q) || r.entity_name.toLowerCase().includes(q) || r.action.toLowerCase().includes(q)) &&
      (!filterStatus || r.status === filterStatus) &&
      (!filterRole || r.role === filterRole)
    );
  });

  const filteredStats = FEDERATION_STATS.filter((r) => {
    const q = search.toLowerCase();
    return (
      (!q || r.metric.toLowerCase().includes(q)) &&
      (!filterStatCategory || r.category === filterStatCategory)
    );
  });

  const activeCount =
    activeTab === 'competition_results' ? filteredResults.length :
    activeTab === 'athlete_rankings' ? filteredRankings.length :
    activeTab === 'audit_logs' ? filteredAuditLogs.length :
    filteredStats.length;

  // ─── Export ───────────────────────────────────────────────────────────────

  const handleExport = useCallback(async (format: ExportFormat) => {
    setExportStatus('loading');
    await new Promise((r) => setTimeout(r, 700));
    try {
      if (activeTab === 'competition_results') {
        const rows = filteredResults.map((r) => ({
          'Rang': String(r.rank), 'Médaille': r.medal, 'Athlète': r.athlete, 'Licence': r.license,
          'Club': r.club, 'Ligue': r.ligue, 'Catégorie': r.category, 'Discipline': r.discipline,
          'Compétition': r.competition, 'Date': r.date, 'Score': r.score,
        }));
        if (format === 'csv') {
          downloadCSV(toCSV(rows), `resultats_competitions_${Date.now()}.csv`);
        } else {
          downloadPDF('Résultats des Compétitions', 'Classements officiels par discipline et catégorie', Object.keys(rows[0]), rows.map((r) => Object.values(r)), `resultats_competitions_${Date.now()}`);
        }
      } else if (activeTab === 'athlete_rankings') {
        const rows = filteredRankings.map((r) => ({
          'Rang': String(r.rank), 'Athlète': r.athlete, 'Licence': r.license, 'Club': r.club,
          'Ligue': r.ligue, 'Ceinture': r.belt, 'Catégorie': r.category, 'Genre': r.gender,
          'Compétitions': String(r.competitions), 'Victoires': String(r.wins), 'Défaites': String(r.losses),
          'Médailles': String(r.medals), 'Points': String(r.points),
        }));
        if (format === 'csv') {
          downloadCSV(toCSV(rows), `classements_athletes_${Date.now()}.csv`);
        } else {
          downloadPDF('Classements des Athlètes', 'Ranking fédéral par points et performances', Object.keys(rows[0]), rows.map((r) => Object.values(r)), `classements_athletes_${Date.now()}`);
        }
      } else if (activeTab === 'audit_logs') {
        const rows = filteredAuditLogs.map((r) => ({
          'ID': r.id, 'Horodatage': r.timestamp, 'Utilisateur': r.user, 'Rôle': r.role,
          'Action': r.action, 'Entité': r.entity, 'Nom entité': r.entity_name,
          'Statut': r.status, 'IP': r.ip, 'Détails': r.details,
        }));
        if (format === 'csv') {
          downloadCSV(toCSV(rows), `audit_logs_${Date.now()}.csv`);
        } else {
          downloadPDF('Logs d\'Audit Système', 'Traçabilité complète des actions administratives', Object.keys(rows[0]), rows.map((r) => Object.values(r)), `audit_logs_${Date.now()}`);
        }
      } else {
        const rows = filteredStats.map((r) => ({
          'Catégorie': r.category, 'Indicateur': r.metric, 'Valeur': String(r.value),
          'Évolution': r.change, 'Tendance': r.trend === 'up' ? '↑' : r.trend === 'down' ? '↓' : '→',
          'Période': r.period,
        }));
        if (format === 'csv') {
          downloadCSV(toCSV(rows), `statistiques_federation_${Date.now()}.csv`);
        } else {
          downloadPDF('Statistiques Fédérales', 'Indicateurs clés de performance — Saison 2026', Object.keys(rows[0]), rows.map((r) => Object.values(r)), `statistiques_federation_${Date.now()}`);
        }
      }
      setExportStatus('done');
      addToast({ type: 'success', message: `Export ${format.toUpperCase()} généré — ${activeCount} enregistrement(s)` });
    } catch {
      setExportStatus('error');
      addToast({ type: 'error', message: 'Erreur lors de la génération de l\'export' });
    } finally {
      setTimeout(() => setExportStatus('idle'), 2500);
    }
  }, [activeTab, filteredResults, filteredRankings, filteredAuditLogs, filteredStats, activeCount, addToast]);

  const resetFilters = () => {
    setSearch('');
    setFilterDiscipline('');
    setFilterCategory('');
    setFilterStatus('');
    setFilterRole('');
    setFilterStatCategory('');
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-[#1e3a5f]" />
      </div>
    );
  }

  if (!isAuthorized) return null;

  // ─── Tab config ───────────────────────────────────────────────────────────

  const tabs: { key: ActiveTab; label: string; icon: React.ReactNode; count: number; accent: string }[] = [
    { key: 'competition_results', label: 'Résultats Compétitions', icon: <Trophy className="w-4 h-4" />, count: filteredResults.length, accent: 'text-orange-600' },
    { key: 'athlete_rankings', label: 'Classements Athlètes', icon: <Medal className="w-4 h-4" />, count: filteredRankings.length, accent: 'text-amber-600' },
    { key: 'audit_logs', label: 'Logs d\'Audit', icon: <ClipboardList className="w-4 h-4" />, count: filteredAuditLogs.length, accent: 'text-violet-600' },
    { key: 'federation_stats', label: 'Statistiques Fédérales', icon: <BarChart3 className="w-4 h-4" />, count: filteredStats.length, accent: 'text-teal-600' },
  ];

  const disciplines = ['Kyorugi', 'Poomsae', 'Cassé'];
  const categories = [...new Set([...COMPETITION_RESULTS.map((r) => r.category), ...ATHLETE_RANKINGS.map((r) => r.category)])];
  const auditStatuses = ['success', 'warning', 'error'];
  const auditRoles = ['federation', 'super_admin', 'staff', 'club_manager'];
  const statCategories = [...new Set(FEDERATION_STATS.map((r) => r.category))];

  const STATUS_CONFIG = {
    success: { label: 'Succès', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    warning: { label: 'Avertissement', color: 'bg-amber-50 text-amber-700 border-amber-200' },
    error: { label: 'Erreur', color: 'bg-red-50 text-red-700 border-red-200' },
  };

  const ACTION_COLORS: Record<string, string> = {
    export: 'bg-sky-50 text-sky-700',
    approve: 'bg-emerald-50 text-emerald-700',
    update: 'bg-blue-50 text-blue-700',
    create: 'bg-teal-50 text-teal-700',
    delete: 'bg-red-50 text-red-700',
    login: 'bg-violet-50 text-violet-700',
    assign: 'bg-indigo-50 text-indigo-700',
    archive: 'bg-gray-100 text-gray-700',
    reject: 'bg-orange-50 text-orange-700',
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <div className="w-9 h-9 rounded-xl bg-[#1e3a5f] flex items-center justify-center shadow-sm">
                <FileDown className="w-5 h-5 text-white" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-[#1e3a5f] uppercase tracking-widest">Administration Fédérale</span>
                  <span className="flex items-center gap-1 text-xs bg-red-50 text-red-700 border border-red-200 rounded-full px-2 py-0.5 font-semibold">
                    <Shield className="w-3 h-3" /> Accès restreint
                  </span>
                </div>
              </div>
            </div>
            <h1 className="text-2xl font-bold text-slate-900">Dashboard Export Admin</h1>
            <p className="text-sm text-slate-500 mt-0.5">Résultats compétitions · Classements athlètes · Logs d'audit · Statistiques fédérales</p>
          </div>

          {/* KPI summary strip */}
          <div className="flex gap-3 flex-wrap">
            <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-center min-w-[90px]">
              <p className="text-xs text-slate-500 font-medium">Compétitions</p>
              <p className="text-lg font-bold text-orange-600">24</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-center min-w-[90px]">
              <p className="text-xs text-slate-500 font-medium">Athlètes</p>
              <p className="text-lg font-bold text-amber-600">3 847</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-center min-w-[90px]">
              <p className="text-xs text-slate-500 font-medium">Clubs</p>
              <p className="text-lg font-bold text-teal-600">142</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-center min-w-[90px]">
              <p className="text-xs text-slate-500 font-medium">Logs audit</p>
              <p className="text-lg font-bold text-violet-600">{AUDIT_LOGS.length}</p>
            </div>
          </div>
        </div>

        {/* ── Tabs ── */}
        <div className="flex flex-wrap gap-1 bg-white border border-slate-200 rounded-xl p-1 mb-6 w-fit">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              onClick={() => { setActiveTab(tab.key); resetFilters(); }}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                activeTab === tab.key ? 'bg-[#1e3a5f] text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <span className={activeTab === tab.key ? 'text-white' : tab.accent}>{tab.icon}</span>
              <span className="hidden sm:inline">{tab.label}</span>
              <span className={`text-xs px-1.5 py-0.5 rounded-full font-semibold ${activeTab === tab.key ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'}`}>
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        {/* ── Filters ── */}
        <div className="bg-white border border-slate-200 rounded-xl mb-5">
          <div
            className="flex items-center justify-between px-5 py-3 cursor-pointer"
            onClick={() => setShowFilters((v) => !v)}
          >
            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-slate-400" />
              <span className="text-sm font-semibold text-slate-700">Filtres</span>
              {(search || filterDiscipline || filterCategory || filterStatus || filterRole || filterStatCategory) && (
                <span className="text-xs bg-[#1e3a5f] text-white rounded-full px-2 py-0.5">actifs</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={(e) => { e.stopPropagation(); resetFilters(); }}
                className="text-xs text-slate-400 hover:text-slate-600 flex items-center gap-1"
              >
                <RefreshCw className="w-3 h-3" /> Réinitialiser
              </button>
              {showFilters ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
            </div>
          </div>

          {showFilters && (
            <div className="px-5 pb-4 border-t border-slate-100 pt-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {/* Search */}
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Rechercher…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f]"
                  />
                </div>

                {/* Discipline (results + rankings) */}
                {(activeTab === 'competition_results') && (
                  <select value={filterDiscipline} onChange={(e) => setFilterDiscipline(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] bg-white">
                    <option value="">Toutes les disciplines</option>
                    {disciplines.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                )}

                {/* Category */}
                {(activeTab === 'competition_results' || activeTab === 'athlete_rankings') && (
                  <select value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] bg-white">
                    <option value="">Toutes les catégories</option>
                    {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                )}

                {/* Audit status */}
                {activeTab === 'audit_logs' && (
                  <>
                    <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] bg-white">
                      <option value="">Tous les statuts</option>
                      {auditStatuses.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                    <select value={filterRole} onChange={(e) => setFilterRole(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] bg-white">
                      <option value="">Tous les rôles</option>
                      {auditRoles.map((r) => <option key={r} value={r}>{r}</option>)}
                    </select>
                  </>
                )}

                {/* Stats category */}
                {activeTab === 'federation_stats' && (
                  <select value={filterStatCategory} onChange={(e) => setFilterStatCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] bg-white">
                    <option value="">Toutes les catégories</option>
                    {statCategories.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                )}
              </div>
            </div>
          )}
        </div>

        {/* ── Export bar ── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
          <div className="flex items-center gap-2 text-sm text-slate-600">
            <Eye className="w-4 h-4 text-slate-400" />
            <span><span className="font-semibold text-slate-900">{activeCount}</span> enregistrement(s)</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => handleExport('csv')}
              disabled={exportStatus === 'loading' || activeCount === 0}
              className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
            >
              {exportStatus === 'loading' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />}
              Export CSV
            </button>
            <button
              onClick={() => handleExport('pdf')}
              disabled={exportStatus === 'loading' || activeCount === 0}
              className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#1e3a5f] hover:bg-[#162d4a] disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
            >
              {exportStatus === 'loading' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
              Export PDF
            </button>
            {exportStatus === 'done' && (
              <span className="flex items-center gap-1 text-sm text-emerald-600 font-semibold">
                <CheckCircle2 className="w-4 h-4" /> Exporté
              </span>
            )}
            {exportStatus === 'error' && (
              <span className="flex items-center gap-1 text-sm text-red-600 font-semibold">
                <AlertCircle className="w-4 h-4" /> Erreur
              </span>
            )}
          </div>
        </div>

        {/* ── Data Tables ── */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">

          {/* Competition Results */}
          {activeTab === 'competition_results' && (
            filteredResults.length === 0 ? (
              <EmptyState onReset={resetFilters} />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200">
                      {['Rang', 'Médaille', 'Athlète', 'Licence', 'Club', 'Ligue', 'Catégorie', 'Discipline', 'Compétition', 'Date', 'Score'].map((h) => (
                        <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredResults.map((r, i) => (
                      <tr key={i} className="hover:bg-slate-50 transition-colors">
                        <td className="px-4 py-3 font-bold text-slate-900">#{r.rank}</td>
                        <td className="px-4 py-3 text-base">{r.medal}</td>
                        <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">{r.athlete}</td>
                        <td className="px-4 py-3 text-slate-500 font-mono text-xs">{r.license}</td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{r.club}</td>
                        <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{r.ligue}</td>
                        <td className="px-4 py-3"><span className="px-2 py-0.5 bg-orange-50 text-orange-700 rounded-full text-xs font-medium whitespace-nowrap">{r.category}</span></td>
                        <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${r.discipline === 'Kyorugi' ? 'bg-blue-50 text-blue-700' : r.discipline === 'Poomsae' ? 'bg-purple-50 text-purple-700' : 'bg-rose-50 text-rose-700'}`}>{r.discipline}</span></td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{r.competition}</td>
                        <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{r.date}</td>
                        <td className="px-4 py-3 font-mono font-semibold text-slate-700">{r.score}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}

          {/* Athlete Rankings */}
          {activeTab === 'athlete_rankings' && (
            filteredRankings.length === 0 ? (
              <EmptyState onReset={resetFilters} />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200">
                      {['#', 'Tendance', 'Athlète', 'Licence', 'Club', 'Ligue', 'Ceinture', 'Catégorie', 'G', 'Compét.', 'V', 'D', 'Médailles', 'Points'].map((h) => (
                        <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredRankings.map((r, i) => (
                      <tr key={i} className="hover:bg-slate-50 transition-colors">
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold ${r.rank <= 3 ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600'}`}>
                            {r.rank}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {r.trend === 'up' && <TrendingUp className="w-4 h-4 text-emerald-500" />}
                          {r.trend === 'down' && <ChevronDown className="w-4 h-4 text-red-400" />}
                          {r.trend === 'stable' && <span className="text-slate-300 text-xs font-bold">—</span>}
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-900 whitespace-nowrap">{r.athlete}</td>
                        <td className="px-4 py-3 text-slate-500 font-mono text-xs">{r.license}</td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{r.club}</td>
                        <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{r.ligue}</td>
                        <td className="px-4 py-3"><span className="px-2 py-0.5 bg-yellow-50 text-yellow-700 rounded-full text-xs font-medium whitespace-nowrap">{r.belt}</span></td>
                        <td className="px-4 py-3"><span className="px-2 py-0.5 bg-teal-50 text-teal-700 rounded-full text-xs font-medium whitespace-nowrap">{r.category}</span></td>
                        <td className="px-4 py-3 text-center"><span className={`px-1.5 py-0.5 rounded text-xs font-bold ${r.gender === 'H' ? 'bg-blue-50 text-blue-700' : 'bg-pink-50 text-pink-700'}`}>{r.gender}</span></td>
                        <td className="px-4 py-3 text-center font-semibold text-slate-700">{r.competitions}</td>
                        <td className="px-4 py-3 text-center font-bold text-emerald-600">{r.wins}</td>
                        <td className="px-4 py-3 text-center font-bold text-red-400">{r.losses}</td>
                        <td className="px-4 py-3 text-center font-bold text-amber-600">{r.medals}</td>
                        <td className="px-4 py-3 text-center">
                          <span className="inline-block bg-[#1e3a5f] text-white text-xs font-bold px-2.5 py-1 rounded-lg">{r.points}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}

          {/* Audit Logs */}
          {activeTab === 'audit_logs' && (
            filteredAuditLogs.length === 0 ? (
              <EmptyState onReset={resetFilters} />
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredAuditLogs.map((log) => (
                  <div key={log.id} className="hover:bg-slate-50 transition-colors">
                    <div
                      className="flex items-center gap-3 px-5 py-3.5 cursor-pointer"
                      onClick={() => setExpandedLog(expandedLog === log.id ? null : log.id)}
                    >
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${STATUS_CONFIG[log.status].color}`}>
                        {log.status === 'success' ? <CheckCircle2 className="w-3 h-3" /> : log.status === 'warning' ? <AlertCircle className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
                        {STATUS_CONFIG[log.status].label}
                      </span>
                      <span className={`px-2 py-0.5 rounded text-xs font-semibold ${ACTION_COLORS[log.action] ?? 'bg-slate-100 text-slate-600'}`}>{log.action}</span>
                      <span className="text-sm font-medium text-slate-900 flex-1 min-w-0 truncate">{log.entity_name}</span>
                      <span className="text-xs text-slate-500 whitespace-nowrap hidden sm:block">{log.user}</span>
                      <span className="text-xs text-slate-400 whitespace-nowrap hidden md:block font-mono">{log.timestamp}</span>
                      <span className="text-xs text-slate-400 font-mono hidden lg:block">{log.ip}</span>
                      {expandedLog === log.id ? <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" /> : <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />}
                    </div>
                    {expandedLog === log.id && (
                      <div className="px-5 pb-4 bg-slate-50 border-t border-slate-100">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-3">
                          <div><p className="text-xs text-slate-400 font-medium mb-0.5">ID Log</p><p className="text-xs font-mono text-slate-700">{log.id}</p></div>
                          <div><p className="text-xs text-slate-400 font-medium mb-0.5">Utilisateur</p><p className="text-xs text-slate-700">{log.user}</p></div>
                          <div><p className="text-xs text-slate-400 font-medium mb-0.5">Rôle</p><p className="text-xs text-slate-700">{log.role}</p></div>
                          <div><p className="text-xs text-slate-400 font-medium mb-0.5">Entité</p><p className="text-xs text-slate-700">{log.entity}</p></div>
                          <div><p className="text-xs text-slate-400 font-medium mb-0.5">Horodatage</p><p className="text-xs font-mono text-slate-700">{log.timestamp}</p></div>
                          <div><p className="text-xs text-slate-400 font-medium mb-0.5">Adresse IP</p><p className="text-xs font-mono text-slate-700">{log.ip}</p></div>
                          <div className="col-span-2"><p className="text-xs text-slate-400 font-medium mb-0.5">Détails</p><p className="text-xs text-slate-700">{log.details}</p></div>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )
          )}

          {/* Federation Stats */}
          {activeTab === 'federation_stats' && (
            filteredStats.length === 0 ? (
              <EmptyState onReset={resetFilters} />
            ) : (
              <>
                {/* KPI cards by category */}
                {statCategories.filter((cat) => !filterStatCategory || cat === filterStatCategory).map((cat) => {
                  const catStats = filteredStats.filter((s) => s.category === cat);
                  if (!catStats.length) return null;
                  return (
                    <div key={cat} className="p-5 border-b border-slate-100 last:border-b-0">
                      <div className="flex items-center gap-2 mb-4">
                        {cat === 'Athlètes' && <Users className="w-4 h-4 text-amber-600" />}
                        {cat === 'Compétitions' && <Trophy className="w-4 h-4 text-orange-600" />}
                        {cat === 'Clubs' && <Building2 className="w-4 h-4 text-teal-600" />}
                        {cat === 'Finances' && <Star className="w-4 h-4 text-violet-600" />}
                        <h3 className="text-sm font-bold text-slate-700 uppercase tracking-wide">{cat}</h3>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        {catStats.map((s, i) => (
                          <StatCard key={i} label={s.metric} value={s.value} change={`${s.change} ${s.period}`} trend={s.trend} />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </>
            )
          )}
        </div>

        {/* ── Footer note ── */}
        <div className="mt-4 flex items-start gap-2 text-xs text-slate-400">
          <Download className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          <span>
            Export CSV : encodage UTF-8 BOM, tous les enregistrements filtrés. Export PDF : ouvre une fenêtre d'impression avec en-tête officiel TKD365.
          </span>
        </div>
      </div>
    </div>
  );
}

function EmptyState({ onReset }: { onReset: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-slate-400">
      <Search className="w-10 h-10 mb-3 opacity-40" />
      <p className="text-sm font-medium">Aucun résultat pour ces filtres</p>
      <button onClick={onReset} className="mt-3 text-xs text-[#1e3a5f] hover:underline font-medium">Réinitialiser les filtres</button>
    </div>
  );
}
