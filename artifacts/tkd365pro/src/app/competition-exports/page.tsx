'use client';
import {resolvePublishedRows} from '../public-competition-results/publishedVersions';
import React, { useState, useCallback, useEffect, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { Download, FileText, Users, Trophy, Medal, Printer, FileSpreadsheet, Loader2, CheckCircle2, AlertCircle, Filter, ChevronDown, Calendar, Shield, LayoutGrid, X, Eye, CreditCard,  } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { getAnnualSeasonLabel, getAnnualSeasonOptions, getCurrentSeasonYear, useCurrentSeasonYear } from '@/lib/annualSeason';
import { openPrintWindow, PRINT_BLOCKED_MESSAGE } from '@/lib/printWindow';

// ─── Types ────────────────────────────────────────────────────────────────────

type ExportFormat = 'pdf' | 'excel' | 'csv' | 'cards';
type ExportStatus = 'idle' | 'loading' | 'done' | 'error';

interface FilterState {
  competition: string;
  discipline: string;
  category: string;
  dateFrom: string;
  dateTo: string;
  season: string;
}

interface RosterEntry {
  num: number;
  athlete: string;
  license: string;
  club: string;
  ligue: string;
  category: string;
  gender: string;
  belt: string;
  status: string;
}

interface ResultEntry {
  rank: string;
  athlete: string;
  club: string;
  category: string;
  score: string;
  discipline: string;
  competition: string;
  date: string;
}

interface StandingEntry {
  rank: number;
  club: string;
  ligue: string;
  gold: number;
  silver: number;
  bronze: number;
  total: number;
  points: number;
}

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

function downloadExcel(filename: string, title: string, headers: string[], rows: Record<string, unknown>[]) {
  // Build a styled HTML table that Excel can open natively
  const headerRow = headers.map((h) => `<th style="background:#1e3a5f;color:#fff;font-weight:bold;padding:6px 10px;border:1px solid #cbd5e1;">${h}</th>`).join('');
  const bodyRows = rows.map((r, i) => {
    const bg = i % 2 === 0 ? '#f8fafc' : '#ffffff';
    const cells = headers.map((h) => `<td style="padding:5px 10px;border:1px solid #e2e8f0;background:${bg};">${r[h] ?? ''}</td>`).join('');
    return `<tr>${cells}</tr>`;
  }).join('');

  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="UTF-8"/>
<!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet>
<x:Name>${title.substring(0, 31)}</x:Name>
&lt;x:WorksheetOptions&gt;&lt;x:DisplayGridlines/&gt;&lt;/x:WorksheetOptions&gt;
</x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->
</head>
<body>
<h2 style="font-family:Arial;color:#1e3a5f;margin-bottom:4px;">${title}</h2>
<p style="font-family:Arial;font-size:11px;color:#64748b;margin-bottom:12px;text-align:center;">Généré le ${new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })} — TKD365 pro</p>
<table style="border-collapse:collapse;font-family:Arial;font-size:11px;width:100%;">
  <thead><tr>${headerRow}</tr></thead>
  <tbody>${bodyRows}</tbody>
</table>
</body></html>`;

  const blob = new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

function downloadPDF(title: string, headers: string[], rows: Record<string, unknown>[], dateRange?: string): boolean {
  const tableRows = rows.map((r) => `<tr>${headers.map((h) => `<td>${r[h] ?? ''}</td>`).join('')}</tr>`).join('');
  const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/><title>${title}</title>
<style>
  body{font-family:Arial,sans-serif;font-size:11px;margin:20px;color:#1e293b;}
  h1{font-size:16px;margin-bottom:4px;color:#1e3a5f;}
  p.meta{font-size:10px;color:#64748b;margin-bottom:16px;text-align:center;}
  table{width:100%;border-collapse:collapse;}
  th{background:#1e3a5f;color:#fff;text-align:left;padding:6px 8px;border:1px solid #1e3a5f;font-size:10px;text-transform:uppercase;letter-spacing:0.05em;}
  td{padding:5px 8px;border:1px solid #e2e8f0;}
  tr:nth-child(even) td{background:#f8fafc;}
  @media print{body{margin:0;}}
</style></head><body>
<h1>${title}</h1>
<p class="meta">Généré le ${new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}${dateRange ? ` — Période : ${dateRange}` : ''} — TKD365 pro</p>
<table><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
<tbody>${tableRows}</tbody></table>
<script>window.onload=()=>{window.print();}<\/script>
</body></html>`;
  return openPrintWindow(html);
}

