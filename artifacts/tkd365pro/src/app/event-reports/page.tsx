'use client';
import { withStandardFooterText } from '@/lib/footerBranding';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { FileText, Download, RefreshCw, Trophy, Users, Scale, AlertTriangle, BarChart2, Calendar } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import Icon from '@/components/ui/AppIcon';


export const dynamic = 'force-dynamic';

interface Competition {
  id: string;
  name: string;
  date_start: string;
  date_end: string | null;
  location: string | null;
  competition_type: string | null;
}

interface RankingRow {
  rank: number;
  athlete_name: string;
  club_name: string;
  category_name: string;
  score: number;
  medal: string | null;
}

interface WeighInRow {
  athlete_name: string;
  club_name: string;
  category_name: string;
  declared_weight: number | null;
  actual_weight: number | null;
  status: string;
  weigh_in_time: string | null;
}

interface ProtestRow {
  match_reference: string;
  protesting_club: string;
  protest_reason: string;
  protest_status: string;
  category_name: string;
  tatami_number: number | null;
  submitted_at: string;
}

interface BracketRow {
  bracket_type: string;
  category_name: string;
  round_name: string;
  red_athlete: string;
  blue_athlete: string;
  winner_side: string | null;
  red_score: number | null;
  blue_score: number | null;
}

type ReportType = 'rankings' | 'brackets' | 'weighin' | 'protests' | 'statistics';

const reportTypes: { key: ReportType; label: string; icon: React.ElementType; color: string; bg: string }[] = [
  { key: 'rankings',   label: 'Classements Finaux',    icon: Trophy,        color: 'text-yellow-700', bg: 'bg-yellow-50 border-yellow-200' },
  { key: 'brackets',   label: 'Résultats Brackets',    icon: BarChart2,     color: 'text-blue-700',   bg: 'bg-blue-50 border-blue-200' },
  { key: 'weighin',    label: 'Données de Pesée',      icon: Scale,         color: 'text-green-700',  bg: 'bg-green-50 border-green-200' },
  { key: 'protests',   label: 'Réclamations',          icon: AlertTriangle, color: 'text-red-700',    bg: 'bg-red-50 border-red-200' },
  { key: 'statistics', label: 'Statistiques Officielles', icon: Users,      color: 'text-purple-700', bg: 'bg-purple-50 border-purple-200' },
];

