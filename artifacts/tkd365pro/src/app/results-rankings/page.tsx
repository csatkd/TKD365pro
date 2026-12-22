'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { COUNTRY_PROFILE, formatDateCI } from '@/lib/countryProfile';
import {
  Trophy, Medal, Search, X, RefreshCw, ChevronDown, Filter,
  Swords, Star, Award, TrendingUp, Users, Zap, Crown,
  Download, FileText, FileSpreadsheet
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Competition {
  id: string;
  name: string;
  type: string;
  status: string;
  dateStart: string;
}

interface CompetitionOutcome {
  id: string;
  competitionId: string;
  competitionName: string;
  eventType: string;
  category: string;
  stage: string;
  matchNumber: number;
  athleteRedName: string;
  athleteBlueName: string;
  athleteRedClub: string;
  athleteBlueClub: string;
  scoreRed: number;
  scoreBlue: number;
  winnerSide: string | null;
  winnerName: string;
  winnerClub: string;
  isFinal: boolean;
  createdAt: string;
}

interface AthleteRanking {
  athleteName: string;
  club: string;
  category: string;
  wins: number;
  losses: number;
  totalMatches: number;
  gold: number;
  silver: number;
  bronze: number;
  points: number;
}

interface MedalStanding {
  club: string;
  gold: number;
  silver: number;
  bronze: number;
  total: number;
}

const stageLabels: Record<string, string> = {
  poules: 'Poules',
  quarts: 'Quarts de finale',
  demis: 'Demi-finales',
  finale: 'Finale',
  petite_finale: 'Petite finale',
};

const stageOrder = ['poules', 'quarts', 'demis', 'petite_finale', 'finale'];

function formatDate(d?: string | null) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

// ─── Export Utilities ─────────────────────────────────────────────────────────

function downloadCSV(filename: string, headers: string[], rows: (string | number)[][]) {
  const escape = (v: string | number) => {
    const s = String(v ?? '');
    return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = '\uFEFF' + [headers, ...rows].map((r) => r.map(escape).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function escapeHtml(value: string | number | null | undefined): string {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] ?? character);
}

function exportResultsCSV(outcomes: CompetitionOutcome[]) {
  const headers = ['Compétition', 'Type', 'Catégorie', 'Phase', 'Athlète Rouge', 'Club Rouge', 'Score Rouge', 'Score Bleu', 'Athlète Bleu', 'Club Bleu', 'Vainqueur', 'Club Vainqueur', 'Finale', 'Date'];
  const rows = outcomes.map((o) => [
    o.competitionName, o.eventType, o.category, stageLabels[o.stage] || o.stage,
    o.athleteRedName, o.athleteRedClub, o.scoreRed, o.scoreBlue,
    o.athleteBlueName, o.athleteBlueClub,
    o.winnerName || '—', o.winnerClub || '—',
    o.isFinal ? 'Oui' : 'Non', formatDate(o.createdAt),
  ]);
  downloadCSV(`resultats_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
}

function exportRankingsCSV(rankings: AthleteRanking[]) {
  const headers = ['Rang', 'Athlète', 'Club', 'Catégorie', 'Victoires', 'Défaites', 'Total Matchs', 'Or', 'Argent', 'Bronze', 'Points'];
  const rows = rankings.map((r, i) => [
    i + 1, r.athleteName, r.club, r.category,
    r.wins, r.losses, r.totalMatches, r.gold, r.silver, r.bronze, r.points,
  ]);
  downloadCSV(`classements_athletes_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
}

function exportMedalsCSV(standings: MedalStanding[]) {
  const headers = ['Rang', 'Club', 'Or', 'Argent', 'Bronze', 'Total'];
  const rows = standings.map((m, i) => [i + 1, m.club, m.gold, m.silver, m.bronze, m.total]);
  downloadCSV(`palmares_clubs_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
}

function exportResultsPDF(outcomes: CompetitionOutcome[]) {
  const rows = outcomes.map((o) => `
    <tr>
      <td>${escapeHtml(o.competitionName)}</td>
      <td>${escapeHtml(o.category)}</td>
      <td>${escapeHtml(stageLabels[o.stage] || o.stage)}</td>
      <td>${escapeHtml(o.athleteRedName)} (${escapeHtml(o.athleteRedClub)})</td>
      <td style="text-align:center">${o.scoreRed} — ${o.scoreBlue}</td>
      <td>${escapeHtml(o.athleteBlueName)} (${escapeHtml(o.athleteBlueClub)})</td>
      <td><strong>${escapeHtml(o.winnerName || '—')}</strong></td>
      <td>${escapeHtml(formatDate(o.createdAt))}</td>
    </tr>`).join('');
  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Résultats TKD</title>
    <style>body{font-family:Arial,sans-serif;font-size:11px;color:#1e3a5f}h1{color:#1e3a5f;font-size:16px}
    table{width:100%;border-collapse:collapse}th{background:#1e3a5f;color:white;padding:6px 8px;text-align:left;font-size:10px}
    td{padding:5px 8px;border-bottom:1px solid #e2e8f0}tr:nth-child(even){background:#f8fafc}
     .header{position:relative;display:flex;align-items:center;justify-content:center;gap:12px;margin-bottom:16px;padding-bottom:12px;border-bottom:2px solid #f97316}
     .header h1{text-align:center;margin:0}.header .badge{position:absolute;right:0}
    .badge{background:#f97316;color:white;padding:2px 8px;border-radius:4px;font-size:10px;font-weight:700}
    </style></head><body>
    <div class="header"><h1>🥋 TKD365 pro — Résultats de Compétitions</h1>
    <span class="badge">${outcomes.length} matchs</span></div>
    <p style="color:#64748b;font-size:10px;margin-bottom:12px">Généré le ${formatDateCI(new Date())} · ${COUNTRY_PROFILE.federation.name}</p>
    <table><thead><tr><th>Compétition</th><th>Catégorie</th><th>Phase</th><th>Athlète Rouge</th><th>Score</th><th>Athlète Bleu</th><th>Vainqueur</th><th>Date</th></tr></thead>
    <tbody>${rows}</tbody></table></body></html>`;
  const w = window.open('', '_blank');
  if (w) { w.document.write(html); w.document.close(); w.print(); }
}

function exportRankingsPDF(rankings: AthleteRanking[]) {
  const medalIcon = (n: number, icon: string) => n > 0 ? `${icon}×${n}` : '';
  const rows = rankings.map((o, index) => `
    <tr>
      <td style="text-align:center;font-weight:700;color:${index === 0 ? '#ca8a04' : index === 1 ? '#6b7280' : index === 2 ? '#ea580c' : '#1e3a5f'}">${index + 1}</td>
      <td><strong>${escapeHtml(o.athleteName)}</strong><br><span style="color:#64748b">${escapeHtml(o.club)}</span></td>
      <td>${escapeHtml(o.category)}</td>
      <td style="text-align:center"><span style="color:#16a34a">${o.wins}V</span> · <span style="color:#dc2626">${o.losses}D</span></td>
      <td style="text-align:center">${[medalIcon(o.gold,'🥇'),medalIcon(o.silver,'🥈'),medalIcon(o.bronze,'🥉')].filter(Boolean).join(' ') || '—'}</td>
      <td style="text-align:center;font-weight:700;color:#f97316">${o.points}</td>
    </tr>`).join('');
  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Classements TKD</title>
    <style>body{font-family:Arial,sans-serif;font-size:11px;color:#1e3a5f}h1{color:#1e3a5f;font-size:16px}
    table{width:100%;border-collapse:collapse}th{background:#1e3a5f;color:white;padding:6px 8px;text-align:left;font-size:10px}
    td{padding:5px 8px;border-bottom:1px solid #e2e8f0}tr:nth-child(even){background:#f8fafc}
     .header{display:flex;align-items:center;justify-content:center;gap:12px;margin-bottom:16px;padding-bottom:12px;border-bottom:2px solid #f97316}
     .header h1{text-align:center;margin:0}
    </style></head><body>
    <div class="header"><h1>🥋 TKD365 pro — Classements Athlètes</h1></div>
    <p style="color:#64748b;font-size:10px;margin-bottom:12px">Généré le ${formatDateCI(new Date())} · ${COUNTRY_PROFILE.federation.name}</p>
    <table><thead><tr><th>Rang</th><th>Athlète</th><th>Catégorie</th><th>V/D</th><th>Médailles</th><th>Points</th></tr></thead>
    <tbody>${rows}</tbody></table></body></html>`;
  const w = window.open('', '_blank');
  if (w) { w.document.write(html); w.document.close(); w.print(); }
}

function exportMedalsPDF(standings: MedalStanding[]) {
  const rows = standings.map((m, index) => `
    <tr>
      <td style="text-align:center;font-weight:700;color:${index === 0 ? '#ca8a04' : index === 1 ? '#6b7280' : index === 2 ? '#ea580c' : '#1e3a5f'}">${index + 1}</td>
      <td><strong>${escapeHtml(m.club)}</strong></td>
      <td style="text-align:center;color:#ca8a04;font-weight:700">${m.gold}</td>
      <td style="text-align:center;color:#6b7280;font-weight:700">${m.silver}</td>
      <td style="text-align:center;color:#ea580c;font-weight:700">${m.bronze}</td>
      <td style="text-align:center;font-weight:700">${m.total}</td>
    </tr>`).join('');
  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Palmarès TKD</title>
    <style>body{font-family:Arial,sans-serif;font-size:11px;color:#1e3a5f}h1{color:#1e3a5f;font-size:16px}
    table{width:100%;border-collapse:collapse}th{background:#1e3a5f;color:white;padding:6px 8px;text-align:left;font-size:10px}
    td{padding:5px 8px;border-bottom:1px solid #e2e8f0}tr:nth-child(even){background:#f8fafc}
     .header{display:flex;align-items:center;justify-content:center;gap:12px;margin-bottom:16px;padding-bottom:12px;border-bottom:2px solid #f97316}
     .header h1{text-align:center;margin:0}
    </style></head><body>
    <div class="header"><h1>🥋 TKD365 pro — Tableau des Médailles par Club</h1></div>
    <p style="color:#64748b;font-size:10px;margin-bottom:12px">Généré le ${formatDateCI(new Date())} · ${COUNTRY_PROFILE.federation.name}</p>
    <table><thead><tr><th>Rang</th><th>Club</th><th>🥇 Or</th><th>🥈 Argent</th><th>🥉 Bronze</th><th>Total</th></tr></thead>
    <tbody>${rows}</tbody></table></body></html>`;
  const w = window.open('', '_blank');
  if (w) { w.document.write(html); w.document.close(); w.print(); }
}

// ─── Export Button Group ──────────────────────────────────────────────────────

function ExportButtons({ onCSV, onPDF, count }: { onCSV: () => void; onPDF: () => void; count: number }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs text-navy-400 hidden sm:inline">{count} ligne(s)</span>
      <button
        onClick={onCSV}
        className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-green-200 bg-green-50 text-green-700 text-xs font-600 hover:bg-green-100 active:scale-95 transition-all touch-manipulation"
        title="Exporter en CSV"
      >
        <FileSpreadsheet size={13} />
        <span className="hidden sm:inline">CSV</span>
      </button>
      <button
        onClick={onPDF}
        className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-red-200 bg-red-50 text-red-700 text-xs font-600 hover:bg-red-100 active:scale-95 transition-all touch-manipulation"
        title="Exporter en PDF"
      >
        <FileText size={13} />
        <span className="hidden sm:inline">PDF</span>
      </button>
    </div>
  );
}

// ─── Medal Badge ──────────────────────────────────────────────────────────────

function MedalBadge({ type, count }: { type: 'gold' | 'silver' | 'bronze'; count: number }) {
  const cfg = {
    gold: { bg: 'bg-yellow-100 border-yellow-300', text: 'text-yellow-700', icon: '🥇' },
    silver: { bg: 'bg-gray-100 border-gray-300', text: 'text-gray-600', icon: '🥈' },
    bronze: { bg: 'bg-orange-100 border-orange-300', text: 'text-orange-700', icon: '🥉' },
  }[type];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-xs font-700 ${cfg.bg} ${cfg.text}`}>
      {cfg.icon} {count}
    </span>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function ResultsRankingsPage() {
  const { toasts, removeToast } = useToast();
  const supabase = createClient();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [outcomes, setOutcomes] = useState<CompetitionOutcome[]>([]);
  const [loading, setLoading] = useState(true);
  const [realtimePulse, setRealtimePulse] = useState(false);
  const [activeTab, setActiveTab] = useState<'results' | 'rankings' | 'medals'>('results');

  // Filters
  const [search, setSearch] = useState('');
  const [competitionFilter, setCompetitionFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [stageFilter, setStageFilter] = useState('');
  const [eventTypeFilter, setEventTypeFilter] = useState('');

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [compRes, outRes] = await Promise.all([
        supabase.from('competitions').select('id, name, type:comp_type, status, date_start').order('date_start', { ascending: false }),
        supabase.from('competition_outcomes')
          .select('id, competition_id, event_type, category, stage, match_number, athlete_red_name, athlete_blue_name, athlete_red_club, athlete_blue_club, score_red, score_blue, winner_side, winner_name, winner_club, is_final, created_at')
          .order('created_at', { ascending: false }),
      ]);

      if (compRes.data) {
        setCompetitions(compRes.data.map((c: any) => ({
          id: c.id, name: c.name, type: c.type, status: c.status, dateStart: c.date_start,
        })));
      }

      if (outRes.data) {
        const compMap: Record<string, string> = {};
        (compRes.data || []).forEach((c: any) => { compMap[c.id] = c.name; });
        setOutcomes(outRes.data.map((o: any) => ({
          id: o.id,
          competitionId: o.competition_id,
          competitionName: compMap[o.competition_id] || '—',
          eventType: o.event_type,
          category: o.category,
          stage: o.stage,
          matchNumber: o.match_number,
          athleteRedName: o.athlete_red_name,
          athleteBlueName: o.athlete_blue_name,
          athleteRedClub: o.athlete_red_club,
          athleteBlueClub: o.athlete_blue_club,
          scoreRed: o.score_red,
          scoreBlue: o.score_blue,
          winnerSide: o.winner_side,
          winnerName: o.winner_name,
          winnerClub: o.winner_club,
          isFinal: o.is_final,
          createdAt: o.created_at,
        })));
      }
    } catch { /* ignore */ } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Real-time subscription
  useEffect(() => {
    const channel = supabase
      .channel('results-rankings-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'competition_outcomes' }, () => {
        setRealtimePulse(true);
        setTimeout(() => setRealtimePulse(false), 3000);
        fetchData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bracket_progressions' }, () => {
        setRealtimePulse(true);
        setTimeout(() => setRealtimePulse(false), 3000);
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [fetchData]);

  // Derived data
  const categories = [...new Set(outcomes.map((o) => o.category).filter(Boolean))].sort();
  const eventTypes = [...new Set(outcomes.map((o) => o.eventType).filter(Boolean))].sort();

  const filteredOutcomes = outcomes.filter((o) => {
    const matchSearch = !search ||
      o.athleteRedName.toLowerCase().includes(search.toLowerCase()) ||
      o.athleteBlueName.toLowerCase().includes(search.toLowerCase()) ||
      o.winnerName.toLowerCase().includes(search.toLowerCase()) ||
      o.category.toLowerCase().includes(search.toLowerCase()) ||
      o.competitionName.toLowerCase().includes(search.toLowerCase());
    const matchComp = !competitionFilter || o.competitionId === competitionFilter;
    const matchCat = !categoryFilter || o.category === categoryFilter;
    const matchStage = !stageFilter || o.stage === stageFilter;
    const matchType = !eventTypeFilter || o.eventType === eventTypeFilter;
    return matchSearch && matchComp && matchCat && matchStage && matchType;
  });

  // Build athlete rankings
  const rankingsMap: Record<string, AthleteRanking> = {};
  outcomes.forEach((o) => {
    const processAthlete = (name: string, club: string, isWinner: boolean, isFinal: boolean, stage: string) => {
      if (!name) return;
      const key = `${name}__${o.category}`;
      if (!rankingsMap[key]) {
        rankingsMap[key] = { athleteName: name, club, category: o.category, wins: 0, losses: 0, totalMatches: 0, gold: 0, silver: 0, bronze: 0, points: 0 };
      }
      rankingsMap[key].totalMatches++;
      if (isWinner) {
        rankingsMap[key].wins++;
        rankingsMap[key].points += stage === 'finale' ? 10 : stage === 'demis' ? 6 : stage === 'quarts' ? 3 : 1;
        if (isFinal && stage === 'finale') rankingsMap[key].gold++;
        else if (stage === 'demis') rankingsMap[key].silver++;
        else if (stage === 'petite_finale') rankingsMap[key].bronze++;
      } else {
        rankingsMap[key].losses++;
      }
    };

    if (o.winnerSide === 'red') {
      processAthlete(o.athleteRedName, o.athleteRedClub, true, o.isFinal, o.stage);
      processAthlete(o.athleteBlueName, o.athleteBlueClub, false, o.isFinal, o.stage);
    } else if (o.winnerSide === 'blue') {
      processAthlete(o.athleteBlueName, o.athleteBlueClub, true, o.isFinal, o.stage);
      processAthlete(o.athleteRedName, o.athleteRedClub, false, o.isFinal, o.stage);
    }
  });

  const rankings = Object.values(rankingsMap)
    .filter((r) => !categoryFilter || r.category === categoryFilter)
    .filter((r) => !search || r.athleteName.toLowerCase().includes(search.toLowerCase()) || r.club.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => b.points - a.points || b.wins - a.wins);

  // Medal standings by club
  const medalMap: Record<string, MedalStanding> = {};
  Object.values(rankingsMap).forEach((r) => {
    if (!medalMap[r.club]) medalMap[r.club] = { club: r.club, gold: 0, silver: 0, bronze: 0, total: 0 };
    medalMap[r.club].gold += r.gold;
    medalMap[r.club].silver += r.silver;
    medalMap[r.club].bronze += r.bronze;
    medalMap[r.club].total += r.gold + r.silver + r.bronze;
  });
  const medalStandings = Object.values(medalMap)
    .filter((m) => m.total > 0)
    .filter((m) => !search || m.club.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => b.gold - a.gold || b.silver - a.silver || b.bronze - a.bronze);

  const hasActiveFilters = search || competitionFilter || categoryFilter || stageFilter || eventTypeFilter;

  const resetFilters = () => {
    setSearch('');
    setCompetitionFilter('');
    setCategoryFilter('');
    setStageFilter('');
    setEventTypeFilter('');
  };

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <div className="max-w-7xl mx-auto px-4 py-6 lg:px-8 lg:py-8">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 lg:mb-8">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl gradient-orange flex items-center justify-center shrink-0">
              <Trophy size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-xl lg:text-2xl font-800 text-navy-900">Résultats & Classements</h1>
              <p className="text-xs lg:text-sm text-navy-500">Palmarès, classements en direct et tableau des médailles</p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {realtimePulse && (
              <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-green-100 text-green-700 text-xs font-600 border border-green-200 animate-pulse">
                <Zap size={12} />
                <span className="hidden sm:inline">Mise à jour en direct</span>
                <span className="sm:hidden">Live</span>
              </span>
            )}
            <button onClick={fetchData} className="flex items-center gap-2 px-3 py-2 lg:px-4 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors touch-manipulation min-h-[40px]">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              <span className="hidden sm:inline">Actualiser</span>
            </button>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
          {[
            { label: 'Matchs publiés', value: outcomes.length, icon: Swords, color: 'text-navy-700', bg: 'bg-navy-100' },
            { label: 'Compétitions', value: competitions.length, icon: Trophy, color: 'text-primary-700', bg: 'bg-primary-100' },
            { label: 'Athlètes classés', value: Object.keys(rankingsMap).length, icon: Users, color: 'text-blue-700', bg: 'bg-blue-100' },
            { label: 'Clubs au palmarès', value: medalStandings.length, icon: Award, color: 'text-secondary-700', bg: 'bg-secondary-100' },
          ].map((s) => (
            <div key={s.label} className="bg-white rounded-xl border border-navy-100 p-3.5 card-shadow-sm">
              <div className="flex items-center gap-2 mb-1">
                <div className={`w-7 h-7 rounded-lg ${s.bg} flex items-center justify-center`}>
                  <s.icon size={14} className={s.color} />
                </div>
              </div>
              <p className={`text-2xl font-800 ${s.color}`}>{s.value}</p>
              <p className="text-xs text-navy-500 mt-0.5">{s.label}</p>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex gap-1 p-1 bg-navy-100 rounded-xl w-fit mb-5">
          {[
            { key: 'results', label: 'Résultats', icon: Swords },
            { key: 'rankings', label: 'Classements', icon: TrendingUp },
            { key: 'medals', label: 'Médailles', icon: Medal },
          ].map((t) => (
            <button key={t.key} onClick={() => setActiveTab(t.key as any)}
              className={`flex items-center gap-1.5 px-3 lg:px-4 py-2 rounded-lg text-xs lg:text-sm font-600 transition-all touch-manipulation min-h-[36px] ${activeTab === t.key ? 'bg-white text-navy-900 shadow-sm' : 'text-navy-500 hover:text-navy-700'}`}>
              <t.icon size={14} />
              {t.label}
            </button>
          ))}
        </div>

        {/* Filter Bar */}
        <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm p-4 mb-5">
          <div className="flex flex-col gap-3">
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-navy-400" />
              <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher athlète, club, catégorie..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all" />
              {search && (
                <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 hover:text-navy-600 touch-manipulation p-1">
                  <X size={14} />
                </button>
              )}
            </div>
            <div className="flex gap-2 flex-wrap">
              {activeTab === 'results' && (
                <>
                  <div className="relative">
                    <select value={competitionFilter} onChange={(e) => setCompetitionFilter(e.target.value)}
                      className="appearance-none pl-3.5 pr-8 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white min-h-[40px]">
                      <option value="">Toutes les compétitions</option>
                      {competitions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                    <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
                  </div>
                  <div className="relative">
                    <select value={stageFilter} onChange={(e) => setStageFilter(e.target.value)}
                      className="appearance-none pl-3.5 pr-8 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white min-h-[40px]">
                      <option value="">Toutes les phases</option>
                      {stageOrder.map((s) => <option key={s} value={s}>{stageLabels[s]}</option>)}
                    </select>
                    <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
                  </div>
                  <div className="relative">
                    <select value={eventTypeFilter} onChange={(e) => setEventTypeFilter(e.target.value)}
                      className="appearance-none pl-3.5 pr-8 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white min-h-[40px]">
                      <option value="">Tous les types</option>
                      {eventTypes.map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                    <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
                  </div>
                </>
              )}
              <div className="relative">
                <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}
                  className="appearance-none pl-3.5 pr-8 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white min-h-[40px]">
                  <option value="">Toutes les catégories</option>
                  {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
              </div>
            </div>
          </div>

          {hasActiveFilters && (
            <div className="flex items-center gap-2 mt-3 pt-3 border-t border-navy-100">
              <Filter size={13} className="text-navy-400" />
              <span className="text-xs text-navy-500">
                {activeTab === 'results' ? filteredOutcomes.length : activeTab === 'rankings' ? rankings.length : medalStandings.length} résultat(s)
              </span>
              <button onClick={resetFilters} className="ml-auto text-xs text-primary-600 hover:underline font-600 touch-manipulation py-1 px-2">Réinitialiser</button>
            </div>
          )}
        </div>

        {/* Content */}
        <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm overflow-hidden">
          {loading ? (
            <div className="flex items-center justify-center py-16">
              <RefreshCw size={24} className="animate-spin text-primary-500" />
            </div>
          ) : activeTab === 'results' ? (
            // ── Results Tab ──
            filteredOutcomes.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <div className="w-14 h-14 rounded-2xl bg-navy-100 flex items-center justify-center mb-3">
                  <Swords size={24} className="text-navy-400" />
                </div>
                <p className="text-sm font-600 text-navy-600">Aucun résultat trouvé</p>
                <p className="text-xs text-navy-400 mt-1">Modifiez vos filtres ou attendez la publication de résultats</p>
              </div>
            ) : (
              <>
                {/* Export bar */}
                <div className="flex items-center justify-between px-4 lg:px-5 py-3 border-b border-navy-100 bg-navy-50/30">
                  <div className="flex items-center gap-2">
                    <Download size={13} className="text-navy-400" />
                    <span className="text-xs font-600 text-navy-600">Exporter les résultats</span>
                  </div>
                  <ExportButtons
                    count={filteredOutcomes.length}
                    onCSV={() => exportResultsCSV(filteredOutcomes)}
                    onPDF={() => exportResultsPDF(filteredOutcomes)}
                  />
                </div>

                <div className="hidden lg:block overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-navy-100 bg-navy-50/50">
                        <th className="text-left px-5 py-3.5 text-xs font-700 uppercase tracking-wider text-navy-500">Compétition</th>
                        <th className="text-left px-4 py-3.5 text-xs font-700 uppercase tracking-wider text-navy-500">Catégorie / Phase</th>
                        <th className="text-left px-4 py-3.5 text-xs font-700 uppercase tracking-wider text-navy-500">Athlètes</th>
                        <th className="text-center px-4 py-3.5 text-xs font-700 uppercase tracking-wider text-navy-500">Score</th>
                        <th className="text-left px-4 py-3.5 text-xs font-700 uppercase tracking-wider text-navy-500">Vainqueur</th>
                        <th className="text-left px-4 py-3.5 text-xs font-700 uppercase tracking-wider text-navy-500">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-50">
                      {filteredOutcomes.map((o) => (
                        <tr key={o.id} className="hover:bg-navy-50/40 transition-colors">
                          <td className="px-5 py-4">
                            <p className="text-sm font-600 text-navy-800 truncate max-w-[160px]">{o.competitionName}</p>
                            <span className={`text-xs font-600 px-2 py-0.5 rounded-md ${o.eventType === 'Kyorugi' ? 'bg-red-100 text-red-700' : 'bg-purple-100 text-purple-700'}`}>
                              {o.eventType}
                            </span>
                          </td>
                          <td className="px-4 py-4">
                            <p className="text-sm text-navy-700">{o.category}</p>
                            <p className="text-xs text-navy-400">{stageLabels[o.stage] || o.stage}</p>
                            {o.isFinal && <span className="text-xs font-700 text-yellow-600 flex items-center gap-0.5"><Crown size={10} /> Finale</span>}
                          </td>
                          <td className="px-4 py-4">
                            <div className="space-y-1">
                              <div className={`flex items-center gap-1.5 text-xs ${o.winnerSide === 'red' ? 'font-700 text-red-700' : 'text-navy-600'}`}>
                                <span className="w-2 h-2 rounded-full bg-red-400 shrink-0" />
                                <span>{o.athleteRedName}</span>
                                {o.athleteRedClub && <span className="text-navy-400">({o.athleteRedClub})</span>}
                              </div>
                              <div className={`flex items-center gap-1.5 text-xs ${o.winnerSide === 'blue' ? 'font-700 text-blue-700' : 'text-navy-600'}`}>
                                <span className="w-2 h-2 rounded-full bg-blue-400 shrink-0" />
                                <span>{o.athleteBlueName}</span>
                                {o.athleteBlueClub && <span className="text-navy-400">({o.athleteBlueClub})</span>}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-4 text-center">
                            <div className="inline-flex items-center gap-2 bg-navy-50 rounded-lg px-3 py-1.5">
                              <span className={`text-base font-800 ${o.winnerSide === 'red' ? 'text-red-600' : 'text-navy-500'}`}>{o.scoreRed}</span>
                              <span className="text-navy-300 text-xs">—</span>
                              <span className={`text-base font-800 ${o.winnerSide === 'blue' ? 'text-blue-600' : 'text-navy-500'}`}>{o.scoreBlue}</span>
                            </div>
                          </td>
                          <td className="px-4 py-4">
                            {o.winnerName ? (
                              <div>
                                <p className="text-sm font-600 text-navy-800 flex items-center gap-1">
                                  <Trophy size={12} className="text-yellow-500" />
                                  {o.winnerName}
                                </p>
                                {o.winnerClub && <p className="text-xs text-navy-400">{o.winnerClub}</p>}
                              </div>
                            ) : <span className="text-xs text-navy-300">—</span>}
                          </td>
                          <td className="px-4 py-4 text-xs text-navy-500">{formatDate(o.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile results */}
                <div className="lg:hidden divide-y divide-navy-100">
                  {filteredOutcomes.map((o) => (
                    <div key={o.id} className="p-4">
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div>
                          <p className="text-sm font-600 text-navy-800">{o.competitionName}</p>
                          <div className="flex items-center gap-2 mt-0.5">
                            <span className={`text-xs font-600 px-1.5 py-0.5 rounded ${o.eventType === 'Kyorugi' ? 'bg-red-100 text-red-700' : 'bg-purple-100 text-purple-700'}`}>{o.eventType}</span>
                            <span className="text-xs text-navy-400">{o.category} · {stageLabels[o.stage] || o.stage}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 bg-navy-50 rounded-lg px-2.5 py-1.5 shrink-0">
                          <span className={`text-sm font-800 ${o.winnerSide === 'red' ? 'text-red-600' : 'text-navy-500'}`}>{o.scoreRed}</span>
                          <span className="text-navy-300 text-xs">—</span>
                          <span className={`text-sm font-800 ${o.winnerSide === 'blue' ? 'text-blue-600' : 'text-navy-500'}`}>{o.scoreBlue}</span>
                        </div>
                      </div>
                      <div className="space-y-1">
                        <div className={`flex items-center gap-1.5 text-xs ${o.winnerSide === 'red' ? 'font-700 text-red-700' : 'text-navy-600'}`}>
                          <span className="w-2 h-2 rounded-full bg-red-400 shrink-0" />
                          {o.athleteRedName} {o.athleteRedClub && `(${o.athleteRedClub})`}
                        </div>
                        <div className={`flex items-center gap-1.5 text-xs ${o.winnerSide === 'blue' ? 'font-700 text-blue-700' : 'text-navy-600'}`}>
                          <span className="w-2 h-2 rounded-full bg-blue-400 shrink-0" />
                          {o.athleteBlueName} {o.athleteBlueClub && `(${o.athleteBlueClub})`}
                        </div>
                      </div>
                      {o.winnerName && (
                        <p className="text-xs text-yellow-700 font-600 mt-1.5 flex items-center gap-1">
                          <Trophy size={11} /> {o.winnerName}
                        </p>
                      )}
                    </div>
                  ))}
                </div>

                <div className="px-5 py-3.5 border-t border-navy-100 bg-navy-50/30">
                  <p className="text-xs text-navy-500">
                    <span className="font-600 text-navy-700">{filteredOutcomes.length}</span> résultats affichés
                  </p>
                </div>
              </>
            )
          ) : activeTab === 'rankings' ? (
            // ── Rankings Tab ──
            rankings.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <div className="w-14 h-14 rounded-2xl bg-navy-100 flex items-center justify-center mb-3">
                  <TrendingUp size={24} className="text-navy-400" />
                </div>
                <p className="text-sm font-600 text-navy-600">Aucun classement disponible</p>
                <p className="text-xs text-navy-400 mt-1">Les classements se calculent automatiquement à partir des résultats publiés</p>
              </div>
            ) : (
              <>
                {/* Export bar */}
                <div className="flex items-center justify-between px-4 lg:px-5 py-3 border-b border-navy-100 bg-navy-50/30">
                  <div className="flex items-center gap-2">
                    <Download size={13} className="text-navy-400" />
                    <span className="text-xs font-600 text-navy-600">Exporter les classements</span>
                  </div>
                  <ExportButtons
                    count={rankings.length}
                    onCSV={() => exportRankingsCSV(rankings)}
                    onPDF={() => exportRankingsPDF(rankings)}
                  />
                </div>

                {/* Desktop table */}
                <div className="hidden lg:block overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-navy-100 bg-navy-50/50">
                        <th className="text-left px-5 py-3.5 text-xs font-700 uppercase tracking-wider text-navy-500">Rang</th>
                        <th className="text-left px-4 py-3.5 text-xs font-700 uppercase tracking-wider text-navy-500">Athlète</th>
                        <th className="text-left px-4 py-3.5 text-xs font-700 uppercase tracking-wider text-navy-500">Catégorie</th>
                        <th className="text-center px-4 py-3.5 text-xs font-700 uppercase tracking-wider text-navy-500">V / D</th>
                        <th className="text-center px-4 py-3.5 text-xs font-700 uppercase tracking-wider text-navy-500">Médailles</th>
                        <th className="text-center px-4 py-3.5 text-xs font-700 uppercase tracking-wider text-navy-500">Points</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-50">
                      {rankings.map((r, idx) => (
                        <tr key={`${r.athleteName}-${r.category}`} className={`hover:bg-navy-50/40 transition-colors ${idx < 3 ? 'bg-yellow-50/30' : ''}`}>
                          <td className="px-5 py-4">
                            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-800 ${idx === 0 ? 'bg-yellow-400 text-white' : idx === 1 ? 'bg-gray-300 text-white' : idx === 2 ? 'bg-orange-400 text-white' : 'bg-navy-100 text-navy-600'}`}>
                              {idx + 1}
                            </div>
                          </td>
                          <td className="px-4 py-4">
                            <p className="text-sm font-600 text-navy-800">{r.athleteName}</p>
                            <p className="text-xs text-navy-400">{r.club}</p>
                          </td>
                          <td className="px-4 py-4">
                            <span className="text-xs font-600 px-2 py-0.5 rounded-lg bg-navy-100 text-navy-600">{r.category}</span>
                          </td>
                          <td className="px-4 py-4 text-center">
                            <div className="flex items-center justify-center gap-2">
                              <span className="text-sm font-700 text-green-600">{r.wins}V</span>
                              <span className="text-navy-300">·</span>
                              <span className="text-sm font-700 text-red-500">{r.losses}D</span>
                            </div>
                          </td>
                          <td className="px-4 py-4">
                            <div className="flex items-center justify-center gap-1.5">
                              {r.gold > 0 && <MedalBadge type="gold" count={r.gold} />}
                              {r.silver > 0 && <MedalBadge type="silver" count={r.silver} />}
                              {r.bronze > 0 && <MedalBadge type="bronze" count={r.bronze} />}
                              {r.gold === 0 && r.silver === 0 && r.bronze === 0 && <span className="text-xs text-navy-300">—</span>}
                            </div>
                          </td>
                          <td className="px-4 py-4 text-center">
                            <span className="text-base font-800 text-primary-600">{r.points}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile rankings cards */}
                <div className="lg:hidden divide-y divide-navy-100">
                  {rankings.map((r, idx) => (
                    <div key={`${r.athleteName}-${r.category}`} className={`p-4 ${idx < 3 ? 'bg-yellow-50/20' : ''}`}>
                      <div className="flex items-center gap-3">
                        <div className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-800 shrink-0 ${idx === 0 ? 'bg-yellow-400 text-white' : idx === 1 ? 'bg-gray-300 text-white' : idx === 2 ? 'bg-orange-400 text-white' : 'bg-navy-100 text-navy-600'}`}>
                          {idx + 1}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-600 text-navy-800 truncate">{r.athleteName}</p>
                          <p className="text-xs text-navy-400">{r.club}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 mt-2.5 pl-12">
                        <span className="text-xs font-600 px-2 py-0.5 rounded-lg bg-navy-100 text-navy-600">{r.category}</span>
                        <span className="text-xs text-green-600 font-700">{r.wins}V</span>
                        <span className="text-xs text-red-500 font-700">{r.losses}D</span>
                        <div className="flex gap-1">
                          {r.gold > 0 && <MedalBadge type="gold" count={r.gold} />}
                          {r.silver > 0 && <MedalBadge type="silver" count={r.silver} />}
                          {r.bronze > 0 && <MedalBadge type="bronze" count={r.bronze} />}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="px-5 py-3.5 border-t border-navy-100 bg-navy-50/30">
                  <p className="text-xs text-navy-500"><span className="font-600 text-navy-700">{rankings.length}</span> athlètes classés</p>
                </div>
              </>
            )
          ) : (
            // ── Medal Standings Tab ──
            medalStandings.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <div className="w-14 h-14 rounded-2xl bg-navy-100 flex items-center justify-center mb-3">
                  <Medal size={24} className="text-navy-400" />
                </div>
                <p className="text-sm font-600 text-navy-600">Aucun palmarès disponible</p>
                <p className="text-xs text-navy-400 mt-1">Le tableau des médailles se construit à partir des résultats finaux</p>
              </div>
            ) : (
              <>
                {/* Export bar */}
                <div className="flex items-center justify-between px-4 lg:px-5 py-3 border-b border-navy-100 bg-navy-50/30">
                  <div className="flex items-center gap-2">
                    <Download size={13} className="text-navy-400" />
                    <span className="text-xs font-600 text-navy-600">Exporter le palmarès</span>
                  </div>
                  <ExportButtons
                    count={medalStandings.length}
                    onCSV={() => exportMedalsCSV(medalStandings)}
                    onPDF={() => exportMedalsPDF(medalStandings)}
                  />
                </div>

                {/* Desktop table */}
                <div className="hidden lg:block overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-navy-100 bg-navy-50/50">
                        <th className="text-left px-5 py-3.5 text-xs font-700 uppercase tracking-wider text-navy-500">Rang</th>
                        <th className="text-left px-4 py-3.5 text-xs font-700 uppercase tracking-wider text-navy-500">Club</th>
                        <th className="text-center px-4 py-3.5 text-xs font-700 uppercase tracking-wider text-yellow-600">🥇 Or</th>
                        <th className="text-center px-4 py-3.5 text-xs font-700 uppercase tracking-wider text-gray-500">🥈 Argent</th>
                        <th className="text-center px-4 py-3.5 text-xs font-700 uppercase tracking-wider text-orange-600">🥉 Bronze</th>
                        <th className="text-center px-4 py-3.5 text-xs font-700 uppercase tracking-wider text-navy-500">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-50">
                      {medalStandings.map((m, idx) => (
                        <tr key={m.club} className={`hover:bg-navy-50/40 transition-colors ${idx < 3 ? 'bg-yellow-50/20' : ''}`}>
                          <td className="px-5 py-4">
                            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-800 ${idx === 0 ? 'bg-yellow-400 text-white' : idx === 1 ? 'bg-gray-300 text-white' : idx === 2 ? 'bg-orange-400 text-white' : 'bg-navy-100 text-navy-600'}`}>
                              {idx + 1}
                            </div>
                          </td>
                          <td className="px-4 py-4">
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 rounded-lg bg-navy-100 flex items-center justify-center">
                                <Star size={14} className="text-navy-500" />
                              </div>
                              <p className="text-sm font-600 text-navy-800">{m.club || '—'}</p>
                            </div>
                          </td>
                          <td className="px-4 py-4 text-center"><span className="text-lg font-800 text-yellow-600">{m.gold}</span></td>
                          <td className="px-4 py-4 text-center"><span className="text-lg font-800 text-gray-500">{m.silver}</span></td>
                          <td className="px-4 py-4 text-center"><span className="text-lg font-800 text-orange-600">{m.bronze}</span></td>
                          <td className="px-4 py-4 text-center"><span className="text-base font-800 text-navy-700">{m.total}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile medal cards */}
                <div className="lg:hidden divide-y divide-navy-100">
                  {medalStandings.map((m, idx) => (
                    <div key={m.club} className={`p-4 ${idx < 3 ? 'bg-yellow-50/20' : ''}`}>
                      <div className="flex items-center gap-3">
                        <div className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-800 shrink-0 ${idx === 0 ? 'bg-yellow-400 text-white' : idx === 1 ? 'bg-gray-300 text-white' : idx === 2 ? 'bg-orange-400 text-white' : 'bg-navy-100 text-navy-600'}`}>
                          {idx + 1}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-600 text-navy-800 truncate">{m.club || '—'}</p>
                          <p className="text-xs text-navy-400">{m.total} médaille(s) au total</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-4 mt-2.5 pl-12">
                        <div className="flex items-center gap-1.5">
                          <span className="text-base">🥇</span>
                          <span className="text-sm font-800 text-yellow-600">{m.gold}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-base">🥈</span>
                          <span className="text-sm font-800 text-gray-500">{m.silver}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-base">🥉</span>
                          <span className="text-sm font-800 text-orange-600">{m.bronze}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="px-5 py-3.5 border-t border-navy-100 bg-navy-50/30">
                  <p className="text-xs text-navy-500"><span className="font-600 text-navy-700">{medalStandings.length}</span> clubs au palmarès</p>
                </div>
              </>
            )
          )}
        </div>
      </div>
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}