function printAthleteCards(roster: RosterEntry[], competition: string, includeBelt: boolean): boolean {
  const cards = roster.map((a) => `
    <div class="card">
      <div class="card-header">
        <span class="discipline">TKD365 pro</span>
        <span class="comp">${competition || 'Compétition TKD'}</span>
      </div>
      <div class="card-body">
        <div class="num">#${a.num}</div>
        <div class="name">${a.athlete}</div>
        <div class="club">${a.club}</div>
        <div class="meta-row">
          <span class="badge cat">${a.category}</span>
          ${includeBelt ? `<span class="badge belt">${a.belt}</span>` : ''}
        </div>
        <div class="meta-row">
          <span class="label">Licence</span>
          <span class="value">${a.license}</span>
        </div>
        <div class="meta-row">
          <span class="label">Ligue</span>
          <span class="value">${a.ligue}</span>
        </div>
        <div class="meta-row">
          <span class="label">Statut</span>
          <span class="value status-${a.status === 'Approuvé' ? 'ok' : 'pending'}">${a.status}</span>
        </div>
      </div>
    </div>`).join('');

  const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/><title>Cartes Athlètes — ${competition}</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0;}
  body{font-family:Arial,sans-serif;background:#f1f5f9;padding:16px;}
  h1{font-size:15px;color:#1e3a5f;margin-bottom:12px;text-align:center;}
  .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;}
  .card{background:#fff;border-radius:10px;overflow:hidden;border:1px solid #e2e8f0;page-break-inside:avoid;}
  .card-header{position:relative;background:#1e3a5f;padding:8px 12px;display:flex;justify-content:flex-end;align-items:center;}
  .discipline{position:absolute;left:50%;transform:translateX(-50%);color:#fff;font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;white-space:nowrap;}
  .comp{color:#94a3b8;font-size:8px;max-width:120px;text-align:right;line-height:1.3;}
  .card-body{padding:12px;}
  .num{font-size:11px;font-weight:700;color:#94a3b8;margin-bottom:2px;}
  .name{font-size:14px;font-weight:700;color:#1e293b;margin-bottom:2px;}
  .club{font-size:11px;color:#64748b;margin-bottom:8px;}
  .meta-row{display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;}
  .badge{font-size:9px;font-weight:700;padding:2px 7px;border-radius:20px;}
  .cat{background:#eff6ff;color:#1d4ed8;}
  .belt{background:#faf5ff;color:#7c3aed;}
  .label{font-size:9px;color:#94a3b8;text-transform:uppercase;letter-spacing:0.05em;}
  .value{font-size:10px;font-weight:600;color:#334155;}
  .status-ok{color:#16a34a;}
  .status-pending{color:#d97706;}
  @media print{body{background:#fff;padding:0;} .grid{gap:8px;}}
</style></head><body>
<h1>Cartes Athlètes — ${competition || 'Compétition TKD'} — ${new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}</h1>
<div class="grid">${cards}</div>
<script>window.onload=()=>{window.print();}<\/script>
</body></html>`;

  return openPrintWindow(html);
}

function printPodiumCards(results: ResultEntry[], competition: string): boolean {
  const medalColors: Record<string, string> = {
    '🥇': '#f59e0b',
    '🥈': '#94a3b8',
    '🥉': '#b45309',
  };

  const cards = results.map((r) => {
    const medalKey = r.rank.startsWith('🥇') ? '🥇' : r.rank.startsWith('🥈') ? '🥈' : '🥉';
    const color = medalColors[medalKey] ?? '#64748b';
    return `
    <div class="card" style="border-top:4px solid ${color};">
      <div class="card-top">
        <span class="medal">${r.rank}</span>
        <span class="disc">${r.discipline}</span>
      </div>
      <div class="card-body">
        <div class="name">${r.athlete}</div>
        <div class="club">${r.club}</div>
        <div class="row"><span class="label">Catégorie</span><span class="val">${r.category}</span></div>
        <div class="row"><span class="label">Score</span><span class="val score">${r.score}</span></div>
        <div class="row"><span class="label">Compétition</span><span class="val">${r.competition}</span></div>
        <div class="row"><span class="label">Date</span><span class="val">${r.date}</span></div>
      </div>
    </div>`;
  }).join('');

  const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/><title>Podiums — ${competition}</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0;}
  body{font-family:Arial,sans-serif;background:#f8fafc;padding:16px;}
  h1{font-size:15px;color:#1e3a5f;margin-bottom:12px;text-align:center;}
  .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;}
  .card{background:#fff;border-radius:10px;overflow:hidden;border:1px solid #e2e8f0;page-break-inside:avoid;}
  .card-top{padding:10px 12px 6px;display:flex;justify-content:space-between;align-items:center;}
  .medal{font-size:18px;}
  .disc{font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#64748b;background:#f1f5f9;padding:2px 8px;border-radius:20px;}
  .card-body{padding:0 12px 12px;}
  .name{font-size:14px;font-weight:700;color:#1e293b;margin-bottom:2px;}
  .club{font-size:11px;color:#64748b;margin-bottom:8px;}
  .row{display:flex;justify-content:space-between;margin-bottom:4px;}
  .label{font-size:9px;color:#94a3b8;text-transform:uppercase;letter-spacing:0.05em;}
  .val{font-size:10px;font-weight:600;color:#334155;}
  .score{font-size:12px;font-weight:700;color:#1e3a5f;}
  @media print{body{background:#fff;padding:0;} .grid{gap:8px;}}
</style></head><body>
<h1>Palmarès — ${competition || 'Compétition TKD'} — ${new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}</h1>
<div class="grid">${cards}</div>
<script>window.onload=()=>{window.print();}<\/script>
</body></html>`;

  return openPrintWindow(html);
}

// ─── Format Button ────────────────────────────────────────────────────────────

interface FormatBtnProps {
  format: ExportFormat;
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  disabled: boolean;
  variant?: 'primary' | 'secondary' | 'green' | 'purple';
}

function FormatBtn({ label, icon, onClick, disabled, variant = 'secondary' }: FormatBtnProps) {
  const styles: Record<string, string> = {
    primary: 'bg-primary-600 text-white hover:bg-primary-700 border-primary-600',
    secondary: 'bg-white text-navy-700 border-navy-200 hover:bg-navy-50 hover:border-navy-300',
    green: 'bg-emerald-600 text-white hover:bg-emerald-700 border-emerald-600',
    purple: 'bg-violet-600 text-white hover:bg-violet-700 border-violet-600',
  };
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-600 transition-all duration-150 disabled:opacity-40 disabled:cursor-not-allowed ${styles[variant]}`}
    >
      {icon}
      {label}
    </button>
  );
}

// ─── Export Section Card ──────────────────────────────────────────────────────

interface SectionCardProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  accentClass: string;
  badge: string;
  badgeColor: string;
  stats: { label: string; value: string }[];
  status: ExportStatus;
  children: React.ReactNode;
}

function SectionCard({ icon, title, description, accentClass, badge, badgeColor, stats, status, children }: SectionCardProps) {
  return (
    <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden card-shadow hover:card-shadow-md transition-all duration-200">
      <div className={`h-1 w-full ${accentClass}`} />
      <div className="p-6">
        <div className="flex items-start justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-navy-50 flex items-center justify-center shrink-0">
              {icon}
            </div>
            <div>
              <h3 className="font-700 text-navy-800 text-base leading-tight">{title}</h3>
              <span className={`inline-block mt-1 text-xs font-600 px-2 py-0.5 rounded-full ${badgeColor}`}>{badge}</span>
            </div>
          </div>
          {status === 'done' && (
            <span className="flex items-center gap-1 text-xs text-green-600 font-600 shrink-0">
              <CheckCircle2 size={13} /> Exporté
            </span>
          )}
          {status === 'error' && (
            <span className="flex items-center gap-1 text-xs text-red-500 font-600 shrink-0">
              <AlertCircle size={13} /> Erreur
            </span>
          )}
          {status === 'loading' && (
            <Loader2 size={15} className="animate-spin text-navy-400 shrink-0" />
          )}
        </div>

        <p className="text-sm text-navy-500 mb-5 leading-relaxed">{description}</p>

        <div className="flex gap-3 mb-5">
          {stats.map((s) => (
            <div key={s.label} className="flex-1 bg-navy-50 rounded-xl p-3 text-center">
              <p className="text-lg font-800 text-navy-800">{s.value}</p>
              <p className="text-xs text-navy-400 mt-0.5">{s.label}</p>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2">
          {children}
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function CompetitionExportsPage() {
  const supabase = createClient();
  const { toasts, removeToast, success: toastSuccess, error: toastError, warning: toastWarning } = useToast();
  const currentSeasonYear = useCurrentSeasonYear();
  const seasonOptions = getAnnualSeasonOptions(currentSeasonYear);
  const previousCurrentSeasonYear = useRef(currentSeasonYear);

  const [jobs, setJobs] = useState<Record<string, ExportStatus>>({
    roster: 'idle',
    results: 'idle',
    standings: 'idle',
  });

  const [filters, setFilters] = useState<FilterState>({
    competition: '',
    discipline: '',
    category: '',
    dateFrom: '',
    dateTo: '',
    season: String(getCurrentSeasonYear()),
  });
  useEffect(() => {
    const previousYear = String(previousCurrentSeasonYear.current);
    setFilters((current) => current.season === previousYear
      ? { ...current, season: String(currentSeasonYear) }
      : current);
    previousCurrentSeasonYear.current = currentSeasonYear;
  }, [currentSeasonYear]);

  const [showFilters, setShowFilters] = useState(false);
  const [previewType, setPreviewType] = useState<'roster' | 'results' | 'standings' | null>(null);

  const setJob = (id: string, s: ExportStatus) => setJobs((p) => ({ ...p, [id]: s }));

  // ── Fetch helpers ──────────────────────────────────────────────────────────

  const fetchRoster = useCallback(async (): Promise<RosterEntry[]> => {
    let query = supabase
      .from('event_registrations')
      .select('id, athlete_name:full_name, athlete_license:license_number, club_name, weight_category, gender, belt_grade, registration_status, created_at')
      .order('full_name');

    if (filters.dateFrom) query = query.gte('created_at', filters.dateFrom);
    if (filters.dateTo) query = query.lte('created_at', filters.dateTo + 'T23:59:59');

    const { data, error } = await query;
    if (error) throw error;
    if (!data) return [];

    return data.map((r, i) => ({
      num: i + 1,
      athlete: r.athlete_name ?? '',
      license: r.athlete_license ?? '',
      club: r.club_name ?? '',
      ligue: '',
      category: r.weight_category ?? '',
      gender: r.gender ?? '',
      belt: r.belt_grade ?? '',
      status: r.registration_status ?? '',
    }));
  }, [supabase, filters]);

  const fetchResults = useCallback(async (): Promise<ResultEntry[]> => {
    const { data, error } = await supabase
      .from('competition_final_results')
      .select('id, competition_id, athlete_name, athlete_club, category_name, event_type, final_rank, medal, total_score, created_at, competitions(name, date_start)')
      .order('created_at', { ascending: false })
      .limit(500);

    if (error) throw error;
    if (!data) return [];

    const medalMap: Record<number, string> = { 1: '🥇 1er', 2: '🥈 2e', 3: '🥉 3e' };
    const buckets=new Map<string,typeof data>();
    for(const r of data){if(!r.competition_id)throw Error('Compétition non identifiée');const rows=buckets.get(r.competition_id)??[];rows.push(r);buckets.set(r.competition_id,rows);}
    const projected=await Promise.all([...buckets].map(([id,rows])=>resolvePublishedRows(supabase,id,rows,true)));
    return projected.flat().map((r) => {
      const comp = (Array.isArray(r.competitions) ? r.competitions[0] : r.competitions) as { name?: string; date_start?: string } | null;
      const rank = r.final_rank as number | null;
      return {
        rank: rank == null ? '' : medalMap[rank] ?? `${rank}e`,
        athlete: r.athlete_name ?? '',
        club: r.athlete_club ?? '',
        category: r.category_name ?? '',
        score: r.total_score == null ? '' : String(r.total_score),
        discipline: r.event_type ?? '',
        competition: comp?.name ?? '',
        date: comp?.date_start ?? '',
      };
    });
  }, [supabase]);

  const fetchStandings = useCallback(async (): Promise<StandingEntry[]> => {
    const { data, error } = await supabase
      .from('club_medal_leaderboard')
      .select('rank_position, club_name, gold_count:gold_medals, silver_count:silver_medals, bronze_count:bronze_medals, total_medals, total_points, clubs(ligue:ligue_name)')
      .order('rank_position');

    if (error) throw error;
    if (!data) return [];

    return data.map((s) => ({
      rank: s.rank_position ?? 0,
      club: s.club_name ?? '',
      ligue: (s.clubs as { ligue?: string } | null)?.ligue ?? '',
      gold: s.gold_count ?? 0,
      silver: s.silver_count ?? 0,
      bronze: s.bronze_count ?? 0,
      total: s.total_medals ?? 0,
      points: s.total_points ?? 0,
    }));
  }, [supabase]);

  // ── Export handlers ────────────────────────────────────────────────────────

  const handleRosterExport = useCallback(async (format: ExportFormat) => {
    setJob('roster', 'loading');
    try {
      const data = await fetchRoster();
      if (data.length === 0) {
        setJob('roster', 'idle');
        toastWarning('Aucune donnée à exporter (effectif) — aucun fichier généré.');
        return;
      }
      const compName = filters.competition || 'Compétition TKD';
      const suffix = `_${filters.season.replace('-', '_')}`;

      const hideBelts = filters.discipline.toLowerCase() === 'kyorugi';
      let opened = true;
      if (format === 'cards') {
        opened = printAthleteCards(data, compName, !hideBelts);
      } else {
        const headers = ['#', 'Athlète', 'Licence', 'Club', 'Ligue', 'Catégorie', 'Genre', ...(!hideBelts ? ['Ceinture'] : []), 'Statut'];
        const rows = data.map((r) => ({
          '#': r.num, 'Athlète': r.athlete, 'Licence': r.license, 'Club': r.club,
          'Ligue': r.ligue, 'Catégorie': r.category, 'Genre': r.gender,
          'Ceinture': r.belt, 'Statut': r.status,
        }));
        const title = `Effectif Compétition — ${compName}`;
        if (format === 'csv') downloadCSV(`effectif${suffix}.csv`, rowsToCSV(headers, rows));
        else if (format === 'excel') downloadExcel(`effectif${suffix}.xls`, title, headers, rows);
        else opened = downloadPDF(title, headers, rows);
      }

      if (!opened) {
        setJob('roster', 'idle');
        toastError(PRINT_BLOCKED_MESSAGE);
        return;
      }

      setJob('roster', 'done');
      toastSuccess(`Export ${format.toUpperCase()} effectif lancé — ${data.length} athlètes.`);
      setTimeout(() => setJob('roster', 'idle'), 3000);
    } catch {
      setJob('roster', 'error');
      toastError("Erreur lors de l'export effectif.");
      setTimeout(() => setJob('roster', 'idle'), 3000);
    }
  }, [fetchRoster, filters, toastSuccess, toastError, toastWarning]);

  const handleResultsExport = useCallback(async (format: ExportFormat) => {
    setJob('results', 'loading');
    try {
      const data = await fetchResults();
      if (data.length === 0) {
        setJob('results', 'idle');
        toastWarning('Aucune donnée à exporter (résultat) — aucun fichier généré.');
        return;
      }
      const compName = filters.competition || 'Compétition TKD';
      const suffix = `_${filters.season.replace('-', '_')}`;

      let opened = true;
      if (format === 'cards') {
        opened = printPodiumCards(data, compName);
      } else {
        const headers = ['Classement', 'Athlète', 'Club', 'Catégorie', 'Score', 'Discipline', 'Compétition', 'Date'];
        const rows = data.map((r) => ({
          'Classement': r.rank, 'Athlète': r.athlete, 'Club': r.club,
          'Catégorie': r.category, 'Score': r.score, 'Discipline': r.discipline,
          'Compétition': r.competition, 'Date': r.date,
        }));
        const title = `Résultats Compétitions — ${compName}`;
        if (format === 'csv') downloadCSV(`resultats${suffix}.csv`, rowsToCSV(headers, rows));
        else if (format === 'excel') downloadExcel(`resultats${suffix}.xls`, title, headers, rows);
        else opened = downloadPDF(title, headers, rows);
      }

      if (!opened) {
        setJob('results', 'idle');
        toastError(PRINT_BLOCKED_MESSAGE);
        return;
      }

      setJob('results', 'done');
      toastSuccess(`Export ${format.toUpperCase()} résultats lancé — ${data.length} entrées.`);
      setTimeout(() => setJob('results', 'idle'), 3000);
    } catch {
      setJob('results', 'error');
      toastError("Erreur lors de l'export résultats.");
      setTimeout(() => setJob('results', 'idle'), 3000);
    }
  }, [fetchResults, filters, toastSuccess, toastError, toastWarning]);

  const handleStandingsExport = useCallback(async (format: ExportFormat) => {
    setJob('standings', 'loading');
    try {
      const data = await fetchStandings();
      if (data.length === 0) {
        setJob('standings', 'idle');
        toastWarning('Aucune donnée à exporter (classement) — aucun fichier généré.');
        return;
      }
      const suffix = `_${filters.season.replace('-', '_')}`;
      const headers = ['Rang', 'Club', 'Ligue', '🥇 Or', '🥈 Argent', '🥉 Bronze', 'Total', 'Points'];
      const rows = data.map((s) => ({
        'Rang': s.rank, 'Club': s.club, 'Ligue': s.ligue,
        '🥇 Or': s.gold, '🥈 Argent': s.silver, '🥉 Bronze': s.bronze,
        'Total': s.total, 'Points': s.points,
      }));
      const title = `Classement Général des Clubs — Saison ${filters.season}`;

      let opened = true;
      if (format === 'cards') {
        // Standings as printable ranking sheet
        const cardHtml = `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/><title>${title}</title>
<style>
  body{font-family:Arial,sans-serif;margin:20px;color:#1e293b;}
  h1{font-size:16px;color:#1e3a5f;margin-bottom:4px;}
  p.meta{font-size:10px;color:#64748b;margin-bottom:16px;text-align:center;}
  table{width:100%;border-collapse:collapse;}
  th{background:#1e3a5f;color:#fff;padding:8px 10px;text-align:left;font-size:10px;text-transform:uppercase;letter-spacing:0.05em;}
  td{padding:7px 10px;border-bottom:1px solid #e2e8f0;font-size:11px;}
  tr:nth-child(1) td{background:#fef9c3;font-weight:700;}
  tr:nth-child(2) td{background:#f1f5f9;font-weight:700;}
  tr:nth-child(3) td{background:#fff7ed;font-weight:700;}
  .rank{font-weight:800;font-size:14px;color:#1e3a5f;}
  @media print{body{margin:0;}}
</style></head><body>
<h1>${title}</h1>
<p class="meta">Généré le ${new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })} — TKD365 pro</p>
<table>
  <thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
  <tbody>${data.map((s) => `<tr>
    <td class="rank">${s.rank}</td>
    <td>${s.club}</td><td>${s.ligue}</td>
    <td>🥇 ${s.gold}</td><td>🥈 ${s.silver}</td><td>🥉 ${s.bronze}</td>
    <td>${s.total}</td><td><strong>${s.points}</strong></td>
  </tr>`).join('')}</tbody>
</table>
<script>window.onload=()=>{window.print();}<\/script>
</body></html>`;
        opened = openPrintWindow(cardHtml);
      } else if (format === 'csv') {
        downloadCSV(`classement${suffix}.csv`, rowsToCSV(headers, rows));
      } else if (format === 'excel') {
        downloadExcel(`classement${suffix}.xls`, title, headers, rows);
      } else {
        opened = downloadPDF(title, headers, rows);
      }

      if (!opened) {
        setJob('standings', 'idle');
        toastError(PRINT_BLOCKED_MESSAGE);
        return;
      }

      setJob('standings', 'done');
      toastSuccess(`Export ${format.toUpperCase()} classement lancé — ${data.length} clubs.`);
      setTimeout(() => setJob('standings', 'idle'), 3000);
    } catch {
      setJob('standings', 'error');
      toastError("Erreur lors de l'export classement.");
      setTimeout(() => setJob('standings', 'idle'), 3000);
    }
  }, [fetchStandings, filters, toastSuccess, toastError, toastWarning]);

  const hasFilters = filters.competition || filters.discipline || filters.dateFrom || filters.dateTo;
  const hideRosterBelts = filters.discipline.toLowerCase() === 'kyorugi';

  // ── Preview data ───────────────────────────────────────────────────────────

  const [rosterData, setRosterData] = useState<RosterEntry[] | null>(null);
  const [resultsData, setResultsData] = useState<ResultEntry[] | null>(null);
  const [standingsData, setStandingsData] = useState<StandingEntry[] | null>(null);
  const [competitionCount, setCompetitionCount] = useState<number | null>(null);
  const [loadErrors, setLoadErrors] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const errors: string[] = [];
      const [roster, results, standings, comps] = await Promise.all([
        fetchRoster().catch(() => { errors.push('effectif'); return null; }),
        fetchResults().catch(() => { errors.push('résultats'); return null; }),
        fetchStandings().catch(() => { errors.push('classement'); return null; }),
        supabase.from('competitions').select('id', { count: 'exact', head: true }),
      ]);
      if (comps.error) errors.push('compétitions');
      if (cancelled) return;
      setRosterData(roster);
      setResultsData(results);
      setStandingsData(standings);
      setCompetitionCount(comps.error ? null : comps.count ?? 0);
      setLoadErrors(errors);
    })();
    return () => { cancelled = true; };
  }, [fetchRoster, fetchResults, fetchStandings, supabase]);

  /** Real count, or an em dash when the source could not be loaded. */
  const fmt = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('fr-FR'));
  const rosterCount = rosterData?.length;
  const rosterApproved = rosterData?.filter((r) => ['approved', 'approuvé', 'confirmed', 'validé'].includes(r.status.toLowerCase())).length;
  const rosterClubs = rosterData ? new Set(rosterData.map((r) => r.club).filter(Boolean)).size : undefined;
  const resultsCount = resultsData?.length;
  const resultsMedals = resultsData?.filter((r) => r.rank.startsWith('🥇') || r.rank.startsWith('🥈') || r.rank.startsWith('🥉')).length;
  const resultsDisciplines = resultsData ? new Set(resultsData.map((r) => r.discipline).filter(Boolean)).size : undefined;
  const standingsCount = standingsData?.length;
  const standingsMedals = standingsData?.reduce((s, c) => s + c.total, 0);

  const previewRoster = (rosterData ?? []).slice(0, 5);
  const previewResults = (resultsData ?? []).slice(0, 5);
  const previewStandings = (standingsData ?? []).slice(0, 5);

  return (
    <div className="min-h-screen bg-navy-50/40">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <main className="max-w-screen-xl mx-auto px-4 lg:px-8 py-8">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-2.5 mb-1">
              <div className="w-8 h-8 rounded-lg gradient-orange flex items-center justify-center">
                <Download size={16} className="text-white" />
              </div>
              <h1 className="text-2xl font-800 text-navy-900">Exports Compétitions</h1>
            </div>
            <p className="text-sm text-navy-500 ml-10.5">
              Exportez effectifs, résultats et classements en PDF, Excel, CSV ou cartes imprimables.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setShowFilters(!showFilters)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-600 transition-all duration-150 ${
                showFilters || hasFilters
                  ? 'border-primary-300 bg-primary-50 text-primary-700' :'border-navy-200 bg-white text-navy-700 hover:bg-navy-50'
              }`}
            >
              <Filter size={14} />
              Filtres
              {hasFilters && <span className="w-2 h-2 rounded-full bg-primary-500" />}
              <ChevronDown size={14} className={`transition-transform duration-200 ${showFilters ? 'rotate-180' : ''}`} />
            </button>
          </div>
        </div>

        {/* Filters */}
        {showFilters && (
          <div className="bg-white rounded-2xl border border-navy-100 p-5 mb-6 card-shadow">
            <p className="text-xs font-700 text-navy-500 uppercase tracking-wider mb-4">Filtres d'export</p>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Compétition</label>
                <input
                  type="text"
                  placeholder="Nom compétition..."
                  value={filters.competition}
                  onChange={(e) => setFilters((f) => ({ ...f, competition: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm text-navy-700 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300"
                />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Discipline</label>
                <select
                  value={filters.discipline}
                  onChange={(e) => setFilters((f) => ({ ...f, discipline: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm text-navy-700 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
                >
                  <option value="">Toutes</option>
                  <option value="kyorugi">Kyorugi</option>
                  <option value="poomsae">Poomsae</option>
                  <option value="casse">Casse</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Catégorie</label>
                <input
                  type="text"
                  placeholder="Ex: U18 -58kg..."
                  value={filters.category}
                  onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm text-navy-700 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300"
                />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">
                  <Calendar size={11} className="inline mr-1" />Date début
                </label>
                <input
                  type="date"
                  value={filters.dateFrom}
                  onChange={(e) => setFilters((f) => ({ ...f, dateFrom: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm text-navy-700 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
                />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">
                  <Calendar size={11} className="inline mr-1" />Date fin
                </label>
                <input
                  type="date"
                  value={filters.dateTo}
                  onChange={(e) => setFilters((f) => ({ ...f, dateTo: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm text-navy-700 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
                />
              </div>
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Saison</label>
                <select
                  value={filters.season}
                  onChange={(e) => setFilters((f) => ({ ...f, season: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-navy-200 text-sm text-navy-700 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
                >
                  {seasonOptions.map((year) => <option key={year} value={year}>{getAnnualSeasonLabel(year)}</option>)}
                </select>
              </div>
            </div>
            {hasFilters && (
              <button
                onClick={() => setFilters({ competition: '', discipline: '', category: '', dateFrom: '', dateTo: '', season: String(currentSeasonYear) })}
                className="mt-4 flex items-center gap-1.5 text-xs text-primary-600 font-600 hover:text-primary-800"
              >
                <X size={12} /> Effacer tous les filtres
              </button>
            )}
          </div>
        )}

        {loadErrors.length > 0 && (
          <div className="mb-6 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <AlertCircle size={16} className="mt-0.5 shrink-0" />
            <span>Impossible de charger : {loadErrors.join(', ')}. Les valeurs concernées sont affichées « — ».</span>
          </div>
        )}

        {/* KPI bar */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          {[
            { icon: <Users size={16} className="text-primary-600" />, label: 'Athlètes inscrits', value: fmt(rosterCount), bg: 'bg-primary-50' },
            { icon: <Trophy size={16} className="text-amber-600" />, label: 'Compétitions', value: fmt(competitionCount), bg: 'bg-amber-50' },
            { icon: <Medal size={16} className="text-yellow-600" />, label: 'Médailles décernées', value: fmt(standingsMedals), bg: 'bg-yellow-50' },
            { icon: <LayoutGrid size={16} className="text-violet-600" />, label: 'Clubs classés', value: fmt(standingsCount), bg: 'bg-violet-50' },
          ].map((kpi) => (
            <div key={kpi.label} className="bg-white rounded-xl border border-navy-100 p-4 flex items-center gap-3 card-shadow">
              <div className={`w-9 h-9 rounded-lg ${kpi.bg} flex items-center justify-center shrink-0`}>
                {kpi.icon}
              </div>
              <div>
                <p className="text-xl font-800 text-navy-800">{kpi.value}</p>
                <p className="text-xs text-navy-400 leading-tight">{kpi.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Format legend */}
        <div className="flex flex-wrap items-center gap-3 mb-6 px-1">
          {[
            { icon: <FileText size={13} />, label: 'PDF — Impression directe', color: 'text-primary-700 bg-primary-50 border-primary-200' },
            { icon: <FileSpreadsheet size={13} />, label: 'Excel — Tableur .xls', color: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
            { icon: <Download size={13} />, label: 'CSV — Import universel', color: 'text-navy-700 bg-navy-50 border-navy-200' },
            { icon: <CreditCard size={13} />, label: 'Cartes — Fiches imprimables', color: 'text-violet-700 bg-violet-50 border-violet-200' },
          ].map((f) => (
            <span key={f.label} className={`flex items-center gap-1.5 text-xs font-600 px-3 py-1.5 rounded-full border ${f.color}`}>
              {f.icon}{f.label}
            </span>
          ))}
        </div>

        {/* Section header */}
        <div className="flex items-center gap-2 mb-5">
          <div className="w-1 h-5 rounded-full bg-gradient-to-b from-primary-500 to-amber-500" />
          <h2 className="text-sm font-700 text-navy-700 uppercase tracking-wider">Données à exporter</h2>
        </div>

        {/* Export cards grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">

          {/* Roster / Effectif */}
          <SectionCard
            icon={<Users size={20} className="text-primary-600" />}
            title="Effectif Compétition"
            description={`Liste des athlètes inscrits avec licence, club, ligue, catégorie${hideRosterBelts ? '' : ', ceinture si applicable'} et statut d'approbation.`}
            accentClass="gradient-orange"
            badge="Rosters & Inscriptions"
            badgeColor="bg-primary-50 text-primary-700"
            stats={[
              { label: 'Inscrits', value: fmt(rosterCount) },
              { label: 'Approuvés', value: fmt(rosterApproved) },
              { label: 'Clubs', value: fmt(rosterClubs) },
            ]}
            status={jobs.roster}
          >
            <FormatBtn format="pdf" label="PDF" icon={<FileText size={13} />} onClick={() => handleRosterExport('pdf')} disabled={jobs.roster === 'loading'} variant="primary" />
            <FormatBtn format="excel" label="Excel" icon={<FileSpreadsheet size={13} />} onClick={() => handleRosterExport('excel')} disabled={jobs.roster === 'loading'} variant="green" />
            <FormatBtn format="csv" label="CSV" icon={<Download size={13} />} onClick={() => handleRosterExport('csv')} disabled={jobs.roster === 'loading'} />
            <FormatBtn format="cards" label="Cartes" icon={<CreditCard size={13} />} onClick={() => handleRosterExport('cards')} disabled={jobs.roster === 'loading'} variant="purple" />
          </SectionCard>

          {/* Results */}
          <SectionCard
            icon={<Trophy size={20} className="text-amber-600" />}
            title="Résultats & Palmarès"
            description="Résultats complets Kyorugi et Poomsae : classements, scores, médailles par catégorie et compétition."
            accentClass="bg-gradient-to-r from-amber-400 to-orange-500"
            badge="Résultats Officiels"
            badgeColor="bg-amber-50 text-amber-700"
            stats={[
              { label: 'Résultats', value: fmt(resultsCount) },
              { label: 'Médailles', value: fmt(resultsMedals) },
              { label: 'Disciplines', value: fmt(resultsDisciplines) },
            ]}
            status={jobs.results}
          >
            <FormatBtn format="pdf" label="PDF" icon={<FileText size={13} />} onClick={() => handleResultsExport('pdf')} disabled={jobs.results === 'loading'} variant="primary" />
            <FormatBtn format="excel" label="Excel" icon={<FileSpreadsheet size={13} />} onClick={() => handleResultsExport('excel')} disabled={jobs.results === 'loading'} variant="green" />
            <FormatBtn format="csv" label="CSV" icon={<Download size={13} />} onClick={() => handleResultsExport('csv')} disabled={jobs.results === 'loading'} />
            <FormatBtn format="cards" label="Podiums" icon={<Printer size={13} />} onClick={() => handleResultsExport('cards')} disabled={jobs.results === 'loading'} variant="purple" />
          </SectionCard>

          {/* Standings */}
          <SectionCard
            icon={<Medal size={20} className="text-yellow-600" />}
            title="Classement Général Clubs"
            description="Classement des clubs par médailles (Or, Argent, Bronze) et points cumulés sur la saison, toutes disciplines confondues."
            accentClass="bg-gradient-to-r from-yellow-400 to-amber-500"
            badge="Classement Saison"
            badgeColor="bg-yellow-50 text-yellow-700"
            stats={[
              { label: 'Clubs', value: fmt(standingsCount) },
              { label: 'Médailles', value: fmt(standingsMedals) },
              { label: 'Points', value: fmt(standingsData?.reduce((s, c) => s + c.points, 0)) },
            ]}
            status={jobs.standings}
          >
            <FormatBtn format="pdf" label="PDF" icon={<FileText size={13} />} onClick={() => handleStandingsExport('pdf')} disabled={jobs.standings === 'loading'} variant="primary" />
            <FormatBtn format="excel" label="Excel" icon={<FileSpreadsheet size={13} />} onClick={() => handleStandingsExport('excel')} disabled={jobs.standings === 'loading'} variant="green" />
            <FormatBtn format="csv" label="CSV" icon={<Download size={13} />} onClick={() => handleStandingsExport('csv')} disabled={jobs.standings === 'loading'} />
            <FormatBtn format="cards" label="Tableau" icon={<Printer size={13} />} onClick={() => handleStandingsExport('cards')} disabled={jobs.standings === 'loading'} variant="purple" />
          </SectionCard>
        </div>

        {/* Preview section */}
        <div className="bg-white rounded-2xl border border-navy-100 card-shadow mb-6">
          <div className="flex items-center justify-between p-5 border-b border-navy-100">
            <div className="flex items-center gap-2">
              <Eye size={16} className="text-navy-500" />
              <h3 className="text-sm font-700 text-navy-800">Aperçu des données</h3>
            </div>
            <div className="flex gap-2">
              {(['roster', 'results', 'standings'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setPreviewType(previewType === t ? null : t)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-600 transition-all duration-150 ${
                    previewType === t
                      ? 'bg-primary-600 text-white' :'bg-navy-50 text-navy-600 hover:bg-navy-100'
                  }`}
                >
                  {t === 'roster' ? 'Effectif' : t === 'results' ? 'Résultats' : 'Classement'}
                </button>
              ))}
            </div>
          </div>

          {previewType === null && (
            <div className="p-8 text-center text-navy-400 text-sm">
              Sélectionnez un onglet ci-dessus pour prévisualiser les données avant export.
            </div>
          )}

          {previewType === 'roster' && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-navy-100">
                    {['#', 'Athlète', 'Licence', 'Club', 'Catégorie', ...(!hideRosterBelts ? ['Ceinture'] : []), 'Statut'].map((h) => (
                      <th key={h} className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wider whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {previewRoster.length === 0 && (
                    <tr><td colSpan={hideRosterBelts ? 6 : 7} className="px-4 py-8 text-center text-xs text-navy-400">Aucune donnée disponible</td></tr>
                  )}
                  {previewRoster.map((r) => (
                    <tr key={`${r.num}-${r.license}`} className="border-b border-navy-50 hover:bg-navy-50/50 transition-colors">
                      <td className="px-4 py-3 text-navy-400 font-600">{r.num}</td>
                      <td className="px-4 py-3 font-600 text-navy-800">{r.athlete}</td>
                      <td className="px-4 py-3 text-navy-500 font-mono text-xs">{r.license}</td>
                      <td className="px-4 py-3 text-navy-600">{r.club}</td>
                      <td className="px-4 py-3"><span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-xs font-600">{r.category}</span></td>
                      {!hideRosterBelts && <td className="px-4 py-3 text-navy-600 text-xs">{r.belt}</td>}
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${r.status === 'Approuvé' ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-700'}`}>
                          {r.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="px-4 py-3 text-xs text-navy-400 border-t border-navy-50">Aperçu — {previewRoster.length} premiers enregistrements sur {fmt(rosterCount)} total</p>
            </div>
          )}

          {previewType === 'results' && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-navy-100">
                    {['Classement', 'Athlète', 'Club', 'Catégorie', 'Score', 'Discipline', 'Compétition'].map((h) => (
                      <th key={h} className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wider whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {previewResults.length === 0 && (
                    <tr><td colSpan={7} className="px-4 py-8 text-center text-xs text-navy-400">Aucune donnée disponible</td></tr>
                  )}
                  {previewResults.map((r, i) => (
                    <tr key={i} className="border-b border-navy-50 hover:bg-navy-50/50 transition-colors">
                      <td className="px-4 py-3 text-base">{r.rank}</td>
                      <td className="px-4 py-3 font-600 text-navy-800">{r.athlete}</td>
                      <td className="px-4 py-3 text-navy-600">{r.club}</td>
                      <td className="px-4 py-3"><span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-xs font-600">{r.category}</span></td>
                      <td className="px-4 py-3 font-700 text-navy-800">{r.score}</td>
                      <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-xs font-600 ${r.discipline === 'Kyorugi' ? 'bg-red-50 text-red-700' : 'bg-violet-50 text-violet-700'}`}>{r.discipline}</span></td>
                      <td className="px-4 py-3 text-navy-500 text-xs">{r.competition}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="px-4 py-3 text-xs text-navy-400 border-t border-navy-50">Aperçu — {previewResults.length} premiers enregistrements sur {fmt(resultsCount)} total</p>
            </div>
          )}

          {previewType === 'standings' && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-navy-100">
                    {['Rang', 'Club', 'Ligue', '🥇 Or', '🥈 Argent', '🥉 Bronze', 'Total', 'Points'].map((h) => (
                      <th key={h} className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wider whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {previewStandings.length === 0 && (
                    <tr><td colSpan={8} className="px-4 py-8 text-center text-xs text-navy-400">Aucune donnée disponible</td></tr>
                  )}
                  {previewStandings.map((s) => (
                    <tr key={s.rank} className={`border-b border-navy-50 hover:bg-navy-50/50 transition-colors ${s.rank <= 3 ? 'bg-amber-50/30' : ''}`}>
                      <td className="px-4 py-3 font-800 text-navy-800 text-base">
                        {s.rank === 1 ? '🥇' : s.rank === 2 ? '🥈' : s.rank === 3 ? '🥉' : s.rank}
                      </td>
                      <td className="px-4 py-3 font-600 text-navy-800">{s.club}</td>
                      <td className="px-4 py-3 text-navy-500 text-xs">{s.ligue}</td>
                      <td className="px-4 py-3 font-700 text-amber-600">{s.gold}</td>
                      <td className="px-4 py-3 font-700 text-slate-500">{s.silver}</td>
                      <td className="px-4 py-3 font-700 text-amber-800">{s.bronze}</td>
                      <td className="px-4 py-3 font-700 text-navy-700">{s.total}</td>
                      <td className="px-4 py-3 font-800 text-primary-700">{s.points}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="px-4 py-3 text-xs text-navy-400 border-t border-navy-50">Aperçu — {previewStandings.length} premiers clubs sur {fmt(standingsCount)} total</p>
            </div>
          )}
        </div>

        {/* Usage note */}
        <div className="bg-white rounded-2xl border border-navy-100 p-5 card-shadow">
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-lg bg-navy-50 flex items-center justify-center shrink-0 mt-0.5">
              <Shield size={15} className="text-navy-500" />
            </div>
            <div>
              <p className="text-sm font-700 text-navy-800 mb-2">Guide des formats d'export</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-1.5">
                {[
                  { fmt: 'PDF', desc: 'Ouvre une fenêtre d\'impression. Utilisez Ctrl+P / ⌘+P pour enregistrer en PDF.' },
                  { fmt: 'Excel', desc: 'Télécharge un fichier .xls compatible Microsoft Excel et Google Sheets.' },
                  { fmt: 'CSV', desc: 'Format universel importable dans tout logiciel de gestion ou base de données.' },
                  { fmt: 'Cartes / Tableau', desc: 'Fiches athlètes ou podiums imprimables, optimisées pour l\'archivage et la distribution.' },
                ].map((item) => (
                  <div key={item.fmt} className="flex gap-2 text-sm">
                    <span className="font-700 text-navy-700 shrink-0">{item.fmt} —</span>
                    <span className="text-navy-500">{item.desc}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
