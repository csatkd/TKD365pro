'use client';
import { withStandardFooterText } from '@/lib/footerBranding';
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import TopBar from '@/components/TopBar';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import { useActiveCompetition } from '@/contexts/ActiveCompetitionContext';
import { useCompetitionResultsRealtime, type CompetitionResultsEvent } from '@/hooks/useCompetitionResultsRealtime';
import { Trophy, RefreshCw, Wifi, WifiOff, Crown, Award, Users, Layers, Radio, ChevronDown, ChevronUp, Filter, Clock, BarChart2, Target, FileText, Download  } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────
interface Competition { id: string; name: string; comp_type: string; date_start: string; city: string | null; status: string; }

interface FinalResult {
  id: string;
  competition_id: string;
  category_name: string;
  event_type: string;
  athlete_id: string | null;
  athlete_name: string;
  athlete_club: string | null;
  final_rank: number;
  medal: 'gold' | 'silver' | 'bronze' | null;
  total_score: number | null;
  ranking_points_awarded: number;
  notes: string | null;
  created_at: string;
}

interface LiveRingSync {
  id: string;
  competition_id: string;
  ring_number: number;
  red_athlete: string | null;
  blue_athlete: string | null;
  red_score: number;
  blue_score: number;
  red_warnings: number;
  blue_warnings: number;
  match_status: string;
  synced_at: string;
}

interface CategoryGroup {
  category_name: string;
  event_type: string;
  results: FinalResult[];
  gold: FinalResult | null;
  silver: FinalResult | null;
  bronze: FinalResult[];
}

interface ClubTally {
  club: string;
  gold: number;
  silver: number;
  bronze: number;
  total: number;
  points: number;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
const MEDAL_CONFIG = {
  gold:   { bg: 'bg-amber-50',  border: 'border-amber-300', text: 'text-amber-700',  ring: 'ring-amber-400',  icon: '🥇', label: 'Or',     rank: 1 },
  silver: { bg: 'bg-slate-50',  border: 'border-slate-300', text: 'text-slate-600',  ring: 'ring-slate-400',  icon: '🥈', label: 'Argent', rank: 2 },
  bronze: { bg: 'bg-orange-50', border: 'border-orange-200',text: 'text-orange-700', ring: 'ring-orange-300', icon: '🥉', label: 'Bronze', rank: 3 },
};

const EVENT_TYPE_COLORS: Record<string, string> = {
  'Kyorugi': 'bg-red-100 text-red-700 border-red-200',
  'Poomsae': 'bg-blue-100 text-blue-700 border-blue-200',
  'Cassé':   'bg-purple-100 text-purple-700 border-purple-200',
};

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) return <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-amber-400 text-white text-xs font-bold shadow">1</span>;
  if (rank === 2) return <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-slate-400 text-white text-xs font-bold shadow">2</span>;
  if (rank === 3) return <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-orange-400 text-white text-xs font-bold shadow">3</span>;
  return <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold">{rank}</span>;
}

function PodiumCard({ result, position }: { result: FinalResult; position: 'gold' | 'silver' | 'bronze' }) {
  const cfg = MEDAL_CONFIG[position];
  const heights = { gold: 'h-28', silver: 'h-20', bronze: 'h-14' };
  return (
    <div className="flex flex-col items-center gap-2">
      <div className={`w-full rounded-xl border-2 ${cfg.border} ${cfg.bg} p-3 text-center shadow-sm`}>
        <div className="text-2xl mb-1">{cfg.icon}</div>
        <p className={`font-bold text-sm ${cfg.text} leading-tight`}>{result.athlete_name}</p>
        {result.athlete_club && <p className="text-xs text-slate-500 mt-0.5 truncate">{result.athlete_club}</p>}
        {result.total_score != null && (
          <p className={`text-xs font-semibold mt-1 ${cfg.text}`}>{result.total_score} pts</p>
        )}
      </div>
      <div className={`w-full ${heights[position]} rounded-b-lg ${position === 'gold' ? 'bg-amber-400' : position === 'silver' ? 'bg-slate-400' : 'bg-orange-400'} flex items-center justify-center`}>
        <span className="text-white font-black text-xl">{cfg.rank}</span>
      </div>
    </div>
  );
}

// ─── Export Helpers ────────────────────────────────────────────────────────────

