'use client';
import React, { useState, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { FileText, FileSpreadsheet, Filter, Search, Users, Trophy, ShieldCheck, Calendar, Loader2, CheckCircle2, AlertCircle, X, ChevronDown, BarChart2, ClipboardList,  } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type ReportType = 'athlete_roster' | 'competition_results' | 'compliance_audit';
type ExportFormat = 'csv' | 'pdf';
type ExportStatus = 'idle' | 'loading' | 'done' | 'error';

interface DateFilters {
  dateFrom: string;
  dateTo: string;
  club: string;
  ligue: string;
  status: string;
  search: string;
  discipline: string;
}

// ─── Mock Data ────────────────────────────────────────────────────────────────

const MOCK_ATHLETE_ROSTER = [
  { full_name: 'Ahmed Ben Ali', license: 'TKD-2024-001', club: 'Club Étoile Tunis', ligue: 'Ligue Tunis', belt: 'Ceinture Noire 1er Dan', gender: 'Homme', birth_year: '2008', insurance_status: 'Valide', license_status: 'Actif', last_competition: '14/04/2026' },
  { full_name: 'Sarra Khelifi', license: 'TKD-2024-004', club: 'Club Bizerte TKD', ligue: 'Ligue Nord', belt: 'Ceinture Rouge', gender: 'Femme', birth_year: '2010', insurance_status: 'Valide', license_status: 'Actif', last_competition: '04/05/2026' },
  { full_name: 'Youssef Mansouri', license: 'TKD-2024-003', club: 'Club Sousse Elite', ligue: 'Ligue Sousse', belt: 'Ceinture Noire 2e Dan', gender: 'Homme', birth_year: '2006', insurance_status: 'Valide', license_status: 'Actif', last_competition: '04/05/2026' },
  { full_name: 'Nour Hamdi', license: 'TKD-2024-006', club: 'Club Ariana TKD', ligue: 'Ligue Tunis', belt: 'Ceinture Noire 1er Dan', gender: 'Femme', birth_year: '2009', insurance_status: 'Expiré', license_status: 'Actif', last_competition: '04/05/2026' },
  { full_name: 'Bilel Chaabane', license: 'TKD-2024-007', club: 'Club Monastir TKD', ligue: 'Ligue Centre', belt: 'Ceinture Bleue', gender: 'Homme', birth_year: '2007', insurance_status: 'Valide', license_status: 'Suspendu', last_competition: '14/04/2026' },
  { full_name: 'Karim Bouazizi', license: 'TKD-2024-005', club: 'Club Nabeul TKD', ligue: 'Ligue Cap Bon', belt: 'Ceinture Noire 1er Dan', gender: 'Homme', birth_year: '2008', insurance_status: 'Valide', license_status: 'Actif', last_competition: '14/04/2026' },
  { full_name: 'Ines Trabelsi', license: 'TKD-2024-012', club: 'Club Sfax TKD', ligue: 'Ligue Sfax', belt: 'Ceinture Verte', gender: 'Femme', birth_year: '2011', insurance_status: 'Valide', license_status: 'Actif', last_competition: '22/03/2026' },
  { full_name: 'Mohamed Gharbi', license: 'TKD-2024-015', club: 'Club Gafsa TKD', ligue: 'Ligue Sud', belt: 'Ceinture Jaune', gender: 'Homme', birth_year: '2012', insurance_status: 'En attente', license_status: 'En attente', last_competition: '—' },
];

const MOCK_COMPETITION_RESULTS = [
  { competition: 'Championnat National U18', date: '14/04/2026', discipline: 'Kyorugi', location: 'Tunis', athlete: 'Ahmed Ben Ali', club: 'Club Étoile Tunis', category: 'U18 -58kg', rank: '1er', medal: '🥇 Or', score: '12-8' },
  { competition: 'Championnat National U18', date: '14/04/2026', discipline: 'Kyorugi', location: 'Tunis', athlete: 'Bilel Chaabane', club: 'Club Monastir TKD', category: 'U18 -58kg', rank: '2e', medal: '🥈 Argent', score: '8-12' },
  { competition: 'Championnat National U18', date: '14/04/2026', discipline: 'Kyorugi', location: 'Tunis', athlete: 'Karim Bouazizi', club: 'Club Nabeul TKD', category: 'U18 -58kg', rank: '3e', medal: '🥉 Bronze', score: '7-9' },
  { competition: 'Championnat National Poomsae', date: '04/05/2026', discipline: 'Poomsae', location: 'Sousse', athlete: 'Youssef Mansouri', club: 'Club Sousse Elite', category: 'Senior Homme Dan', rank: '1er', medal: '🥇 Or', score: '8.45' },
  { competition: 'Championnat National Poomsae', date: '04/05/2026', discipline: 'Poomsae', location: 'Sousse', athlete: 'Nour Hamdi', club: 'Club Ariana TKD', category: 'U18 Femme Dan', rank: '2e', medal: '🥈 Argent', score: '8.12' },
  { competition: 'Open Ligue Sfax', date: '22/03/2026', discipline: 'Kyorugi', location: 'Sfax', athlete: 'Ines Trabelsi', club: 'Club Sfax TKD', category: 'U15 Femme -37kg', rank: '1er', medal: '🥇 Or', score: '9-4' },
  { competition: 'Coupe Interclubs', date: '10/05/2026', discipline: 'Kyorugi', location: 'Monastir', athlete: 'Ahmed Ben Ali', club: 'Club Étoile Tunis', category: 'U18 -58kg', rank: '1er', medal: '🥇 Or', score: '15-6' },
  { competition: 'Coupe Interclubs', date: '10/05/2026', discipline: 'Kyorugi', location: 'Monastir', athlete: 'Karim Bouazizi', club: 'Club Nabeul TKD', category: 'U18 -58kg', rank: '2e', medal: '🥈 Argent', score: '6-15' },
];

const MOCK_COMPLIANCE_AUDIT = [
  { entity: 'Club Étoile Tunis', type: 'Club', ligue: 'Ligue Tunis', license_valid: 'Oui', insurance_valid: 'Oui', documents_complete: 'Oui', last_audit: '01/04/2026', compliance_score: '98%', status: 'Conforme', issues: '—' },
  { entity: 'Club Monastir TKD', type: 'Club', ligue: 'Ligue Centre', license_valid: 'Oui', insurance_valid: 'Oui', documents_complete: 'Partiel', last_audit: '15/03/2026', compliance_score: '82%', status: 'Partiel', issues: 'Statuts manquants' },
  { entity: 'Club Sfax TKD', type: 'Club', ligue: 'Ligue Sfax', license_valid: 'Oui', insurance_valid: 'Expiré', documents_complete: 'Non', last_audit: '10/02/2026', compliance_score: '55%', status: 'Non conforme', issues: 'Assurance expirée, docs manquants' },
  { entity: 'Club Ariana TKD', type: 'Club', ligue: 'Ligue Tunis', license_valid: 'Oui', insurance_valid: 'Oui', documents_complete: 'Oui', last_audit: '20/04/2026', compliance_score: '100%', status: 'Conforme', issues: '—' },
  { entity: 'Club Nabeul TKD', type: 'Club', ligue: 'Ligue Cap Bon', license_valid: 'Expiré', insurance_valid: 'Oui', documents_complete: 'Oui', last_audit: '05/03/2026', compliance_score: '70%', status: 'Partiel', issues: 'Licence fédérale expirée' },
  { entity: 'Club Gafsa TKD', type: 'Club', ligue: 'Ligue Sud', license_valid: 'Non', insurance_valid: 'Non', documents_complete: 'Non', last_audit: '—', compliance_score: '10%', status: 'Non conforme', issues: 'Dossier incomplet, non affilié' },
  { entity: 'Club Sousse Elite', type: 'Club', ligue: 'Ligue Sousse', license_valid: 'Oui', insurance_valid: 'Oui', documents_complete: 'Oui', last_audit: '28/04/2026', compliance_score: '95%', status: 'Conforme', issues: '—' },
  { entity: 'Club Bizerte TKD', type: 'Club', ligue: 'Ligue Nord', license_valid: 'Oui', insurance_valid: 'Oui', documents_complete: 'Partiel', last_audit: '12/04/2026', compliance_score: '88%', status: 'Partiel', issues: 'Rapport annuel en attente' },
];

// ─── CSV Export Helper ─────────────────────────────────────────────────────────

function exportCSV(data: Record<string, unknown>[], filename: string) {
  if (!data.length) return;
  const headers = Object.keys(data[0]);
  const rows = data.map(row => headers.map(h => `"${String(row[h] ?? '').replace(/"/g, '""')}"`).join(','));
  const csv = [headers.join(','), ...rows].join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// ─── PDF Export Helper ─────────────────────────────────────────────────────────

function exportPDF(title: string, data: Record<string, unknown>[], filename: string) {
  if (!data.length) return;
  const headers = Object.keys(data[0]);
  const colWidth = Math.floor(180 / headers.length);
  const rows = data.map(row =>
    `<tr>${headers.map(h => `<td style="padding:4px 6px;border:1px solid #e2e8f0;font-size:10px;">${String(row[h] ?? '')}</td>`).join('')}</tr>`
  ).join('');
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title>
  <style>body{font-family:sans-serif;padding:20px}h1{font-size:18px;margin-bottom:4px}p{font-size:12px;color:#64748b;margin-bottom:16px}table{border-collapse:collapse;width:100%}th{background:#1e293b;color:#fff;padding:6px 8px;font-size:11px;text-align:left}tr:nth-child(even){background:#f8fafc}</style>
  </head><body>
  <h1>${title}</h1><p>Généré le ${new Date().toLocaleDateString('fr-FR')} — TKD365 Platform</p>
  <table><thead><tr>${headers.map(h => `<th>${h.replace(/_/g, ' ')}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>
  </body></html>`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, '_blank');
  if (win) {
    win.onload = () => { win.print(); URL.revokeObjectURL(url); };
  }
}

// ─── Report Config ─────────────────────────────────────────────────────────────

const REPORT_TYPES: { key: ReportType; label: string; icon: React.ElementType; color: string; bg: string; border: string; description: string }[] = [
  {
    key: 'athlete_roster',
    label: 'Roster Athlètes',
    icon: Users,
    color: 'text-blue-700',
    bg: 'bg-blue-50',
    border: 'border-blue-200',
    description: 'Liste complète des athlètes avec licences, assurances et statuts',
  },
  {
    key: 'competition_results',
    label: 'Résultats Compétitions',
    icon: Trophy,
    color: 'text-amber-700',
    bg: 'bg-amber-50',
    border: 'border-amber-200',
    description: 'Classements, médailles et scores par compétition et discipline',
  },
  {
    key: 'compliance_audit',
    label: 'Audit Conformité',
    icon: ShieldCheck,
    color: 'text-emerald-700',
    bg: 'bg-emerald-50',
    border: 'border-emerald-200',
    description: 'Conformité des clubs : licences, assurances et documents fédéraux',
  },
];

// ─── Main Component ────────────────────────────────────────────────────────────

export default function ReportBuilderPage() {
  const { addToast } = useToast();
  const [activeReport, setActiveReport] = useState<ReportType>('athlete_roster');
  const [exportStatus, setExportStatus] = useState<ExportStatus>('idle');
  const [showFilters, setShowFilters] = useState(false);
  const [filters, setFilters] = useState<DateFilters>({
    dateFrom: '',
    dateTo: '',
    club: '',
    ligue: '',
    status: '',
    search: '',
    discipline: '',
  });

  const updateFilter = (key: keyof DateFilters, value: string) =>
    setFilters(prev => ({ ...prev, [key]: value }));

  const resetFilters = () =>
    setFilters({ dateFrom: '', dateTo: '', club: '', ligue: '', status: '', search: '', discipline: '' });

  // ── Filtered Data ──────────────────────────────────────────────────────────

  const filteredAthletes = MOCK_ATHLETE_ROSTER.filter(r => {
    const q = filters.search.toLowerCase();
    const matchSearch = !q || r.full_name.toLowerCase().includes(q) || r.license.toLowerCase().includes(q) || r.club.toLowerCase().includes(q);
    const matchClub = !filters.club || r.club.toLowerCase().includes(filters.club.toLowerCase());
    const matchLigue = !filters.ligue || r.ligue.toLowerCase().includes(filters.ligue.toLowerCase());
    const matchStatus = !filters.status || r.license_status === filters.status;
    return matchSearch && matchClub && matchLigue && matchStatus;
  });

  const filteredResults = MOCK_COMPETITION_RESULTS.filter(r => {
    const q = filters.search.toLowerCase();
    const matchSearch = !q || r.athlete.toLowerCase().includes(q) || r.competition.toLowerCase().includes(q) || r.club.toLowerCase().includes(q);
    const matchDiscipline = !filters.discipline || r.discipline === filters.discipline;
    const matchClub = !filters.club || r.club.toLowerCase().includes(filters.club.toLowerCase());
    return matchSearch && matchDiscipline && matchClub;
  });

  const filteredCompliance = MOCK_COMPLIANCE_AUDIT.filter(r => {
    const q = filters.search.toLowerCase();
    const matchSearch = !q || r.entity.toLowerCase().includes(q) || r.ligue.toLowerCase().includes(q);
    const matchLigue = !filters.ligue || r.ligue.toLowerCase().includes(filters.ligue.toLowerCase());
    const matchStatus = !filters.status || r.status === filters.status;
    return matchSearch && matchLigue && matchStatus;
  });

  // ── Export ─────────────────────────────────────────────────────────────────

  const handleExport = useCallback(async (format: ExportFormat) => {
    setExportStatus('loading');
    await new Promise(r => setTimeout(r, 900));
    try {
      if (activeReport === 'athlete_roster') {
        const data = filteredAthletes.map(r => ({
          'Nom Complet': r.full_name, 'Licence': r.license, 'Club': r.club, 'Ligue': r.ligue,
          'Ceinture': r.belt, 'Genre': r.gender, 'Année Naissance': r.birth_year,
          'Assurance': r.insurance_status, 'Statut Licence': r.license_status, 'Dernière Compétition': r.last_competition,
        }));
        if (format === 'csv') exportCSV(data, `roster_athletes_${Date.now()}.csv`);
        else exportPDF('Roster Athlètes', data, `roster_athletes_${Date.now()}.pdf`);
      } else if (activeReport === 'competition_results') {
        const data = filteredResults.map(r => ({
          'Compétition': r.competition, 'Date': r.date, 'Discipline': r.discipline, 'Lieu': r.location,
          'Athlète': r.athlete, 'Club': r.club, 'Catégorie': r.category, 'Classement': r.rank,
          'Médaille': r.medal, 'Score': r.score,
        }));
        if (format === 'csv') exportCSV(data, `resultats_competitions_${Date.now()}.csv`);
        else exportPDF('Résultats Compétitions', data, `resultats_competitions_${Date.now()}.pdf`);
      } else {
        const data = filteredCompliance.map(r => ({
          'Entité': r.entity, 'Type': r.type, 'Ligue': r.ligue, 'Licence Valide': r.license_valid,
          'Assurance Valide': r.insurance_valid, 'Documents Complets': r.documents_complete,
          'Dernier Audit': r.last_audit, 'Score Conformité': r.compliance_score, 'Statut': r.status, 'Problèmes': r.issues,
        }));
        if (format === 'csv') exportCSV(data, `audit_conformite_${Date.now()}.csv`);
        else exportPDF('Audit Conformité', data, `audit_conformite_${Date.now()}.pdf`);
      }
      setExportStatus('done');
      addToast(`Export ${format.toUpperCase()} généré avec succès`, 'success');
      setTimeout(() => setExportStatus('idle'), 2500);
    } catch {
      setExportStatus('error');
      addToast('Erreur lors de l\'export', 'error');
      setTimeout(() => setExportStatus('idle'), 2500);
    }
  }, [activeReport, filteredAthletes, filteredResults, filteredCompliance, addToast]);

  const activeConfig = REPORT_TYPES.find(r => r.key === activeReport)!;
  const currentData = activeReport === 'athlete_roster' ? filteredAthletes : activeReport === 'competition_results' ? filteredResults : filteredCompliance;
  const activeFiltersCount = Object.values(filters).filter(Boolean).length;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer />

      <div className="max-w-screen-xl mx-auto px-4 sm:px-6 py-8">

        {/* ── Header ── */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-1">
            <div className="w-10 h-10 rounded-xl bg-slate-800 flex items-center justify-center">
              <BarChart2 className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900" style={{ fontFamily: 'DM Sans, sans-serif' }}>
                Générateur de Rapports
              </h1>
              <p className="text-sm text-slate-500">Exportez les données fédérales en CSV ou PDF avec filtres avancés</p>
            </div>
          </div>
        </div>

        {/* ── Report Type Selector ── */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
          {REPORT_TYPES.map(rt => {
            const Icon = rt.icon;
            const isActive = activeReport === rt.key;
            return (
              <button
                key={rt.key}
                onClick={() => setActiveReport(rt.key)}
                className={`text-left p-4 rounded-xl border-2 transition-all ${
                  isActive
                    ? `${rt.bg} ${rt.border} shadow-sm`
                    : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${isActive ? rt.bg : 'bg-slate-100'}`}>
                    <Icon className={`w-5 h-5 ${isActive ? rt.color : 'text-slate-500'}`} />
                  </div>
                  <div>
                    <p className={`font-semibold text-sm ${isActive ? rt.color : 'text-slate-700'}`}>{rt.label}</p>
                    <p className="text-xs text-slate-500 mt-0.5 leading-snug">{rt.description}</p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* ── Toolbar ── */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 mb-4">
          <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
            {/* Search */}
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Rechercher..."
                value={filters.search}
                onChange={e => updateFilter('search', e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-300 bg-slate-50"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {/* Date From */}
              <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                <Calendar className="w-4 h-4 text-slate-400" />
                <input
                  type="date"
                  value={filters.dateFrom}
                  onChange={e => updateFilter('dateFrom', e.target.value)}
                  className="text-sm bg-transparent focus:outline-none text-slate-700"
                  title="Date de début"
                />
              </div>
              <span className="text-slate-400 text-sm">→</span>
              <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                <Calendar className="w-4 h-4 text-slate-400" />
                <input
                  type="date"
                  value={filters.dateTo}
                  onChange={e => updateFilter('dateTo', e.target.value)}
                  className="text-sm bg-transparent focus:outline-none text-slate-700"
                  title="Date de fin"
                />
              </div>

              {/* More Filters Toggle */}
              <button
                onClick={() => setShowFilters(v => !v)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm border transition-colors ${
                  showFilters || activeFiltersCount > 0
                    ? 'bg-slate-800 text-white border-slate-800' :'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Filter className="w-4 h-4" />
                Filtres
                {activeFiltersCount > 0 && (
                  <span className="ml-1 bg-white text-slate-800 text-xs font-bold rounded-full w-4 h-4 flex items-center justify-center">
                    {activeFiltersCount}
                  </span>
                )}
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showFilters ? 'rotate-180' : ''}`} />
              </button>

              {activeFiltersCount > 0 && (
                <button onClick={resetFilters} className="flex items-center gap-1 text-sm text-slate-500 hover:text-red-500 transition-colors">
                  <X className="w-3.5 h-3.5" /> Réinitialiser
                </button>
              )}
            </div>
          </div>

          {/* Expanded Filters */}
          {showFilters && (
            <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Club</label>
                <input
                  type="text"
                  placeholder="Nom du club..."
                  value={filters.club}
                  onChange={e => updateFilter('club', e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-300 bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Ligue</label>
                <input
                  type="text"
                  placeholder="Nom de la ligue..."
                  value={filters.ligue}
                  onChange={e => updateFilter('ligue', e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-300 bg-slate-50"
                />
              </div>
              {activeReport === 'competition_results' && (
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Discipline</label>
                  <select
                    value={filters.discipline}
                    onChange={e => updateFilter('discipline', e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-300 bg-slate-50"
                  >
                    <option value="">Toutes</option>
                    <option value="Kyorugi">Kyorugi</option>
                    <option value="Poomsae">Poomsae</option>
                  </select>
                </div>
              )}
              {(activeReport === 'athlete_roster' || activeReport === 'compliance_audit') && (
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Statut</label>
                  <select
                    value={filters.status}
                    onChange={e => updateFilter('status', e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-300 bg-slate-50"
                  >
                    <option value="">Tous</option>
                    {activeReport === 'athlete_roster' ? (
                      <>
                        <option value="Actif">Actif</option>
                        <option value="Suspendu">Suspendu</option>
                        <option value="En attente">En attente</option>
                      </>
                    ) : (
                      <>
                        <option value="Conforme">Conforme</option>
                        <option value="Partiel">Partiel</option>
                        <option value="Non conforme">Non conforme</option>
                      </>
                    )}
                  </select>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ── Data Table ── */}
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden mb-4">
          {/* Table Header */}
          <div className={`px-5 py-3 border-b border-slate-100 flex items-center justify-between ${activeConfig.bg}`}>
            <div className="flex items-center gap-2">
              <activeConfig.icon className={`w-4 h-4 ${activeConfig.color}`} />
              <span className={`font-semibold text-sm ${activeConfig.color}`}>{activeConfig.label}</span>
              <span className="ml-2 bg-white text-slate-600 text-xs font-medium px-2 py-0.5 rounded-full border border-slate-200">
                {currentData.length} entrée{currentData.length !== 1 ? 's' : ''}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-slate-400" />
              <span className="text-xs text-slate-500">Aperçu du rapport</span>
            </div>
          </div>

          <div className="overflow-x-auto">
            {/* Athlete Roster Table */}
            {activeReport === 'athlete_roster' && (
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-100">
                    {['Nom Complet', 'Licence', 'Club', 'Ligue', 'Ceinture', 'Genre', 'Naissance', 'Assurance', 'Statut', 'Dernière Compét.'].map(h => (
                      <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {filteredAthletes.map((r, i) => (
                    <tr key={i} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-3 font-medium text-slate-800 whitespace-nowrap">{r.full_name}</td>
                      <td className="px-4 py-3 text-slate-500 font-mono text-xs">{r.license}</td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{r.club}</td>
                      <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{r.ligue}</td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{r.belt}</td>
                      <td className="px-4 py-3 text-slate-500">{r.gender}</td>
                      <td className="px-4 py-3 text-slate-500">{r.birth_year}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                          r.insurance_status === 'Valide' ? 'bg-emerald-50 text-emerald-700' :
                          r.insurance_status === 'Expiré' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700'
                        }`}>{r.insurance_status}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                          r.license_status === 'Actif' ? 'bg-blue-50 text-blue-700' :
                          r.license_status === 'Suspendu' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700'
                        }`}>{r.license_status}</span>
                      </td>
                      <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{r.last_competition}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {/* Competition Results Table */}
            {activeReport === 'competition_results' && (
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-100">
                    {['Compétition', 'Date', 'Discipline', 'Lieu', 'Athlète', 'Club', 'Catégorie', 'Classement', 'Médaille', 'Score'].map(h => (
                      <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {filteredResults.map((r, i) => (
                    <tr key={i} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-3 font-medium text-slate-800 whitespace-nowrap">{r.competition}</td>
                      <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{r.date}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                          r.discipline === 'Kyorugi' ? 'bg-orange-50 text-orange-700' : 'bg-violet-50 text-violet-700'
                        }`}>{r.discipline}</span>
                      </td>
                      <td className="px-4 py-3 text-slate-500">{r.location}</td>
                      <td className="px-4 py-3 font-medium text-slate-700 whitespace-nowrap">{r.athlete}</td>
                      <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{r.club}</td>
                      <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{r.category}</td>
                      <td className="px-4 py-3 font-semibold text-slate-700">{r.rank}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{r.medal}</td>
                      <td className="px-4 py-3 font-mono text-slate-600">{r.score}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {/* Compliance Audit Table */}
            {activeReport === 'compliance_audit' && (
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-100">
                    {['Entité', 'Ligue', 'Licence', 'Assurance', 'Documents', 'Dernier Audit', 'Score', 'Statut', 'Problèmes'].map(h => (
                      <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {filteredCompliance.map((r, i) => (
                    <tr key={i} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-3 font-medium text-slate-800 whitespace-nowrap">{r.entity}</td>
                      <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{r.ligue}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                          r.license_valid === 'Oui' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                        }`}>{r.license_valid}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                          r.insurance_valid === 'Oui' ? 'bg-emerald-50 text-emerald-700' :
                          r.insurance_valid === 'Expiré' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700'
                        }`}>{r.insurance_valid}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                          r.documents_complete === 'Oui' ? 'bg-emerald-50 text-emerald-700' :
                          r.documents_complete === 'Partiel' ? 'bg-amber-50 text-amber-700' : 'bg-red-50 text-red-700'
                        }`}>{r.documents_complete}</span>
                      </td>
                      <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{r.last_audit}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                parseInt(r.compliance_score) >= 90 ? 'bg-emerald-500' :
                                parseInt(r.compliance_score) >= 70 ? 'bg-amber-500' : 'bg-red-500'
                              }`}
                              style={{ width: r.compliance_score }}
                            />
                          </div>
                          <span className="text-xs font-semibold text-slate-700">{r.compliance_score}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                          r.status === 'Conforme' ? 'bg-emerald-50 text-emerald-700' :
                          r.status === 'Partiel' ? 'bg-amber-50 text-amber-700' : 'bg-red-50 text-red-700'
                        }`}>{r.status}</span>
                      </td>
                      <td className="px-4 py-3 text-slate-500 text-xs max-w-xs truncate">{r.issues}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {currentData.length === 0 && (
              <div className="py-16 text-center">
                <Search className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                <p className="text-slate-500 font-medium">Aucun résultat trouvé</p>
                <p className="text-slate-400 text-sm mt-1">Modifiez vos filtres pour afficher des données</p>
              </div>
            )}
          </div>
        </div>

        {/* ── Export Actions ── */}
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <p className="font-semibold text-slate-800 text-sm">Exporter le rapport</p>
              <p className="text-xs text-slate-500 mt-0.5">
                {currentData.length} enregistrement{currentData.length !== 1 ? 's' : ''} · {activeConfig.label}
                {(filters.dateFrom || filters.dateTo) && (
                  <span className="ml-2 text-slate-400">
                    {filters.dateFrom && `Du ${filters.dateFrom}`}
                    {filters.dateTo && ` au ${filters.dateTo}`}
                  </span>
                )}
              </p>
            </div>

            <div className="flex items-center gap-3">
              {exportStatus === 'loading' && (
                <div className="flex items-center gap-2 text-sm text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Génération en cours...
                </div>
              )}
              {exportStatus === 'done' && (
                <div className="flex items-center gap-2 text-sm text-emerald-600">
                  <CheckCircle2 className="w-4 h-4" />
                  Export réussi
                </div>
              )}
              {exportStatus === 'error' && (
                <div className="flex items-center gap-2 text-sm text-red-600">
                  <AlertCircle className="w-4 h-4" />
                  Erreur d&apos;export
                </div>
              )}

              <button
                onClick={() => handleExport('csv')}
                disabled={exportStatus === 'loading' || currentData.length === 0}
                className="flex items-center gap-2 px-4 py-2.5 bg-slate-800 text-white text-sm font-medium rounded-lg hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                <FileSpreadsheet className="w-4 h-4" />
                Exporter CSV
              </button>

              <button
                onClick={() => handleExport('pdf')}
                disabled={exportStatus === 'loading' || currentData.length === 0}
                className="flex items-center gap-2 px-4 py-2.5 bg-white text-slate-700 text-sm font-medium rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                <FileText className="w-4 h-4" />
                Exporter PDF
              </button>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