function escapeCsv(val: string | number | null | undefined): string {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadCsv(filename: string, headers: string[], rows: (string | number | null | undefined)[][]) {
  const csvContent = [
    headers.map(escapeCsv).join(','),
    ...rows.map(row => row.map(escapeCsv).join(',')),
  ].join('\n');
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function buildPdfHtml(title: string, subtitle: string, headers: string[], rows: (string | number | null | undefined)[][]): string {
  const tableRows = rows.map(row =>
    `<tr>${row.map(cell => `<td>${cell ?? ''}</td>`).join('')}</tr>`
  ).join('');
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${title}</title>
<style>
  body { font-family: Arial, sans-serif; font-size: 12px; color: #1a2744; margin: 20px; }
  h1 { font-size: 20px; color: #1a2744; margin-bottom: 4px; }
  p.sub { color: #6b7280; font-size: 11px; margin-bottom: 16px; }
  table { width: 100%; border-collapse: collapse; }
  th { background: #1a2744; color: white; padding: 8px 10px; text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; }
  td { padding: 7px 10px; border-bottom: 1px solid #e5e7eb; }
  tr:nth-child(even) td { background: #f8fafc; }
  .footer { margin-top: 20px; font-size: 10px; color: #9ca3af; text-align: center; }
</style></head><body>
<h1>${title}</h1><p class="sub">${subtitle}</p>
<table><thead><tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr></thead>
<tbody>${tableRows}</tbody></table>
<div class="footer">${withStandardFooterText(`Généré le ${new Date().toLocaleString('fr-FR')}`)}</div>
</body></html>`;
}

function downloadPdf(filename: string, title: string, subtitle: string, headers: string[], rows: (string | number | null | undefined)[][]) {
  const html = buildPdfHtml(title, subtitle, headers, rows);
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

export default function EventReportsPage() {
  const supabase = createClient();
  const { toasts, addToast, removeToast } = useToast();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [selectedCompName, setSelectedCompName] = useState<string>('');
  const [activeReport, setActiveReport] = useState<ReportType>('rankings');
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);

  const [rankings, setRankings] = useState<RankingRow[]>([]);
  const [brackets, setBrackets] = useState<BracketRow[]>([]);
  const [weighIns, setWeighIns] = useState<WeighInRow[]>([]);
  const [protests, setProtests] = useState<ProtestRow[]>([]);
  const [stats, setStats] = useState<{ label: string; value: number | string }[]>([]);

  useEffect(() => {
    const fetchComps = async () => {
      const { data } = await supabase.from('competitions').select('id, name, date_start, date_end, location, competition_type:comp_type').order('date_start', { ascending: false });
      if (data) setCompetitions(data as Competition[]);
    };
    fetchComps();
  }, []);

  const loadReportData = useCallback(async () => {
    if (!selectedComp) return;
    setLoading(true);
    const comp = competitions.find(c => c.id === selectedComp);
    if (comp) setSelectedCompName(comp.name);

    // Load all data in parallel
    const [leaderboardRes, bracketsRes, weighInRes, protestsRes, tatamiRes, athleteRegRes] = await Promise.all([
      supabase.from('event_leaderboards').select('*').eq('competition_id', selectedComp).order('rank_position'),
      supabase.from('competition_brackets').select('*').eq('competition_id', selectedComp).order('category_name'),
      supabase.from('athlete_weigh_ins').select('*').eq('competition_id', selectedComp).order('category_name'),
      supabase.from('match_protests').select('*').eq('competition_id', selectedComp).order('submitted_at', { ascending: false }),
      supabase.from('tatami_sessions').select('*').eq('competition_id', selectedComp),
      supabase.from('event_registrations').select('*').eq('event_id', selectedComp),
    ]);

    // Rankings
    if (leaderboardRes.data) {
      setRankings((leaderboardRes.data as Record<string, unknown>[]).map((r, i) => ({
        rank: (r.rank_position as number) || i + 1,
        athlete_name: (r.athlete_name as string) || '',
        club_name: (r.club_name as string) || '',
        category_name: (r.category_name as string) || '',
        score: (r.total_score as number) || 0,
        medal: (r.medal_type as string) || null,
      })));
    }

    // Brackets
    if (bracketsRes.data) {
      setBrackets((bracketsRes.data as Record<string, unknown>[]).map(b => ({
        bracket_type: (b.bracket_type as string) || '',
        category_name: (b.category_name as string) || '',
        round_name: (b.round_name as string) || '',
        red_athlete: (b.red_athlete_name as string) || '',
        blue_athlete: (b.blue_athlete_name as string) || '',
        winner_side: (b.winner_side as string) || null,
        red_score: (b.red_score as number) ?? null,
        blue_score: (b.blue_score as number) ?? null,
      })));
    }

    // Weigh-ins
    if (weighInRes.data) {
      setWeighIns((weighInRes.data as Record<string, unknown>[]).map(w => ({
        athlete_name: (w.athlete_name as string) || '',
        club_name: (w.club_name as string) || '',
        category_name: (w.category_name as string) || '',
        declared_weight: (w.declared_weight as number) ?? null,
        actual_weight: (w.actual_weight as number) ?? null,
        status: (w.weigh_in_status as string) || '',
        weigh_in_time: (w.weigh_in_time as string) || null,
      })));
    }

    // Protests
    if (protestsRes.data) {
      setProtests((protestsRes.data as Record<string, unknown>[]).map(p => ({
        match_reference: (p.match_reference as string) || '',
        protesting_club: (p.protesting_club as string) || '',
        protest_reason: (p.protest_reason as string) || '',
        protest_status: (p.protest_status as string) || '',
        category_name: (p.category_name as string) || '',
        tatami_number: (p.tatami_number as number) ?? null,
        submitted_at: (p.submitted_at as string) || (p.created_at as string) || '',
      })));
    }

    // Statistics
    const totalAthletes = (athleteRegRes.data?.length) || 0;
    const totalMatches = (tatamiRes.data?.length) || 0;
    const totalProtests = (protestsRes.data?.length) || 0;
    const protestsData = (protestsRes.data ?? []) as Record<string, unknown>[];
    const weighInData = (weighInRes.data ?? []) as Record<string, unknown>[];
    const acceptedProtests = protestsData.filter(p => p.protest_status === 'accepted').length;
    const passedWeighIns = weighInData.filter(w => w.weigh_in_status === 'passed').length;
    const totalWeighIns = (weighInRes.data?.length) || 0;

    setStats([
      { label: 'Total Inscrits', value: totalAthletes },
      { label: 'Tatamis / Matchs', value: totalMatches },
      { label: 'Réclamations totales', value: totalProtests },
      { label: 'Réclamations acceptées', value: acceptedProtests },
      { label: 'Pesées réussies', value: `${passedWeighIns} / ${totalWeighIns}` },
      { label: 'Classements générés', value: leaderboardRes.data?.length || 0 },
      { label: 'Brackets créés', value: bracketsRes.data?.length || 0 },
      { label: 'Taux de réclamation', value: totalMatches > 0 ? `${((totalProtests / Math.max(totalMatches, 1)) * 100).toFixed(1)}%` : '—' },
    ]);

    setLoading(false);
  }, [selectedComp, competitions]);

  useEffect(() => { loadReportData(); }, [loadReportData]);

  const handleDownloadCsv = () => {
    setGenerating(true);
    try {
      const compLabel = selectedCompName || 'evenement';
      const date = new Date().toISOString().split('T')[0];
      switch (activeReport) {
        case 'rankings':
          downloadCsv(`classements_${compLabel}_${date}.csv`,
            ['Rang', 'Athlète', 'Club', 'Catégorie', 'Score', 'Médaille'],
            rankings.map(r => [r.rank, r.athlete_name, r.club_name, r.category_name, r.score, r.medal || '']));
          break;
        case 'brackets':
          downloadCsv(`brackets_${compLabel}_${date}.csv`,
            ['Type', 'Catégorie', 'Tour', 'Rouge', 'Bleu', 'Gagnant', 'Score Rouge', 'Score Bleu'],
            brackets.map(b => [b.bracket_type, b.category_name, b.round_name, b.red_athlete, b.blue_athlete, b.winner_side || '', b.red_score ?? '', b.blue_score ?? '']));
          break;
        case 'weighin':
          downloadCsv(`pesees_${compLabel}_${date}.csv`,
            ['Athlète', 'Club', 'Catégorie', 'Poids déclaré (kg)', 'Poids réel (kg)', 'Statut', 'Heure'],
            weighIns.map(w => [w.athlete_name, w.club_name, w.category_name, w.declared_weight ?? '', w.actual_weight ?? '', w.status, w.weigh_in_time ? new Date(w.weigh_in_time).toLocaleString('fr-FR') : '']));
          break;
        case 'protests':
          downloadCsv(`reclamations_${compLabel}_${date}.csv`,
            ['Réf. Match', 'Club', 'Raison', 'Statut', 'Catégorie', 'Tatami', 'Soumis le'],
            protests.map(p => [p.match_reference, p.protesting_club, p.protest_reason, p.protest_status, p.category_name, p.tatami_number ?? '', p.submitted_at ? new Date(p.submitted_at).toLocaleString('fr-FR') : '']));
          break;
        case 'statistics':
          downloadCsv(`statistiques_${compLabel}_${date}.csv`,
            ['Indicateur', 'Valeur'],
            stats.map(s => [s.label, s.value]));
          break;
      }
      addToast({ type: 'success', message: 'Fichier CSV téléchargé' });
    } catch {
      addToast({ type: 'error', message: 'Erreur lors de la génération CSV' });
    }
    setGenerating(false);
  };

  const handleDownloadPdf = () => {
    setGenerating(true);
    try {
      const compLabel = selectedCompName || 'Événement';
      const date = new Date().toLocaleDateString('fr-FR');
      const subtitle = `${compLabel} — Généré le ${date}`;
      switch (activeReport) {
        case 'rankings':
          downloadPdf('classements.html', 'Classements Finaux', subtitle,
            ['Rang', 'Athlète', 'Club', 'Catégorie', 'Score', 'Médaille'],
            rankings.map(r => [r.rank, r.athlete_name, r.club_name, r.category_name, r.score, r.medal || '']));
          break;
        case 'brackets':
          downloadPdf('brackets.html', 'Résultats Brackets', subtitle,
            ['Type', 'Catégorie', 'Tour', 'Rouge', 'Bleu', 'Gagnant', 'Score R', 'Score B'],
            brackets.map(b => [b.bracket_type, b.category_name, b.round_name, b.red_athlete, b.blue_athlete, b.winner_side || '—', b.red_score ?? '—', b.blue_score ?? '—']));
          break;
        case 'weighin':
          downloadPdf('pesees.html', 'Données de Pesée', subtitle,
            ['Athlète', 'Club', 'Catégorie', 'Déclaré (kg)', 'Réel (kg)', 'Statut'],
            weighIns.map(w => [w.athlete_name, w.club_name, w.category_name, w.declared_weight ?? '—', w.actual_weight ?? '—', w.status]));
          break;
        case 'protests':
          downloadPdf('reclamations.html', 'Réclamations', subtitle,
            ['Réf. Match', 'Club', 'Raison', 'Statut', 'Catégorie', 'Tatami'],
            protests.map(p => [p.match_reference, p.protesting_club, p.protest_reason, p.protest_status, p.category_name, p.tatami_number ?? '—']));
          break;
        case 'statistics':
          downloadPdf('statistiques.html', 'Statistiques Officielles', subtitle,
            ['Indicateur', 'Valeur'],
            stats.map(s => [s.label, s.value]));
          break;
      }
      addToast({ type: 'success', message: 'PDF ouvert pour impression' });
    } catch {
      addToast({ type: 'error', message: 'Erreur lors de la génération PDF' });
    }
    setGenerating(false);
  };

  const currentReport = reportTypes.find(r => r.key === activeReport) ?? reportTypes[0];

  const renderTable = () => {
    if (loading) return <div className="py-16 text-center text-navy-400">Chargement des données...</div>;

    switch (activeReport) {
      case 'rankings':
        return rankings.length === 0 ? <EmptyState label="Aucun classement disponible" /> : (
          <table className="w-full text-sm">
            <thead className="bg-navy-50 border-b border-navy-100">
              <tr>{['Rang', 'Athlète', 'Club', 'Catégorie', 'Score', 'Médaille'].map(h => <th key={h} className="px-4 py-3 text-left text-xs font-700 text-navy-600 uppercase tracking-wide">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-navy-50">
              {rankings.map((r, i) => (
                <tr key={i} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-800 text-navy-800">{r.rank === 1 ? '🥇' : r.rank === 2 ? '🥈' : r.rank === 3 ? '🥉' : r.rank}</td>
                  <td className="px-4 py-3 font-600 text-navy-800">{r.athlete_name}</td>
                  <td className="px-4 py-3 text-navy-600">{r.club_name}</td>
                  <td className="px-4 py-3"><span className="px-2 py-0.5 rounded-lg bg-primary-50 text-primary-700 text-xs font-600">{r.category_name}</span></td>
                  <td className="px-4 py-3 font-700 text-navy-800">{r.score}</td>
                  <td className="px-4 py-3 text-navy-600">{r.medal || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        );

      case 'brackets':
        return brackets.length === 0 ? <EmptyState label="Aucun bracket disponible" /> : (
          <table className="w-full text-sm">
            <thead className="bg-navy-50 border-b border-navy-100">
              <tr>{['Type', 'Catégorie', 'Tour', 'Rouge', 'Bleu', 'Gagnant', 'Score R', 'Score B'].map(h => <th key={h} className="px-4 py-3 text-left text-xs font-700 text-navy-600 uppercase tracking-wide">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-navy-50">
              {brackets.map((b, i) => (
                <tr key={i} className="hover:bg-slate-50">
                  <td className="px-4 py-3"><span className="px-2 py-0.5 rounded-lg bg-blue-50 text-blue-700 text-xs font-600">{b.bracket_type}</span></td>
                  <td className="px-4 py-3 text-navy-600">{b.category_name}</td>
                  <td className="px-4 py-3 text-navy-600">{b.round_name}</td>
                  <td className="px-4 py-3 text-red-600 font-600">{b.red_athlete}</td>
                  <td className="px-4 py-3 text-blue-600 font-600">{b.blue_athlete}</td>
                  <td className="px-4 py-3 font-700 text-green-700">{b.winner_side || '—'}</td>
                  <td className="px-4 py-3 text-red-600">{b.red_score ?? '—'}</td>
                  <td className="px-4 py-3 text-blue-600">{b.blue_score ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        );

      case 'weighin':
        return weighIns.length === 0 ? <EmptyState label="Aucune donnée de pesée disponible" /> : (
          <table className="w-full text-sm">
            <thead className="bg-navy-50 border-b border-navy-100">
              <tr>{['Athlète', 'Club', 'Catégorie', 'Déclaré (kg)', 'Réel (kg)', 'Statut', 'Heure'].map(h => <th key={h} className="px-4 py-3 text-left text-xs font-700 text-navy-600 uppercase tracking-wide">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-navy-50">
              {weighIns.map((w, i) => (
                <tr key={i} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-600 text-navy-800">{w.athlete_name}</td>
                  <td className="px-4 py-3 text-navy-600">{w.club_name}</td>
                  <td className="px-4 py-3"><span className="px-2 py-0.5 rounded-lg bg-primary-50 text-primary-700 text-xs font-600">{w.category_name}</span></td>
                  <td className="px-4 py-3 text-navy-700">{w.declared_weight ?? '—'}</td>
                  <td className="px-4 py-3 font-700 text-navy-800">{w.actual_weight ?? '—'}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-lg text-xs font-600 ${w.status === 'passed' ? 'bg-green-50 text-green-700' : w.status === 'failed' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700'}`}>
                      {w.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-navy-400 text-xs">{w.weigh_in_time ? new Date(w.weigh_in_time).toLocaleTimeString('fr-FR') : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        );

      case 'protests':
        return protests.length === 0 ? <EmptyState label="Aucune réclamation enregistrée" /> : (
          <table className="w-full text-sm">
            <thead className="bg-navy-50 border-b border-navy-100">
              <tr>{['Réf. Match', 'Club', 'Raison', 'Statut', 'Catégorie', 'Tatami', 'Soumis le'].map(h => <th key={h} className="px-4 py-3 text-left text-xs font-700 text-navy-600 uppercase tracking-wide">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-navy-50">
              {protests.map((p, i) => (
                <tr key={i} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-600 text-navy-800">{p.match_reference || '—'}</td>
                  <td className="px-4 py-3 text-navy-700">{p.protesting_club}</td>
                  <td className="px-4 py-3 text-navy-600 text-xs max-w-[180px] truncate">{p.protest_reason}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-lg text-xs font-600 ${p.protest_status === 'accepted' ? 'bg-green-50 text-green-700' : p.protest_status === 'rejected' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700'}`}>
                      {p.protest_status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-navy-600">{p.category_name || '—'}</td>
                  <td className="px-4 py-3 text-navy-600">{p.tatami_number ? `T${p.tatami_number}` : '—'}</td>
                  <td className="px-4 py-3 text-navy-400 text-xs">{p.submitted_at ? new Date(p.submitted_at).toLocaleDateString('fr-FR') : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        );

      case 'statistics':
        return stats.length === 0 ? <EmptyState label="Sélectionnez une compétition pour voir les statistiques" /> : (
          <div className="p-6 grid grid-cols-2 sm:grid-cols-4 gap-4">
            {stats.map((s, i) => (
              <div key={i} className="bg-navy-50 rounded-2xl p-5 text-center border border-navy-100">
                <div className="text-2xl font-900 text-navy-800">{s.value}</div>
                <div className="text-xs text-navy-500 mt-1 font-600">{s.label}</div>
              </div>
            ))}
          </div>
        );
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 left-1/3 w-96 h-96 bg-yellow-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-yellow-500/20 border border-yellow-500/30">
                  <FileText size={20} className="text-yellow-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Rapports & Exports</h1>
              </div>
              <p className="text-navy-300 text-sm">Classements, brackets, pesées, réclamations et statistiques officielles par événement</p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <select value={selectedComp} onChange={e => setSelectedComp(e.target.value)}
                className="px-3 py-2 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none min-w-[220px]">
                <option value="">Sélectionner une compétition...</option>
                {competitions.map(c => <option key={c.id} value={c.id} className="text-navy-800 bg-white">{c.name}</option>)}
              </select>
              <button onClick={loadReportData} disabled={!selectedComp} className="p-2 rounded-xl border border-white/20 bg-white/10 text-white hover:bg-white/20 disabled:opacity-40">
                <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6 space-y-6">
        {/* Report type selector */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {reportTypes.map(rt => {
            const Icon = rt.icon;
            const isActive = activeReport === rt.key;
            return (
              <button key={rt.key} onClick={() => setActiveReport(rt.key)}
                className={`flex flex-col items-center gap-2 p-4 rounded-2xl border-2 transition-all ${isActive ? `${rt.bg} border-current ${rt.color}` : 'bg-white border-navy-100 text-navy-500 hover:border-navy-200'}`}>
                <Icon size={20} />
                <span className="text-xs font-700 text-center leading-tight">{rt.label}</span>
              </button>
            );
          })}
        </div>

        {/* Report panel */}
        <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
          <div className="px-5 py-4 border-b border-navy-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <currentReport.icon size={16} className={currentReport.color} />
              <h3 className="font-700 text-navy-800">{currentReport.label}</h3>
              {selectedCompName && <span className="text-navy-400 text-sm">— {selectedCompName}</span>}
            </div>
            {selectedComp && (
              <div className="flex items-center gap-2">
                <button onClick={handleDownloadCsv} disabled={generating || loading}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-green-50 text-green-700 text-sm font-600 hover:bg-green-100 disabled:opacity-50 border border-green-200 transition-all">
                  <Download size={14} />CSV
                </button>
                <button onClick={handleDownloadPdf} disabled={generating || loading}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-50 text-primary-700 text-sm font-600 hover:bg-primary-100 disabled:opacity-50 border border-primary-200 transition-all">
                  <FileText size={14} />PDF / Imprimer
                </button>
              </div>
            )}
          </div>

          {!selectedComp ? (
            <div className="py-16 text-center">
              <Calendar size={40} className="text-navy-200 mx-auto mb-3" />
              <p className="text-navy-500 font-600">Sélectionnez une compétition</p>
              <p className="text-navy-400 text-sm mt-1">Choisissez un événement pour générer les rapports</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              {renderTable()}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function EmptyState({ label }: { label: string }) {
  return (
    <div className="py-16 text-center">
      <FileText size={36} className="text-navy-200 mx-auto mb-3" />
      <p className="text-navy-400 text-sm">{label}</p>
    </div>
  );
}