function exportCSV(
  finalResults: FinalResult[],
  clubTally: ClubTally[],
  categoryGroups: CategoryGroup[],
  comp: Competition
) {
  const rows: string[][] = [];
  const exportDate = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
  const compDate = comp.date_start
    ? new Date(comp.date_start).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })
    : '—';
  const categories = [...new Set(categoryGroups.map(g => g.category_name))].join(', ');
  const disciplines = [...new Set(categoryGroups.map(g => g.event_type))].join(', ');

  // ── Section 0: Event Metadata ──────────────────────────────────────────────
  rows.push(['=== MÉTADONNÉES DE LA COMPÉTITION ===']);
  rows.push(['Champ', 'Valeur']);
  rows.push(['Compétition', comp.name]);
  rows.push(['Date', compDate]);
  rows.push(['Lieu / Ville', comp.city ?? '—']);
  rows.push(['Type de compétition', comp.comp_type ?? '—']);
  rows.push(['Disciplines', disciplines || '—']);
  rows.push(['Catégories', categories || '—']);
  rows.push(['Version des règles', 'WT Rules 2024 — Fédération Nationale de Taekwondo']);
  rows.push(['Date d\'export', exportDate]);
  rows.push(['Généré par', 'TKD365 pro — Archivage Fédéral']);
  rows.push([]);

  // ── Section 1: Rankings ────────────────────────────────────────────────────
  rows.push(['=== CLASSEMENTS PAR CATÉGORIE ===']);
  rows.push(['Discipline', 'Catégorie', 'Rang', 'Athlète', 'Club', 'Score', 'Points', 'Médaille']);
  for (const group of categoryGroups) {
    for (const r of group.results) {
      rows.push([
        r.event_type,
        r.category_name,
        String(r.final_rank),
        r.athlete_name,
        r.athlete_club ?? '',
        r.total_score != null ? String(r.total_score) : '',
        String(r.ranking_points_awarded ?? 0),
        r.medal === 'gold' ? 'Or' : r.medal === 'silver' ? 'Argent' : r.medal === 'bronze' ? 'Bronze' : '',
      ]);
    }
  }

  rows.push([]);

  // ── Section 2: Club medal tally ────────────────────────────────────────────
  rows.push(['=== PALMARÈS PAR CLUB ===']);
  rows.push(['Rang', 'Club', 'Or', 'Argent', 'Bronze', 'Total Médailles', 'Points']);
  clubTally.forEach((c, i) => {
    rows.push([String(i + 1), c.club, String(c.gold), String(c.silver), String(c.bronze), String(c.total), String(c.points)]);
  });

  rows.push([]);

  // ── Section 3: Referee Signatures ─────────────────────────────────────────
  rows.push(['=== SIGNATURES DES ARBITRES ===']);
  rows.push(['Rôle', 'Nom et Prénom', 'Signature', 'Date']);
  rows.push(['Arbitre Central (Kyorugi)', '', '___________________________', exportDate]);
  rows.push(['Arbitre de Coin 1', '', '___________________________', exportDate]);
  rows.push(['Arbitre de Coin 2', '', '___________________________', exportDate]);
  rows.push(['Arbitre de Coin 3', '', '___________________________', exportDate]);
  rows.push(['Juge Principal (Poomsae)', '', '___________________________', exportDate]);
  rows.push(['Juge Technique (Casse)', '', '___________________________', exportDate]);
  rows.push(['Directeur de Compétition', '', '___________________________', exportDate]);
  rows.push(['Délégué Technique Fédéral', '', '___________________________', exportDate]);

  const csvContent = rows
    .map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    .join('\n');

  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `resultats_${comp.name.replace(/\s+/g, '_')}_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function exportPDF(
  finalResults: FinalResult[],
  clubTally: ClubTally[],
  categoryGroups: CategoryGroup[],
  comp: Competition
) {
  const exportDate = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
  const compDate = comp.date_start
    ? new Date(comp.date_start).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })
    : '—';
  const disciplines = [...new Set(categoryGroups.map(g => g.event_type))].join(' · ');
  const categoriesCount = categoryGroups.length;

  const podiumRows = categoryGroups.map(group => {
    const gold = group.gold;
    const silver = group.silver;
    const bronzes = group.bronze;
    return `
      <tr>
        <td><span class="badge">${group.event_type}</span></td>
        <td><strong>${group.category_name}</strong></td>
        <td>${gold ? `🥇 ${gold.athlete_name}${gold.athlete_club ? ` <em>(${gold.athlete_club})</em>` : ''}` : '—'}</td>
        <td>${silver ? `🥈 ${silver.athlete_name}${silver.athlete_club ? ` <em>(${silver.athlete_club})</em>` : ''}` : '—'}</td>
        <td>${bronzes.length > 0 ? bronzes.map(b => `🥉 ${b.athlete_name}${b.athlete_club ? ` <em>(${b.athlete_club})</em>` : ''}`).join('<br/>') : '—'}</td>
      </tr>`;
  }).join('');

  const rankingRows = categoryGroups.map(group =>
    group.results.map(r => `
      <tr>
        <td>${group.event_type}</td>
        <td>${group.category_name}</td>
        <td><strong>${r.final_rank}</strong></td>
        <td>${r.athlete_name}</td>
        <td>${r.athlete_club ?? '—'}</td>
        <td>${r.total_score ?? '—'}</td>
        <td>${r.ranking_points_awarded ?? 0}</td>
        <td>${r.medal === 'gold' ? '🥇 Or' : r.medal === 'silver' ? '🥈 Argent' : r.medal === 'bronze' ? '🥉 Bronze' : '—'}</td>
      </tr>`).join('')
  ).join('');

  const clubRows = clubTally.map((c, i) => `
    <tr class="${i < 3 ? 'top-row' : ''}">
      <td><strong>${i + 1}</strong></td>
      <td>${c.club}</td>
      <td>${c.gold}</td>
      <td>${c.silver}</td>
      <td>${c.bronze}</td>
      <td><strong>${c.total}</strong></td>
      <td>${c.points}</td>
    </tr>`).join('');

  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8"/>
<title>Résultats — ${comp.name}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Segoe UI', Arial, sans-serif; font-size: 11px; color: #1a1a2e; background: #fff; }
  .cover { text-align: center; padding: 40px 20px 30px; border-bottom: 3px solid #f59e0b; margin-bottom: 24px; }
  .cover h1 { font-size: 22px; font-weight: 800; color: #1a1a2e; margin-bottom: 6px; }
  .cover p { color: #64748b; font-size: 12px; }
  .cover .badge-comp { display: inline-block; background: #fef3c7; color: #92400e; border: 1px solid #fcd34d; border-radius: 20px; padding: 4px 14px; font-size: 11px; font-weight: 600; margin-top: 8px; }
  .metadata-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden; margin-bottom: 24px; }
  .metadata-row { display: contents; }
  .metadata-label { background: #f8fafc; padding: 7px 12px; font-weight: 600; color: #475569; font-size: 10px; text-transform: uppercase; letter-spacing: 0.04em; border-bottom: 1px solid #e2e8f0; }
  .metadata-value { background: #fff; padding: 7px 12px; color: #1e293b; font-size: 11px; border-bottom: 1px solid #e2e8f0; }
  h2 { font-size: 14px; font-weight: 700; color: #1e293b; margin: 24px 0 10px; padding-bottom: 6px; border-bottom: 2px solid #f59e0b; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
  th { background: #1e293b; color: #fff; font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; padding: 7px 8px; text-align: left; }
  td { padding: 6px 8px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
  tr:nth-child(even) td { background: #f8fafc; }
  .top-row td { background: #fffbeb !important; }
  .badge { display: inline-block; background: #e0f2fe; color: #0369a1; border-radius: 4px; padding: 1px 6px; font-size: 9px; font-weight: 600; }
  .sig-section { margin-top: 32px; page-break-inside: avoid; }
  .sig-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-top: 12px; }
  .sig-box { border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px 16px; }
  .sig-role { font-size: 10px; font-weight: 700; color: #475569; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 4px; }
  .sig-name { font-size: 11px; color: #1e293b; margin-bottom: 20px; min-height: 16px; }
  .sig-line { border-top: 1px solid #94a3b8; padding-top: 4px; font-size: 9px; color: #94a3b8; display: flex; justify-content: space-between; }
  .footer { margin-top: 32px; padding-top: 12px; border-top: 1px solid #e2e8f0; text-align: center; color: #94a3b8; font-size: 10px; }
  @media print {
    body { font-size: 10px; }
    h2 { page-break-before: auto; }
    table { page-break-inside: auto; }
    tr { page-break-inside: avoid; }
    .sig-section { page-break-before: always; }
  }
</style>
</head>
<body>
<div class="cover">
  <h1>📋 Résultats Officiels</h1>
  <p>${comp.name}${comp.city ? ` — ${comp.city}` : ''}</p>
  <span class="badge-comp">Archivage Fédéral · ${exportDate}</span>
</div>

<h2>📌 Métadonnées de la Compétition</h2>
<div class="metadata-grid">
  <div class="metadata-label">Compétition</div><div class="metadata-value">${comp.name}</div>
  <div class="metadata-label">Date</div><div class="metadata-value">${compDate}</div>
  <div class="metadata-label">Lieu / Ville</div><div class="metadata-value">${comp.city ?? '—'}</div>
  <div class="metadata-label">Type</div><div class="metadata-value">${comp.comp_type ?? '—'}</div>
  <div class="metadata-label">Disciplines</div><div class="metadata-value">${disciplines || '—'}</div>
  <div class="metadata-label">Nombre de catégories</div><div class="metadata-value">${categoriesCount}</div>
  <div class="metadata-label">Version des règles</div><div class="metadata-value">WT Rules 2024 — Fédération Nationale de Taekwondo</div>
  <div class="metadata-label">Date d'export</div><div class="metadata-value">${exportDate}</div>
</div>

<h2>🏆 Podiums par Catégorie</h2>
<table>
  <thead><tr><th>Discipline</th><th>Catégorie</th><th>🥇 Or</th><th>🥈 Argent</th><th>🥉 Bronze</th></tr></thead>
  <tbody>${podiumRows || '<tr><td colspan="5" style="text-align:center;color:#94a3b8">Aucun résultat</td></tr>'}</tbody>
</table>

<h2>📊 Classements Détaillés</h2>
<table>
  <thead><tr><th>Discipline</th><th>Catégorie</th><th>Rang</th><th>Athlète</th><th>Club</th><th>Score</th><th>Points</th><th>Médaille</th></tr></thead>
  <tbody>${rankingRows || '<tr><td colspan="8" style="text-align:center;color:#94a3b8">Aucun résultat</td></tr>'}</tbody>
</table>

<h2>🏅 Palmarès par Club</h2>
<table>
  <thead><tr><th>#</th><th>Club</th><th>🥇 Or</th><th>🥈 Argent</th><th>🥉 Bronze</th><th>Total</th><th>Points</th></tr></thead>
  <tbody>${clubRows || '<tr><td colspan="7" style="text-align:center;color:#94a3b8">Aucun palmarès</td></tr>'}</tbody>
</table>

<div class="sig-section">
  <h2>✍️ Signatures des Arbitres et Officiels</h2>
  <div class="sig-grid">
    <div class="sig-box">
      <div class="sig-role">Arbitre Central (Kyorugi)</div>
      <div class="sig-name">&nbsp;</div>
      <div class="sig-line"><span>Signature</span><span>${exportDate}</span></div>
    </div>
    <div class="sig-box">
      <div class="sig-role">Arbitre de Coin 1</div>
      <div class="sig-name">&nbsp;</div>
      <div class="sig-line"><span>Signature</span><span>${exportDate}</span></div>
    </div>
    <div class="sig-box">
      <div class="sig-role">Arbitre de Coin 2</div>
      <div class="sig-name">&nbsp;</div>
      <div class="sig-line"><span>Signature</span><span>${exportDate}</span></div>
    </div>
    <div class="sig-box">
      <div class="sig-role">Arbitre de Coin 3</div>
      <div class="sig-name">&nbsp;</div>
      <div class="sig-line"><span>Signature</span><span>${exportDate}</span></div>
    </div>
    <div class="sig-box">
      <div class="sig-role">Juge Principal (Poomsae / Casse)</div>
      <div class="sig-name">&nbsp;</div>
      <div class="sig-line"><span>Signature</span><span>${exportDate}</span></div>
    </div>
    <div class="sig-box">
      <div class="sig-role">Directeur de Compétition</div>
      <div class="sig-name">&nbsp;</div>
      <div class="sig-line"><span>Signature</span><span>${exportDate}</span></div>
    </div>
    <div class="sig-box">
      <div class="sig-role">Délégué Technique Fédéral</div>
      <div class="sig-name">&nbsp;</div>
      <div class="sig-line"><span>Signature</span><span>${exportDate}</span></div>
    </div>
    <div class="sig-box">
      <div class="sig-role">Médecin / Officiel Médical</div>
      <div class="sig-name">&nbsp;</div>
      <div class="sig-line"><span>Signature</span><span>${exportDate}</span></div>
    </div>
  </div>
</div>

<div class="footer">${withStandardFooterText(`Document généré le ${exportDate} · Archivage fédéral`)}</div>
</body>
</html>`;

  const printWin = window.open('', '_blank', 'width=900,height=700');
  if (!printWin) return;
  printWin.document.write(html);
  printWin.document.close();
  printWin.focus();
  setTimeout(() => {
    printWin.print();
  }, 500);
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function LiveCompetitionResultsPage() {
  const { addToast, toasts, removeToast } = useToast();
  const { activeCompetition } = useActiveCompetition();
  const supabase = createClient();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const [finalResults, setFinalResults] = useState<FinalResult[]>([]);
  const [liveRings, setLiveRings] = useState<LiveRingSync[]>([]);
  const [loading, setLoading] = useState(false);
  const [connected, setConnected] = useState(false);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [activeTab, setActiveTab] = useState<'podium' | 'rankings' | 'clubs' | 'live'>('podium');
  const [filterType, setFilterType] = useState<string>('all');
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set());
  const [lastUpdateEvent, setLastUpdateEvent] = useState<CompetitionResultsEvent | null>(null);
  const updateFlashRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Load competitions ──────────────────────────────────────────────────────
  const loadCompetitions = useCallback(async () => {
    const { data } = await supabase
      .from('competitions')
      .select('id, name, comp_type, date_start, city, status')
      .in('status', ['en cours', 'terminée'])
      .order('date_start', { ascending: false })
      .limit(20);
    if (data) {
      setCompetitions(data);
      const preferred = activeCompetition?.id ?? data[0]?.id ?? '';
      setSelectedCompId(preferred);
    }
  }, [activeCompetition]);

  // ── Load final results ─────────────────────────────────────────────────────
  const loadResults = useCallback(async (compId: string) => {
    if (!compId) return;
    setLoading(true);
    try {
      const [resultsRes, ringsRes] = await Promise.all([
        supabase
          .from('competition_final_results')
          .select('*')
          .eq('competition_id', compId)
          .order('category_name')
          .order('final_rank'),
        supabase
          .from('referee_ring_sync')
          .select('*')
          .eq('competition_id', compId)
          .order('ring_number'),
      ]);
      if (resultsRes.data) setFinalResults(resultsRes.data);
      if (ringsRes.data) setLiveRings(ringsRes.data);
      setLastSync(new Date());
    } catch {
      addToast({ type: 'error', message: 'Erreur lors du chargement des résultats' });
    } finally {
      setLoading(false);
    }
  }, []);

  // ── Flash indicator helper ─────────────────────────────────────────────────
  const flashEvent = useCallback((event: CompetitionResultsEvent) => {
    setLastUpdateEvent(event);
    setLastSync(new Date());
    if (updateFlashRef.current) clearTimeout(updateFlashRef.current);
    updateFlashRef.current = setTimeout(() => setLastUpdateEvent(null), 3000);
  }, []);

  // ── Realtime subscription via dedicated hook ───────────────────────────────
  useCompetitionResultsRealtime(selectedCompId || null, {
    onConnectionChange: setConnected,

    onFinalResultsChange: () => {
      loadResults(selectedCompId);
      flashEvent('final_results');
    },

    onKyorugiResultsChange: () => {
      loadResults(selectedCompId);
      flashEvent('kyorugi_results');
    },

    onPoomsaeResultsChange: () => {
      loadResults(selectedCompId);
      flashEvent('poomsae_results');
    },

    onCasseResultsChange: () => {
      loadResults(selectedCompId);
      flashEvent('casse_results');
    },

    onMedalLeaderboardChange: () => {
      loadResults(selectedCompId);
      flashEvent('medal_leaderboard');
    },

    onRingSyncChange: (payload) => {
      const updated = payload?.new as LiveRingSync | undefined;
      if (updated) {
        setLiveRings(prev => {
          const idx = prev.findIndex(r => r.ring_number === updated.ring_number);
          if (idx >= 0) { const next = [...prev]; next[idx] = updated; return next; }
          return [...prev, updated];
        });
      }
      flashEvent('ring_sync');
    },

    onWorkflowChange: () => {
      loadResults(selectedCompId);
      flashEvent('workflow');
    },
  });

  useEffect(() => {
    loadCompetitions();
    return () => {
      if (updateFlashRef.current) clearTimeout(updateFlashRef.current);
    };
  }, [loadCompetitions]);

  useEffect(() => {
    if (selectedCompId) {
      loadResults(selectedCompId);
    }
  }, [selectedCompId]);

  // ── Derived data ───────────────────────────────────────────────────────────
  const categoryGroups: CategoryGroup[] = React.useMemo(() => {
    const filtered = filterType === 'all' ? finalResults : finalResults.filter(r => r.event_type === filterType);
    const map = new Map<string, FinalResult[]>();
    for (const r of filtered) {
      const key = `${r.event_type}||${r.category_name}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(r);
    }
    return Array.from(map.entries()).map(([key, results]) => {
      const [event_type, category_name] = key.split('||');
      const sorted = [...results].sort((a, b) => a.final_rank - b.final_rank);
      return {
        category_name,
        event_type,
        results: sorted,
        gold: sorted.find(r => r.medal === 'gold') ?? null,
        silver: sorted.find(r => r.medal === 'silver') ?? null,
        bronze: sorted.filter(r => r.medal === 'bronze'),
      };
    });
  }, [finalResults, filterType]);

  const clubTally: ClubTally[] = React.useMemo(() => {
    const map = new Map<string, ClubTally>();
    for (const r of finalResults) {
      const club = r.athlete_club ?? 'Club Inconnu';
      if (!map.has(club)) map.set(club, { club, gold: 0, silver: 0, bronze: 0, total: 0, points: 0 });
      const t = map.get(club)!;
      if (r.medal === 'gold') { t.gold++; t.total++; }
      else if (r.medal === 'silver') { t.silver++; t.total++; }
      else if (r.medal === 'bronze') { t.bronze++; t.total++; }
      t.points += r.ranking_points_awarded ?? 0;
    }
    return Array.from(map.values()).sort((a, b) => b.gold - a.gold || b.silver - a.silver || b.bronze - a.bronze);
  }, [finalResults]);

  const eventTypes = React.useMemo(() => {
    const types = new Set(finalResults.map(r => r.event_type));
    return Array.from(types);
  }, [finalResults]);

  const totalMedals = React.useMemo(() => ({
    gold: finalResults.filter(r => r.medal === 'gold').length,
    silver: finalResults.filter(r => r.medal === 'silver').length,
    bronze: finalResults.filter(r => r.medal === 'bronze').length,
  }), [finalResults]);

  const toggleCategory = (key: string) => {
    setExpandedCategories(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  const selectedComp = competitions.find(c => c.id === selectedCompId);

  const handleExportCSV = () => {
    if (!selectedComp) return;
    exportCSV(finalResults, clubTally, categoryGroups, selectedComp);
  };

  const handleExportPDF = () => {
    if (!selectedComp) return;
    exportPDF(finalResults, clubTally, categoryGroups, selectedComp);
  };

  // ── Live event label helper ────────────────────────────────────────────────
  const eventLabel: Record<CompetitionResultsEvent, string> = {
    final_results:     '📋 Résultats mis à jour',
    kyorugi_results:   '🥊 Podium Kyorugi mis à jour',
    poomsae_results:   '🎽 Podium Poomsae mis à jour',
    casse_results:     '🪵 Podium Casse mis à jour',
    medal_leaderboard: '🏅 Palmarès clubs mis à jour',
    ring_sync:         '🔴 Score ring mis à jour',
    workflow:          '⚙️ Statut compétition mis à jour',
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100" style={{ fontFamily: "'DM Sans', sans-serif" }}>
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* ── Header ── */}
      <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 border-b border-slate-700/60">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="flex items-center gap-3 flex-1">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center">
                <Trophy className="w-5 h-5 text-amber-400" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-white tracking-tight">Résultats en Direct</h1>
                <p className="text-xs text-slate-400 mt-0.5">Classements, podiums & médailles — synchronisés depuis les arbitres</p>
              </div>
            </div>

            <div className="flex items-center gap-3 flex-wrap">
              {/* Connection badge */}
              <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border ${connected ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400' : 'bg-slate-700/50 border-slate-600 text-slate-400'}`}>
                {connected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
                {connected ? 'Temps réel' : 'Déconnecté'}
              </div>

              {/* Live update flash indicator */}
              {lastUpdateEvent && (
                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-amber-500/10 border border-amber-500/30 text-amber-400 animate-pulse">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                  {eventLabel[lastUpdateEvent]}
                </div>
              )}

              {lastSync && !lastUpdateEvent && (
                <span className="text-xs text-slate-500">
                  Sync {lastSync.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                </span>
              )}

              {/* Export buttons */}
              {finalResults.length > 0 && selectedCompId && (
                <>
                  <button
                    onClick={handleExportCSV}
                    title="Exporter en CSV pour archivage fédéral"
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-400 hover:text-emerald-300 text-xs font-semibold transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    CSV
                  </button>
                  <button
                    onClick={handleExportPDF}
                    title="Générer un PDF imprimable pour archivage fédéral"
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/40 text-blue-400 hover:text-blue-300 text-xs font-semibold transition-colors"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    PDF
                  </button>
                </>
              )}

              <button
                onClick={() => loadResults(selectedCompId)}
                disabled={loading}
                className="p-2 rounded-lg bg-slate-700/50 hover:bg-slate-700 border border-slate-600 text-slate-300 hover:text-white transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Competition selector */}
          <div className="mt-4 flex flex-col sm:flex-row gap-3">
            <select
              value={selectedCompId}
              onChange={e => setSelectedCompId(e.target.value)}
              className="flex-1 bg-slate-800 border border-slate-600 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500/30"
            >
              <option value="">— Sélectionner une compétition —</option>
              {competitions.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.city ? `— ${c.city}` : ''} ({c.comp_type})
                </option>
              ))}
            </select>

            {/* Event type filter */}
            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-slate-400 shrink-0" />
              <select
                value={filterType}
                onChange={e => setFilterType(e.target.value)}
                className="bg-slate-800 border border-slate-600 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
              >
                <option value="all">Toutes disciplines</option>
                {eventTypes.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
          </div>

          {/* Stats row */}
          {finalResults.length > 0 && (
            <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: 'Catégories', value: categoryGroups.length, icon: <Layers className="w-4 h-4 text-blue-400" />, color: 'text-blue-400' },
                { label: 'Médailles Or', value: totalMedals.gold, icon: <span className="text-base">🥇</span>, color: 'text-amber-400' },
                { label: 'Médailles Argent', value: totalMedals.silver, icon: <span className="text-base">🥈</span>, color: 'text-slate-300' },
                { label: 'Médailles Bronze', value: totalMedals.bronze, icon: <span className="text-base">🥉</span>, color: 'text-orange-400' },
              ].map(s => (
                <div key={s.label} className="bg-slate-800/60 border border-slate-700/50 rounded-xl px-4 py-3 flex items-center gap-3">
                  {s.icon}
                  <div>
                    <p className={`text-lg font-bold ${s.color}`}>{s.value}</p>
                    <p className="text-xs text-slate-400">{s.label}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── Tabs ── */}
      <div className="bg-slate-900 border-b border-slate-700/60 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex gap-1 overflow-x-auto">
            {[
              { id: 'podium', label: 'Podiums', icon: <Crown className="w-4 h-4" /> },
              { id: 'rankings', label: 'Classements', icon: <BarChart2 className="w-4 h-4" /> },
              { id: 'clubs', label: 'Palmarès Clubs', icon: <Trophy className="w-4 h-4" /> },
              { id: 'live', label: 'Matchs en Cours', icon: <Radio className="w-4 h-4" /> },
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as typeof activeTab)}
                className={`flex items-center gap-2 px-4 py-3.5 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
                  activeTab === tab.id
                    ? 'border-amber-400 text-amber-400' :'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.icon}
                {tab.label}
                {tab.id === 'live' && liveRings.filter(r => r.match_status === 'in_progress').length > 0 && (
                  <span className="ml-1 w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                )}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── Content ── */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">

        {/* Empty state */}
        {!selectedCompId && (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <Trophy className="w-16 h-16 text-slate-700 mb-4" />
            <p className="text-slate-400 text-lg font-medium">Sélectionnez une compétition</p>
            <p className="text-slate-600 text-sm mt-1">Les résultats s'afficheront automatiquement</p>
          </div>
        )}

        {loading && selectedCompId && (
          <div className="flex items-center justify-center py-24">
            <RefreshCw className="w-8 h-8 text-amber-400 animate-spin" />
          </div>
        )}

        {!loading && selectedCompId && finalResults.length === 0 && activeTab !== 'live' && (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <Award className="w-16 h-16 text-slate-700 mb-4" />
            <p className="text-slate-400 text-lg font-medium">Aucun résultat disponible</p>
            <p className="text-slate-600 text-sm mt-1">Les résultats apparaîtront dès que les arbitres soumettront les scores</p>
          </div>
        )}

        {/* ── PODIUM TAB ── */}
        {!loading && activeTab === 'podium' && categoryGroups.length > 0 && (
          <div className="space-y-8">
            {categoryGroups.map(group => {
              const key = `${group.event_type}||${group.category_name}`;
              const typeColor = EVENT_TYPE_COLORS[group.event_type] ?? 'bg-slate-700 text-slate-300 border-slate-600';
              return (
                <div key={key} className="bg-slate-900 border border-slate-700/60 rounded-2xl overflow-hidden">
                  {/* Category header */}
                  <div className="flex items-center justify-between px-5 py-4 bg-slate-800/60 border-b border-slate-700/40">
                    <div className="flex items-center gap-3">
                      <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${typeColor}`}>{group.event_type}</span>
                      <h3 className="font-bold text-white text-base">{group.category_name}</h3>
                      <span className="text-xs text-slate-500">{group.results.length} athlète{group.results.length > 1 ? 's' : ''}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {group.gold && <span className="text-lg">🥇</span>}
                      {group.silver && <span className="text-lg">🥈</span>}
                      {group.bronze.length > 0 && <span className="text-lg">🥉</span>}
                    </div>
                  </div>

                  {/* Podium */}
                  <div className="p-5">
                    {(group.gold || group.silver || group.bronze.length > 0) ? (
                      <div className="grid grid-cols-3 gap-3 items-end max-w-lg mx-auto">
                        {/* Silver — left */}
                        <div>
                          {group.silver ? <PodiumCard result={group.silver} position="silver" /> : (
                            <div className="flex flex-col items-center gap-2">
                              <div className="w-full rounded-xl border-2 border-dashed border-slate-700 p-3 text-center h-24 flex items-center justify-center">
                                <span className="text-slate-600 text-xs">En attente</span>
                              </div>
                              <div className="w-full h-20 rounded-b-lg bg-slate-800 flex items-center justify-center">
                                <span className="text-slate-600 font-black text-xl">2</span>
                              </div>
                            </div>
                          )}
                        </div>
                        {/* Gold — center */}
                        <div>
                          {group.gold ? <PodiumCard result={group.gold} position="gold" /> : (
                            <div className="flex flex-col items-center gap-2">
                              <div className="w-full rounded-xl border-2 border-dashed border-slate-700 p-3 text-center h-24 flex items-center justify-center">
                                <span className="text-slate-600 text-xs">En attente</span>
                              </div>
                              <div className="w-full h-28 rounded-b-lg bg-slate-800 flex items-center justify-center">
                                <span className="text-slate-600 font-black text-xl">1</span>
                              </div>
                            </div>
                          )}
                        </div>
                        {/* Bronze — right */}
                        <div>
                          {group.bronze[0] ? <PodiumCard result={group.bronze[0]} position="bronze" /> : (
                            <div className="flex flex-col items-center gap-2">
                              <div className="w-full rounded-xl border-2 border-dashed border-slate-700 p-3 text-center h-24 flex items-center justify-center">
                                <span className="text-slate-600 text-xs">En attente</span>
                              </div>
                              <div className="w-full h-14 rounded-b-lg bg-slate-800 flex items-center justify-center">
                                <span className="text-slate-600 font-black text-xl">3</span>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    ) : (
                      <p className="text-center text-slate-500 text-sm py-4">Résultats en cours de saisie…</p>
                    )}

                    {/* Double bronze */}
                    {group.bronze.length > 1 && (
                      <div className="mt-4 pt-4 border-t border-slate-700/40">
                        <p className="text-xs text-slate-500 mb-2 font-medium">🥉 Médaille(s) de bronze supplémentaire(s)</p>
                        <div className="flex flex-wrap gap-2">
                          {group.bronze.slice(1).map(r => (
                            <div key={r.id} className="flex items-center gap-2 bg-orange-500/10 border border-orange-500/20 rounded-lg px-3 py-1.5">
                              <span className="text-sm">🥉</span>
                              <span className="text-sm font-medium text-orange-300">{r.athlete_name}</span>
                              {r.athlete_club && <span className="text-xs text-slate-500">{r.athlete_club}</span>}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ── RANKINGS TAB ── */}
        {!loading && activeTab === 'rankings' && categoryGroups.length > 0 && (
          <div className="space-y-4">
            {categoryGroups.map(group => {
              const key = `${group.event_type}||${group.category_name}`;
              const isExpanded = expandedCategories.has(key);
              const typeColor = EVENT_TYPE_COLORS[group.event_type] ?? 'bg-slate-700 text-slate-300 border-slate-600';
              return (
                <div key={key} className="bg-slate-900 border border-slate-700/60 rounded-2xl overflow-hidden">
                  <button
                    onClick={() => toggleCategory(key)}
                    className="w-full flex items-center justify-between px-5 py-4 hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${typeColor}`}>{group.event_type}</span>
                      <span className="font-bold text-white">{group.category_name}</span>
                      <span className="text-xs text-slate-500">{group.results.length} athlète{group.results.length > 1 ? 's' : ''}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      {group.gold && (
                        <span className="text-xs text-amber-400 font-medium hidden sm:block">
                          🥇 {group.gold.athlete_name}
                        </span>
                      )}
                      {isExpanded ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="border-t border-slate-700/40">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="bg-slate-800/50 text-xs text-slate-400 uppercase tracking-wide">
                            <th className="px-5 py-2.5 text-left w-12">Rang</th>
                            <th className="px-5 py-2.5 text-left">Athlète</th>
                            <th className="px-5 py-2.5 text-left hidden sm:table-cell">Club</th>
                            <th className="px-5 py-2.5 text-right hidden md:table-cell">Score</th>
                            <th className="px-5 py-2.5 text-right">Points</th>
                            <th className="px-5 py-2.5 text-center">Médaille</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-700/30">
                          {group.results.map(r => (
                            <tr key={r.id} className={`hover:bg-slate-800/30 transition-colors ${r.medal === 'gold' ? 'bg-amber-500/5' : r.medal === 'silver' ? 'bg-slate-500/5' : r.medal === 'bronze' ? 'bg-orange-500/5' : ''}`}>
                              <td className="px-5 py-3"><RankBadge rank={r.final_rank} /></td>
                              <td className="px-5 py-3 font-medium text-white">{r.athlete_name}</td>
                              <td className="px-5 py-3 text-slate-400 hidden sm:table-cell">{r.athlete_club ?? '—'}</td>
                              <td className="px-5 py-3 text-right text-slate-300 hidden md:table-cell">{r.total_score ?? '—'}</td>
                              <td className="px-5 py-3 text-right text-slate-300">{r.ranking_points_awarded ?? 0}</td>
                              <td className="px-5 py-3 text-center">
                                {r.medal === 'gold' ? '🥇' : r.medal === 'silver' ? '🥈' : r.medal === 'bronze' ? '🥉' : '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* ── CLUBS TAB ── */}
        {!loading && activeTab === 'clubs' && (
          <div>
            {clubTally.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-24 text-center">
                <Users className="w-16 h-16 text-slate-700 mb-4" />
                <p className="text-slate-400 text-lg font-medium">Aucun palmarès disponible</p>
              </div>
            ) : (
              <div className="bg-slate-900 border border-slate-700/60 rounded-2xl overflow-hidden">
                <div className="px-5 py-4 bg-slate-800/60 border-b border-slate-700/40 flex items-center gap-3">
                  <Trophy className="w-5 h-5 text-amber-400" />
                  <h3 className="font-bold text-white">Palmarès par Club</h3>
                  <span className="text-xs text-slate-500">{clubTally.length} club{clubTally.length > 1 ? 's' : ''}</span>
                </div>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-800/50 text-xs text-slate-400 uppercase tracking-wide">
                      <th className="px-5 py-2.5 text-left w-10">#</th>
                      <th className="px-5 py-2.5 text-left">Club</th>
                      <th className="px-5 py-2.5 text-center">🥇</th>
                      <th className="px-5 py-2.5 text-center">🥈</th>
                      <th className="px-5 py-2.5 text-center">🥉</th>
                      <th className="px-5 py-2.5 text-center">Total</th>
                      <th className="px-5 py-2.5 text-right hidden sm:table-cell">Points</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-700/30">
                    {clubTally.map((c, i) => (
                      <tr key={c.club} className={`hover:bg-slate-800/30 transition-colors ${i === 0 ? 'bg-amber-500/5' : i === 1 ? 'bg-slate-500/5' : i === 2 ? 'bg-orange-500/5' : ''}`}>
                        <td className="px-5 py-3">
                          {i === 0 ? <span className="text-amber-400 font-bold">1</span> : i === 1 ? <span className="text-slate-300 font-bold">2</span> : i === 2 ? <span className="text-orange-400 font-bold">3</span> : <span className="text-slate-500">{i + 1}</span>}
                        </td>
                        <td className="px-5 py-3 font-semibold text-white">{c.club}</td>
                        <td className="px-5 py-3 text-center">
                          {c.gold > 0 ? <span className="font-bold text-amber-400">{c.gold}</span> : <span className="text-slate-600">—</span>}
                        </td>
                        <td className="px-5 py-3 text-center">
                          {c.silver > 0 ? <span className="font-bold text-slate-300">{c.silver}</span> : <span className="text-slate-600">—</span>}
                        </td>
                        <td className="px-5 py-3 text-center">
                          {c.bronze > 0 ? <span className="font-bold text-orange-400">{c.bronze}</span> : <span className="text-slate-600">—</span>}
                        </td>
                        <td className="px-5 py-3 text-center">
                          <span className="font-bold text-white">{c.total}</span>
                        </td>
                        <td className="px-5 py-3 text-right text-slate-300 hidden sm:table-cell">{c.points}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ── LIVE RINGS TAB ── */}
        {activeTab === 'live' && (
          <div>
            {liveRings.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-24 text-center">
                <Radio className="w-16 h-16 text-slate-700 mb-4" />
                <p className="text-slate-400 text-lg font-medium">Aucun ring actif</p>
                <p className="text-slate-600 text-sm mt-1">Les matchs en cours apparaîtront ici en temps réel</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {liveRings.map(ring => {
                  const isLive = ring.match_status === 'in_progress';
                  const isCompleted = ring.match_status === 'completed';
                  return (
                    <div key={ring.id} className={`bg-slate-900 border rounded-2xl overflow-hidden ${isLive ? 'border-red-500/50 shadow-lg shadow-red-500/10' : 'border-slate-700/60'}`}>
                      {/* Ring header */}
                      <div className={`flex items-center justify-between px-4 py-3 ${isLive ? 'bg-red-500/10' : 'bg-slate-800/60'} border-b border-slate-700/40`}>
                        <div className="flex items-center gap-2">
                          <Target className={`w-4 h-4 ${isLive ? 'text-red-400' : 'text-slate-400'}`} />
                          <span className="font-bold text-white text-sm">Ring {ring.ring_number}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          {isLive && <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />}
                          <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${isLive ? 'bg-red-500/20 text-red-400' : isCompleted ? 'bg-emerald-500/20 text-emerald-400' : 'bg-slate-700 text-slate-400'}`}>
                            {isLive ? 'EN COURS' : isCompleted ? 'TERMINÉ' : ring.match_status.toUpperCase()}
                          </span>
                        </div>
                      </div>

                      {/* Scoreboard */}
                      <div className="p-4">
                        {ring.red_athlete || ring.blue_athlete ? (
                          <>
                            {/* Red side */}
                            <div className="flex items-center justify-between mb-3">
                              <div className="flex items-center gap-2 flex-1 min-w-0">
                                <div className="w-3 h-3 rounded-full bg-red-500 shrink-0" />
                                <span className="text-sm font-semibold text-white truncate">{ring.red_athlete ?? 'Athlète Rouge'}</span>
                              </div>
                              <div className="flex items-center gap-2 ml-2">
                                {ring.red_warnings > 0 && (
                                  <span className="text-xs bg-yellow-500/20 text-yellow-400 px-1.5 py-0.5 rounded font-medium">⚠ {ring.red_warnings}</span>
                                )}
                                <span className={`text-2xl font-black ${ring.red_score > ring.blue_score ? 'text-red-400' : 'text-slate-300'}`}>{ring.red_score}</span>
                              </div>
                            </div>

                            {/* Divider */}
                            <div className="flex items-center gap-2 my-2">
                              <div className="flex-1 h-px bg-slate-700/60" />
                              <span className="text-xs text-slate-500 font-medium">VS</span>
                              <div className="flex-1 h-px bg-slate-700/60" />
                            </div>

                            {/* Blue side */}
                            <div className="flex items-center justify-between mt-3">
                              <div className="flex items-center gap-2 flex-1 min-w-0">
                                <div className="w-3 h-3 rounded-full bg-blue-500 shrink-0" />
                                <span className="text-sm font-semibold text-white truncate">{ring.blue_athlete ?? 'Athlète Bleu'}</span>
                              </div>
                              <div className="flex items-center gap-2 ml-2">
                                {ring.blue_warnings > 0 && (
                                  <span className="text-xs bg-yellow-500/20 text-yellow-400 px-1.5 py-0.5 rounded font-medium">⚠ {ring.blue_warnings}</span>
                                )}
                                <span className={`text-2xl font-black ${ring.blue_score > ring.red_score ? 'text-blue-400' : 'text-slate-300'}`}>{ring.blue_score}</span>
                              </div>
                            </div>
                          </>
                        ) : (
                          <p className="text-center text-slate-500 text-sm py-2">Ring en attente</p>
                        )}

                        {/* Sync time */}
                        <div className="mt-3 pt-3 border-t border-slate-700/40 flex items-center gap-1.5 text-xs text-slate-600">
                          <Clock className="w-3 h-3" />
                          Sync {new Date(ring.synced_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
