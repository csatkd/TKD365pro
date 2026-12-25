'use client';
import { withStandardFooterText } from '@/lib/footerBranding';
import React, { useState, useEffect, useCallback } from 'react';
import { formatCurrencyXOF } from '@/lib/countryProfile';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Trophy, Users, AlertTriangle, Building2, DollarSign, BarChart2, Download, RefreshCw, ChevronDown, Loader2, Swords, Star, Zap, Medal, TrendingUp, CheckCircle2, XCircle, Clock, Activity,  } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Competition {
  id: string;
  name: string;
  date_start: string;
  city?: string;
  status: string;
  comp_type?: string;
}

interface DisciplineParticipation {
  discipline: string;
  total: number;
  confirmed: number;
  withdrawn: number;
  categories: number;
}

interface ResultSummary {
  discipline: string;
  total_matches: number;
  completed_matches: number;
  gold_medals: number;
  silver_medals: number;
  bronze_medals: number;
  top_athlete: string;
  top_club: string;
}

interface IncidentStat {
  type: string;
  count: number;
  resolved: number;
  pending: number;
}

interface ClubRanking {
  rank: number;
  club_name: string;
  gold: number;
  silver: number;
  bronze: number;
  total_medals: number;
  total_points: number;
  athletes_count: number;
}

interface FinancialStat {
  label: string;
  amount: number;
  count: number;
  status: 'paid' | 'pending' | 'overdue';
}

interface RegistrationStatusRow {
  status: string | null;
}

interface FinalResultRow {
  medal: string | null;
  athlete_name: string | null;
  club_name: string | null;
}

interface MatchStatusRow {
  status: string | null;
}

interface IncidentStatusRow {
  status: string | null;
}

interface ForfeitStatusRow {
  forfeit_status: string | null;
}

interface ClubStandingRow {
  club_name: string | null;
  gold_medals: number | null;
  silver_medals: number | null;
  bronze_medals: number | null;
  total_medals: number | null;
  total_points: number | null;
}

interface FinancialRow {
  amount: number | null;
  status: string | null;
}

interface ConsolidatedStats {
  competition: Competition | null;
  participation: DisciplineParticipation[];
  results: ResultSummary[];
  incidents: IncidentStat[];
  clubRankings: ClubRanking[];
  financial: FinancialStat[];
  totalAthletes: number;
  totalMatches: number;
  totalMedals: number;
  totalIncidents: number;
  totalRevenue: number;
}

// ─── Discipline Config ────────────────────────────────────────────────────────

const DISC_CONFIG: Record<string, { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
  kyorugi: { label: 'Kyorugi', color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200', icon: <Swords size={14} /> },
  poomsae: { label: 'Poomsae', color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200', icon: <Star size={14} /> },
  casse:   { label: 'Casse',   color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200', icon: <Zap size={14} /> },
};

// ─── PDF Export ───────────────────────────────────────────────────────────────

async function exportConsolidatedPDF(stats: ConsolidatedStats): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const compName = stats.competition?.name ?? 'Compétition';
  const now = new Date();
  const dateStr = now.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const timeStr = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

  let y = 0;

  const addHeader = (title: string, subtitle: string) => {
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, pageW, 40, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.text('TKD365 pro', pageW / 2, 13, { align: 'center' });
    doc.setFontSize(11);
    doc.setFont('helvetica', 'normal');
    doc.text(title, 14, 22);
    doc.setFontSize(9);
    doc.setTextColor(148, 163, 184);
    doc.text(subtitle, 14, 30);
    doc.setFontSize(8);
    doc.setTextColor(203, 213, 225);
    doc.text(`Généré le ${dateStr} à ${timeStr}`, pageW - 14, 13, { align: 'right' });
    doc.text('Document Officiel — Archives Fédérales', pageW - 14, 21, { align: 'right' });
    doc.setFillColor(30, 41, 59);
    doc.rect(0, 40, pageW, 12, 'F');
    doc.setTextColor(226, 232, 240);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.text(`Compétition : ${compName}`, 14, 48);
    doc.setTextColor(15, 23, 42);
    y = 60;
  };

  const addFooter = (pageNum: number) => {
    doc.setFillColor(248, 250, 252);
    doc.rect(0, pageH - 14, pageW, 14, 'F');
    doc.setDrawColor(226, 232, 240);
    doc.line(0, pageH - 14, pageW, pageH - 14);
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(withStandardFooterText('Statistiques consolidées de compétition. Document officiel.'), pageW / 2, pageH - 5, { align: 'center' });
    doc.text(`Page ${pageNum}`, pageW - 14, pageH - 5, { align: 'right' });
  };

  const checkNewPage = (needed: number) => {
    if (y + needed > pageH - 20) {
      addFooter(doc.getNumberOfPages());
      doc.addPage();
      y = 14;
    }
  };

  const sectionTitle = (title: string, icon: string) => {
    checkNewPage(16);
    doc.setFillColor(241, 245, 249);
    doc.rect(10, y, pageW - 20, 10, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.rect(10, y, pageW - 20, 10, 'S');
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(`${icon}  ${title}`, 14, y + 7);
    y += 14;
  };

  const kpiRow = (items: { label: string; value: string; sub?: string }[]) => {
    checkNewPage(22);
    const colW = (pageW - 20) / items.length;
    items.forEach((item, i) => {
      let x = 10 + i * colW;
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(226, 232, 240);
      doc.rect(x, y, colW - 2, 20, 'FD');
      doc.setFontSize(14);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      doc.text(item.value, x + colW / 2 - 1, y + 10, { align: 'center' });
      doc.setFontSize(7);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(100, 116, 139);
      doc.text(item.label, x + colW / 2 - 1, y + 16, { align: 'center' });
    });
    y += 24;
  };

  const tableHeader = (cols: { label: string; w: number }[]) => {
    checkNewPage(10);
    doc.setFillColor(30, 41, 59);
    let x = 10;
    cols.forEach(col => {
      doc.rect(x, y, col.w, 8, 'F');
      doc.setFontSize(7);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(255, 255, 255);
      doc.text(col.label, x + 2, y + 5.5);
      x += col.w;
    });
    y += 8;
  };

  const tableRow = (cols: { value: string; w: number }[], even: boolean) => {
    checkNewPage(8);
    doc.setFillColor(even ? 248 : 255, even ? 250 : 255, even ? 252 : 255);
    let x = 10;
    cols.forEach(col => {
      doc.setDrawColor(226, 232, 240);
      doc.rect(x, y, col.w, 7, 'FD');
      doc.setFontSize(7);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(30, 41, 59);
      doc.text(col.value, x + 2, y + 5);
      x += col.w;
    });
    y += 7;
  };

  // ── Page 1 ──
  addHeader('Statistiques Consolidées de Compétition', 'Participation · Résultats · Incidents · Classements · Finance');

  // KPIs
  sectionTitle('Vue d\'ensemble', '📊');
  kpiRow([
    { label: 'Athlètes inscrits', value: String(stats.totalAthletes) },
    { label: 'Matchs disputés', value: String(stats.totalMatches) },
    { label: 'Médailles décernées', value: String(stats.totalMedals) },
    { label: 'Incidents signalés', value: String(stats.totalIncidents) },
    { label: 'Revenu total', value: formatCurrencyXOF(stats.totalRevenue) },
  ]);

  // Participation
  sectionTitle('Participation par Discipline', '👥');
  tableHeader([
    { label: 'Discipline', w: 35 }, { label: 'Total inscrits', w: 30 },
    { label: 'Confirmés', w: 28 }, { label: 'Désistements', w: 28 }, { label: 'Catégories', w: 28 },
                                                                        { label: 'Taux confirm.', w: 30 },
  ]);
  stats.participation.forEach((p, i) => {
    const rate = p.total > 0 ? Math.round((p.confirmed / p.total) * 100) : 0;
    tableRow([
      { value: DISC_CONFIG[p.discipline]?.label ?? p.discipline, w: 35 },
      { value: String(p.total), w: 30 },
      { value: String(p.confirmed), w: 28 },
      { value: String(p.withdrawn), w: 28 },
      { value: String(p.categories), w: 28 },
      { value: `${rate}%`, w: 30 },
    ], i % 2 === 0);
  });
  y += 4;

  // Results
  sectionTitle('Résumé des Résultats', '🏆');
  tableHeader([
    { label: 'Discipline', w: 32 }, { label: 'Matchs total', w: 28 },
    { label: 'Terminés', w: 24 }, { label: 'Or', w: 16 }, { label: 'Argent', w: 20 },
    { label: 'Bronze', w: 20 }, { label: 'Meilleur athlète', w: 39 },
  ]);
  stats.results.forEach((r, i) => {
    tableRow([
      { value: DISC_CONFIG[r.discipline]?.label ?? r.discipline, w: 32 },
      { value: String(r.total_matches), w: 28 },
      { value: String(r.completed_matches), w: 24 },
      { value: String(r.gold_medals), w: 16 },
      { value: String(r.silver_medals), w: 20 },
      { value: String(r.bronze_medals), w: 20 },
      { value: r.top_athlete || '—', w: 39 },
    ], i % 2 === 0);
  });
  y += 4;

  // Incidents
  sectionTitle('Comptage des Incidents', '⚠️');
  tableHeader([
    { label: 'Type d\'incident', w: 60 }, { label: 'Total', w: 25 },
    { label: 'Résolus', w: 25 }, { label: 'En attente', w: 25 }, { label: 'Taux résolution', w: 44 },
  ]);
  stats.incidents.forEach((inc, i) => {
    const rate = inc.count > 0 ? Math.round((inc.resolved / inc.count) * 100) : 0;
    tableRow([
      { value: inc.type, w: 60 },
      { value: String(inc.count), w: 25 },
      { value: String(inc.resolved), w: 25 },
      { value: String(inc.pending), w: 25 },
      { value: `${rate}%`, w: 44 },
    ], i % 2 === 0);
  });
  y += 4;

  // Club Rankings
  sectionTitle('Classement des Clubs', '🏅');
  tableHeader([
    { label: '#', w: 12 }, { label: 'Club', w: 50 }, { label: 'Athlètes', w: 22 },
    { label: 'Or', w: 16 }, { label: 'Argent', w: 20 }, { label: 'Bronze', w: 20 },
    { label: 'Total médailles', w: 30 }, { label: 'Points', w: 9 },
  ]);
  stats.clubRankings.slice(0, 15).forEach((c, i) => {
    tableRow([
      { value: String(c.rank), w: 12 },
      { value: c.club_name, w: 50 },
      { value: String(c.athletes_count), w: 22 },
      { value: String(c.gold), w: 16 },
      { value: String(c.silver), w: 20 },
      { value: String(c.bronze), w: 20 },
      { value: String(c.total_medals), w: 30 },
      { value: String(c.total_points), w: 9 },
    ], i % 2 === 0);
  });
  y += 4;

  // Financial
  sectionTitle('Réconciliation Financière', '💰');
  tableHeader([
    { label: 'Poste', w: 60 }, { label: 'Nb transactions', w: 35 },
    { label: 'Montant (FCFA)', w: 40 }, { label: 'Statut', w: 44 },
  ]);
  stats.financial.forEach((f, i) => {
    const statusLabel = f.status === 'paid' ? 'Payé' : f.status === 'pending' ? 'En attente' : 'En retard';
    tableRow([
      { value: f.label, w: 60 },
      { value: String(f.count), w: 35 },
      { value: formatCurrencyXOF(f.amount), w: 40 },
      { value: statusLabel, w: 44 },
    ], i % 2 === 0);
  });

  addFooter(doc.getNumberOfPages());
  doc.save(`stats-consolidees-${compName.replace(/\s+/g, '-').toLowerCase()}-${dateStr.replace(/\//g, '-')}.pdf`);
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function CompetitionConsolidatedStatsPage() {
  const supabase = createClient();
  const { showToast, toasts, removeToast } = useToast();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const [stats, setStats] = useState<ConsolidatedStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingComps, setLoadingComps] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [activeTab, setActiveTab] = useState<'participation' | 'results' | 'incidents' | 'clubs' | 'finance'>('participation');

  // Load competitions
  useEffect(() => {
    const fetchComps = async () => {
      setLoadingComps(true);
      const { data } = await supabase
        .from('competitions')
        .select('id, name, date_start, city, status, comp_type')
        .order('date_start', { ascending: false })
        .limit(50);
      setCompetitions(data ?? []);
      if (data && data.length > 0) setSelectedCompId(data[0].id);
      setLoadingComps(false);
    };
    fetchComps();
  }, []);

  // Load stats when competition changes
  const loadStats = useCallback(async (compId: string) => {
    if (!compId) return;
    setLoading(true);
    try {
      const comp = competitions.find(c => c.id === compId) ?? null;

      // Participation by discipline
      const [kyorugiRes, poomsaeRes, casseRes] = await Promise.all([
        supabase.from('kyorugi_registrations').select('id, status:registration_status').eq('competition_id', compId),
        supabase.from('poomsae_registrations').select('id, status:registration_status').eq('competition_id', compId),
        supabase.from('casse_registrations').select('id, status:registration_status').eq('competition_id', compId),
      ]);

      const kyorugiData = (kyorugiRes.data ?? []) as RegistrationStatusRow[];
      const poomsaeData = (poomsaeRes.data ?? []) as RegistrationStatusRow[];
      const casseData = (casseRes.data ?? []) as RegistrationStatusRow[];

      // Categories count
      const [catKy, catPo, catCa] = await Promise.all([
        supabase.from('competition_categories').select('id').eq('competition_id', compId).eq('comp_type', 'Kyorugi'),
        supabase.from('competition_categories').select('id').eq('competition_id', compId).eq('comp_type', 'Poomsae'),
        supabase.from('competition_categories').select('id').eq('competition_id', compId).eq('comp_type', 'Casse'),
      ]);

      const participation: DisciplineParticipation[] = [
        {
          discipline: 'kyorugi',
          total: kyorugiData.length,
          confirmed: kyorugiData.filter(r => ['approved', 'confirmed', 'active'].includes(r.status ?? '')).length,
          withdrawn: kyorugiData.filter(r => ['withdrawn', 'forfeit', 'cancelled'].includes(r.status ?? '')).length,
          categories: catKy.data?.length ?? 0,
        },
        {
          discipline: 'poomsae',
          total: poomsaeData.length,
          confirmed: poomsaeData.filter(r => ['approved', 'confirmed', 'active'].includes(r.status ?? '')).length,
          withdrawn: poomsaeData.filter(r => ['withdrawn', 'forfeit', 'cancelled'].includes(r.status ?? '')).length,
          categories: catPo.data?.length ?? 0,
        },
        {
          discipline: 'casse',
          total: casseData.length,
          confirmed: casseData.filter(r => ['approved', 'confirmed', 'active'].includes(r.status ?? '')).length,
          withdrawn: casseData.filter(r => ['withdrawn', 'forfeit', 'cancelled'].includes(r.status ?? '')).length,
          categories: catCa.data?.length ?? 0,
        },
      ];

      // Results summary
      const [kyFinal, poFinal, caFinal] = await Promise.all([
        supabase.from('kyorugi_final_results').select('medal, athlete_name, club_name:athlete_club').eq('competition_id', compId),
        supabase.from('poomsae_final_results').select('medal, athlete_name, club_name:athlete_club').eq('competition_id', compId),
        supabase.from('casse_final_results').select('medal, athlete_name, club_name:athlete_club').eq('competition_id', compId),
      ]);
      const kyorugiFinals = (kyFinal.data ?? []) as FinalResultRow[];
      const poomsaeFinals = (poFinal.data ?? []) as FinalResultRow[];
      const casseFinals = (caFinal.data ?? []) as FinalResultRow[];

      const [kyMatches, poMatches, caMatches] = await Promise.all([
        supabase.from('kyorugi_match_pairings').select('id, status').eq('competition_id', compId),
        supabase.from('poomsae_match_pairings').select('id, status').eq('competition_id', compId),
        supabase.from('casse_match_pairings').select('id, status').eq('competition_id', compId),
      ]);
      const kyorugiMatches = (kyMatches.data ?? []) as MatchStatusRow[];
      const poomsaeMatches = (poMatches.data ?? []) as MatchStatusRow[];
      const casseMatches = (caMatches.data ?? []) as MatchStatusRow[];

      const buildResultSummary = (
        disc: string,
        finals: { medal?: string | null; athlete_name?: string | null; club_name?: string | null }[],
        matches: { status?: string | null }[],
      ): ResultSummary => {
        const gold = finals.filter(f => f.medal === 'gold').length;
        const silver = finals.filter(f => f.medal === 'silver').length;
        const bronze = finals.filter(f => f.medal === 'bronze').length;
        const goldAthlete = finals.find(f => f.medal === 'gold');
        const clubCounts: Record<string, number> = {};
        finals.forEach(f => { if (f.club_name) clubCounts[f.club_name] = (clubCounts[f.club_name] ?? 0) + 1; });
        const topClub = Object.entries(clubCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '—';
        return {
          discipline: disc,
          total_matches: matches.length,
          completed_matches: matches.filter(m => m.status === 'completed').length,
          gold_medals: gold,
          silver_medals: silver,
          bronze_medals: bronze,
          top_athlete: goldAthlete?.athlete_name ?? '—',
          top_club: topClub,
        };
      };

      const results: ResultSummary[] = [
        buildResultSummary('kyorugi', kyorugiFinals, kyorugiMatches),
        buildResultSummary('poomsae', poomsaeFinals, poomsaeMatches),
        buildResultSummary('casse', casseFinals, casseMatches),
      ];

      // Incidents
      const [medIncidents, forfeits, protests] = await Promise.all([
        supabase.from('medical_incidents').select('id, status:incident_status').eq('competition_id', compId),
        supabase.from('athlete_forfeits').select('id, forfeit_status').eq('competition_id', compId),
        supabase.from('competition_protests').select('id, status').eq('competition_id', compId),
      ]);
      const medicalIncidentRows = (medIncidents.data ?? []) as IncidentStatusRow[];
      const forfeitRows = (forfeits.data ?? []) as ForfeitStatusRow[];
      const protestRows = (protests.data ?? []) as IncidentStatusRow[];

      const incidents: IncidentStat[] = [
        {
          type: 'Incidents médicaux',
          count: medicalIncidentRows.length,
          resolved: medicalIncidentRows.filter(i => i.status === 'resolved' || i.status === 'closed').length,
          pending: medicalIncidentRows.filter(i => i.status === 'open' || i.status === 'active').length,
        },
        {
          type: 'Forfaits / Absences',
          count: forfeitRows.length,
          resolved: forfeitRows.filter(f => f.forfeit_status === 'resolved' || f.forfeit_status === 'bracket_advanced').length,
          pending: forfeitRows.filter(f => f.forfeit_status === 'pending').length,
        },
        {
          type: 'Protestations / Litiges',
          count: protestRows.length,
          resolved: protestRows.filter(p => p.status === 'resolved' || p.status === 'closed').length,
          pending: protestRows.filter(p => p.status === 'open' || p.status === 'pending').length,
        },
      ];

      // Club rankings
      const clubStandingsRes = await supabase
        .from('club_competition_standings')
        .select('club_name, gold_medals, silver_medals, bronze_medals, total_medals, total_points')
        .eq('competition_id', compId)
        .order('total_points', { ascending: false })
        .limit(20);

      let clubRankings: ClubRanking[] = [];
      const clubStandingRows = (clubStandingsRes.data ?? []) as ClubStandingRow[];
      if (clubStandingRows.length > 0) {
        clubRankings = clubStandingRows.map((c, i) => ({
          rank: i + 1,
          club_name: c.club_name ?? '—',
          gold: c.gold_medals ?? 0,
          silver: c.silver_medals ?? 0,
          bronze: c.bronze_medals ?? 0,
          total_medals: c.total_medals ?? 0,
          total_points: c.total_points ?? 0,
          athletes_count: 0,
        }));
      } else {
        // Fallback: compute from final results
        const allFinals = [
          ...kyorugiFinals.map(f => ({ ...f, discipline: 'kyorugi' })),
          ...poomsaeFinals.map(f => ({ ...f, discipline: 'poomsae' })),
          ...casseFinals.map(f => ({ ...f, discipline: 'casse' })),
        ];
        const clubMap: Record<string, ClubRanking> = {};
        allFinals.forEach(f => {
          const club = f.club_name ?? 'Inconnu';
          if (!clubMap[club]) clubMap[club] = { rank: 0, club_name: club, gold: 0, silver: 0, bronze: 0, total_medals: 0, total_points: 0, athletes_count: 0 };
          if (f.medal === 'gold') { clubMap[club].gold++; clubMap[club].total_points += 3; }
          if (f.medal === 'silver') { clubMap[club].silver++; clubMap[club].total_points += 2; }
          if (f.medal === 'bronze') { clubMap[club].bronze++; clubMap[club].total_points += 1; }
          clubMap[club].total_medals = clubMap[club].gold + clubMap[club].silver + clubMap[club].bronze;
        });
        clubRankings = Object.values(clubMap)
          .sort((a, b) => b.total_points - a.total_points)
          .map((c, i) => ({ ...c, rank: i + 1 }));
      }

      // Financial
      const [invoicesRes, feesRes] = await Promise.all([
        supabase.from('competition_invoices').select('amount:total_amount, status:invoice_status').eq('competition_id', compId),
        supabase.from('participation_fees').select('amount:amount_due, status:payment_status').eq('event_id', compId),
      ]);

      const invoices = (invoicesRes.data ?? []) as FinancialRow[];
      const fees = (feesRes.data ?? []) as FinancialRow[];

      const financial: FinancialStat[] = [
        {
          label: 'Frais de participation',
          amount: fees.reduce((s, f) => s + (f.amount ?? 0), 0),
          count: fees.length,
          status: 'paid',
        },
        {
          label: 'Factures compétition — Payées',
          amount: invoices.filter(i => i.status === 'paid').reduce((s, i) => s + (i.amount ?? 0), 0),
          count: invoices.filter(i => i.status === 'paid').length,
          status: 'paid',
        },
        {
          label: 'Factures compétition — En attente',
          amount: invoices.filter(i => i.status === 'pending' || i.status === 'sent').reduce((s, i) => s + (i.amount ?? 0), 0),
          count: invoices.filter(i => i.status === 'pending' || i.status === 'sent').length,
          status: 'pending',
        },
        {
          label: 'Factures compétition — En retard',
          amount: invoices.filter(i => i.status === 'overdue').reduce((s, i) => s + (i.amount ?? 0), 0),
          count: invoices.filter(i => i.status === 'overdue').length,
          status: 'overdue',
        },
      ];

      const totalAthletes = participation.reduce((s, p) => s + p.total, 0);
      const totalMatches = results.reduce((s, r) => s + r.total_matches, 0);
      const totalMedals = results.reduce((s, r) => s + r.gold_medals + r.silver_medals + r.bronze_medals, 0);
      const totalIncidents = incidents.reduce((s, i) => s + i.count, 0);
      const totalRevenue = financial.filter(f => f.status === 'paid').reduce((s, f) => s + f.amount, 0);

      setStats({
        competition: comp,
        participation,
        results,
        incidents,
        clubRankings,
        financial,
        totalAthletes,
        totalMatches,
        totalMedals,
        totalIncidents,
        totalRevenue,
      });
    } catch (err) {
      showToast('Erreur lors du chargement des statistiques', 'error');
    } finally {
      setLoading(false);
    }
  }, [competitions, supabase, showToast]);

  useEffect(() => {
    if (selectedCompId) loadStats(selectedCompId);
  }, [selectedCompId, loadStats]);

  const handleExport = async () => {
    if (!stats) return;
    setExporting(true);
    try {
      await exportConsolidatedPDF(stats);
      showToast('PDF exporté avec succès', 'success');
    } catch {
      showToast('Erreur lors de l\'export PDF', 'error');
    } finally {
      setExporting(false);
    }
  };

  // ─── Render ────────────────────────────────────────────────────────────────

  const TABS = [
    { id: 'participation', label: 'Participation', icon: <Users size={14} /> },
    { id: 'results',       label: 'Résultats',     icon: <Trophy size={14} /> },
    { id: 'incidents',     label: 'Incidents',     icon: <AlertTriangle size={14} /> },
    { id: 'clubs',         label: 'Classement Clubs', icon: <Building2 size={14} /> },
    { id: 'finance',       label: 'Finance',       icon: <DollarSign size={14} /> },
  ] as const;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 py-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <BarChart2 className="text-blue-600" size={26} />
              Statistiques Consolidées
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Participation · Résultats · Incidents · Classements · Réconciliation Financière
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => selectedCompId && loadStats(selectedCompId)}
              disabled={loading}
              className="flex items-center gap-1.5 px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-50"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              Actualiser
            </button>
            <button
              onClick={handleExport}
              disabled={!stats || exporting}
              className="flex items-center gap-1.5 px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 font-medium"
            >
              {exporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
              Exporter PDF
            </button>
          </div>
        </div>

        {/* Competition Selector */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 mb-6 shadow-sm">
          <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">
            Sélectionner une compétition
          </label>
          {loadingComps ? (
            <div className="flex items-center gap-2 text-slate-400 text-sm">
              <Loader2 size={14} className="animate-spin" /> Chargement…
            </div>
          ) : (
            <div className="relative">
              <select
                value={selectedCompId}
                onChange={e => setSelectedCompId(e.target.value)}
                className="w-full appearance-none bg-slate-50 border border-slate-200 rounded-lg px-4 py-2.5 pr-10 text-sm text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {competitions.length === 0 && <option value="">Aucune compétition disponible</option>}
                {competitions.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name} — {c.date_start ? new Date(c.date_start).toLocaleDateString('fr-FR') : ''}
                    {c.city ? ` · ${c.city}` : ''}
                  </option>
                ))}
              </select>
              <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            </div>
          )}
        </div>

        {loading && (
          <div className="flex items-center justify-center py-20">
            <Loader2 size={32} className="animate-spin text-blue-500" />
          </div>
        )}

        {!loading && stats && (
          <>
            {/* KPI Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-6">
              {[
                { label: 'Athlètes inscrits', value: stats.totalAthletes, icon: <Users size={18} />, color: 'text-blue-600', bg: 'bg-blue-50' },
                { label: 'Matchs disputés', value: stats.totalMatches, icon: <Activity size={18} />, color: 'text-violet-600', bg: 'bg-violet-50' },
                { label: 'Médailles décernées', value: stats.totalMedals, icon: <Medal size={18} />, color: 'text-amber-600', bg: 'bg-amber-50' },
                { label: 'Incidents signalés', value: stats.totalIncidents, icon: <AlertTriangle size={18} />, color: 'text-red-600', bg: 'bg-red-50' },
                { label: 'Revenu', value: formatCurrencyXOF(stats.totalRevenue), icon: <DollarSign size={18} />, color: 'text-emerald-600', bg: 'bg-emerald-50' },
              ].map((kpi, i) => (
                <div key={i} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
                  <div className={`w-9 h-9 rounded-lg ${kpi.bg} flex items-center justify-center ${kpi.color} mb-3`}>
                    {kpi.icon}
                  </div>
                  <div className="text-xl font-bold text-slate-900">{kpi.value}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{kpi.label}</div>
                </div>
              ))}
            </div>

            {/* Tabs */}
            <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
              <div className="flex border-b border-slate-200 overflow-x-auto">
                {TABS.map(tab => (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center gap-1.5 px-5 py-3.5 text-sm font-medium whitespace-nowrap transition-colors border-b-2 ${
                      activeTab === tab.id
                        ? 'border-blue-600 text-blue-600 bg-blue-50/50' :'border-transparent text-slate-500 hover:text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {tab.icon}
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="p-5">
                {/* Participation Tab */}
                {activeTab === 'participation' && (
                  <div>
                    <h2 className="text-base font-semibold text-slate-800 mb-4 flex items-center gap-2">
                      <Users size={16} className="text-blue-500" /> Participation par Discipline
                    </h2>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                      {stats.participation.map(p => {
                        const cfg = DISC_CONFIG[p.discipline];
                        const rate = p.total > 0 ? Math.round((p.confirmed / p.total) * 100) : 0;
                        return (
                          <div key={p.discipline} className={`border ${cfg?.border ?? 'border-slate-200'} rounded-xl p-4 ${cfg?.bg ?? 'bg-slate-50'}`}>
                            <div className={`flex items-center gap-2 mb-3 ${cfg?.color ?? 'text-slate-700'} font-semibold text-sm`}>
                              {cfg?.icon} {cfg?.label ?? p.discipline}
                            </div>
                            <div className="text-3xl font-bold text-slate-900 mb-1">{p.total}</div>
                            <div className="text-xs text-slate-500 mb-3">athlètes inscrits</div>
                            <div className="space-y-1.5 text-xs">
                              <div className="flex justify-between">
                                <span className="text-slate-500">Confirmés</span>
                                <span className="font-semibold text-emerald-700">{p.confirmed}</span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-slate-500">Désistements</span>
                                <span className="font-semibold text-red-600">{p.withdrawn}</span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-slate-500">Catégories</span>
                                <span className="font-semibold text-slate-700">{p.categories}</span>
                              </div>
                            </div>
                            <div className="mt-3">
                              <div className="flex justify-between text-xs mb-1">
                                <span className="text-slate-500">Taux de confirmation</span>
                                <span className="font-semibold">{rate}%</span>
                              </div>
                              <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-emerald-500 rounded-full transition-all"
                                  style={{ width: `${rate}%` }}
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200">
                            <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Discipline</th>
                            <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Total</th>
                            <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Confirmés</th>
                            <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Désistements</th>
                            <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Catégories</th>
                            <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Taux confirm.</th>
                          </tr>
                        </thead>
                        <tbody>
                          {stats.participation.map((p, i) => {
                            const cfg = DISC_CONFIG[p.discipline];
                            const rate = p.total > 0 ? Math.round((p.confirmed / p.total) * 100) : 0;
                            return (
                              <tr key={p.discipline} className={i % 2 === 0 ? 'bg-white' : 'bg-slate-50/50'}>
                                <td className="px-4 py-3">
                                  <span className={`inline-flex items-center gap-1.5 text-xs font-medium px-2 py-1 rounded-full ${cfg?.bg} ${cfg?.color} border ${cfg?.border}`}>
                                    {cfg?.icon} {cfg?.label ?? p.discipline}
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-right font-semibold text-slate-800">{p.total}</td>
                                <td className="px-4 py-3 text-right text-emerald-700 font-medium">{p.confirmed}</td>
                                <td className="px-4 py-3 text-right text-red-600 font-medium">{p.withdrawn}</td>
                                <td className="px-4 py-3 text-right text-slate-600">{p.categories}</td>
                                <td className="px-4 py-3 text-right">
                                  <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${rate >= 80 ? 'bg-emerald-100 text-emerald-700' : rate >= 50 ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700'}`}>
                                    {rate}%
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Results Tab */}
                {activeTab === 'results' && (
                  <div>
                    <h2 className="text-base font-semibold text-slate-800 mb-4 flex items-center gap-2">
                      <Trophy size={16} className="text-amber-500" /> Résumé des Résultats
                    </h2>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                      {stats.results.map(r => {
                        const cfg = DISC_CONFIG[r.discipline];
                        const completionRate = r.total_matches > 0 ? Math.round((r.completed_matches / r.total_matches) * 100) : 0;
                        return (
                          <div key={r.discipline} className={`border ${cfg?.border ?? 'border-slate-200'} rounded-xl p-4 ${cfg?.bg ?? 'bg-slate-50'}`}>
                            <div className={`flex items-center gap-2 mb-3 ${cfg?.color ?? 'text-slate-700'} font-semibold text-sm`}>
                              {cfg?.icon} {cfg?.label ?? r.discipline}
                            </div>
                            <div className="grid grid-cols-3 gap-2 mb-3">
                              {[
                                { label: '🥇 Or', value: r.gold_medals, color: 'text-amber-600' },
                                { label: '🥈 Argent', value: r.silver_medals, color: 'text-slate-500' },
                                { label: '🥉 Bronze', value: r.bronze_medals, color: 'text-orange-600' },
                              ].map(m => (
                                <div key={m.label} className="text-center bg-white/70 rounded-lg py-2">
                                  <div className={`text-lg font-bold ${m.color}`}>{m.value}</div>
                                  <div className="text-xs text-slate-500">{m.label}</div>
                                </div>
                              ))}
                            </div>
                            <div className="space-y-1 text-xs">
                              <div className="flex justify-between">
                                <span className="text-slate-500">Matchs terminés</span>
                                <span className="font-semibold">{r.completed_matches}/{r.total_matches}</span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-slate-500">Meilleur athlète</span>
                                <span className="font-semibold text-slate-700 truncate max-w-[100px]">{r.top_athlete}</span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-slate-500">Club dominant</span>
                                <span className="font-semibold text-slate-700 truncate max-w-[100px]">{r.top_club}</span>
                              </div>
                            </div>
                            <div className="mt-3">
                              <div className="flex justify-between text-xs mb-1">
                                <span className="text-slate-500">Avancement</span>
                                <span className="font-semibold">{completionRate}%</span>
                              </div>
                              <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                <div className="h-full bg-blue-500 rounded-full" style={{ width: `${completionRate}%` }} />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Incidents Tab */}
                {activeTab === 'incidents' && (
                  <div>
                    <h2 className="text-base font-semibold text-slate-800 mb-4 flex items-center gap-2">
                      <AlertTriangle size={16} className="text-red-500" /> Comptage des Incidents
                    </h2>
                    <div className="space-y-3">
                      {stats.incidents.map((inc, i) => {
                        const rate = inc.count > 0 ? Math.round((inc.resolved / inc.count) * 100) : 100;
                        return (
                          <div key={i} className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                            <div className="flex items-center justify-between mb-3">
                              <div className="flex items-center gap-2">
                                <AlertTriangle size={15} className="text-amber-500" />
                                <span className="font-semibold text-slate-800 text-sm">{inc.type}</span>
                              </div>
                              <span className="text-2xl font-bold text-slate-900">{inc.count}</span>
                            </div>
                            <div className="grid grid-cols-3 gap-3 mb-3">
                              <div className="text-center bg-white rounded-lg py-2 border border-slate-200">
                                <div className="text-lg font-bold text-slate-800">{inc.count}</div>
                                <div className="text-xs text-slate-500">Total</div>
                              </div>
                              <div className="text-center bg-emerald-50 rounded-lg py-2 border border-emerald-200">
                                <div className="text-lg font-bold text-emerald-700">{inc.resolved}</div>
                                <div className="text-xs text-emerald-600">Résolus</div>
                              </div>
                              <div className="text-center bg-red-50 rounded-lg py-2 border border-red-200">
                                <div className="text-lg font-bold text-red-700">{inc.pending}</div>
                                <div className="text-xs text-red-600">En attente</div>
                              </div>
                            </div>
                            <div>
                              <div className="flex justify-between text-xs mb-1">
                                <span className="text-slate-500">Taux de résolution</span>
                                <span className={`font-semibold ${rate >= 80 ? 'text-emerald-600' : rate >= 50 ? 'text-amber-600' : 'text-red-600'}`}>{rate}%</span>
                              </div>
                              <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${rate >= 80 ? 'bg-emerald-500' : rate >= 50 ? 'bg-amber-500' : 'bg-red-500'}`}
                                  style={{ width: `${rate}%` }}
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Club Rankings Tab */}
                {activeTab === 'clubs' && (
                  <div>
                    <h2 className="text-base font-semibold text-slate-800 mb-4 flex items-center gap-2">
                      <Building2 size={16} className="text-blue-500" /> Classement des Clubs
                    </h2>
                    {stats.clubRankings.length === 0 ? (
                      <div className="text-center py-12 text-slate-400">
                        <Building2 size={40} className="mx-auto mb-3 opacity-30" />
                        <p className="text-sm">Aucun classement disponible pour cette compétition</p>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="bg-slate-800 text-white">
                              <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide rounded-tl-lg">#</th>
                              <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide">Club</th>
                              <th className="text-center px-3 py-3 text-xs font-semibold uppercase tracking-wide">🥇</th>
                              <th className="text-center px-3 py-3 text-xs font-semibold uppercase tracking-wide">🥈</th>
                              <th className="text-center px-3 py-3 text-xs font-semibold uppercase tracking-wide">🥉</th>
                              <th className="text-center px-4 py-3 text-xs font-semibold uppercase tracking-wide">Total</th>
                              <th className="text-right px-4 py-3 text-xs font-semibold uppercase tracking-wide rounded-tr-lg">Points</th>
                            </tr>
                          </thead>
                          <tbody>
                            {stats.clubRankings.map((c, i) => (
                              <tr key={i} className={`border-b border-slate-100 ${i < 3 ? 'bg-amber-50/40' : i % 2 === 0 ? 'bg-white' : 'bg-slate-50/50'} hover:bg-blue-50/30 transition-colors`}>
                                <td className="px-4 py-3">
                                  <span className={`inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold ${
                                    c.rank === 1 ? 'bg-amber-400 text-white' :
                                    c.rank === 2 ? 'bg-slate-400 text-white' :
                                    c.rank === 3 ? 'bg-orange-400 text-white': 'bg-slate-100 text-slate-600'
                                  }`}>{c.rank}</span>
                                </td>
                                <td className="px-4 py-3 font-medium text-slate-800">{c.club_name}</td>
                                <td className="px-3 py-3 text-center font-bold text-amber-600">{c.gold || '—'}</td>
                                <td className="px-3 py-3 text-center font-bold text-slate-500">{c.silver || '—'}</td>
                                <td className="px-3 py-3 text-center font-bold text-orange-600">{c.bronze || '—'}</td>
                                <td className="px-4 py-3 text-center font-semibold text-slate-700">{c.total_medals}</td>
                                <td className="px-4 py-3 text-right">
                                  <span className="font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full text-xs">{c.total_points} pts</span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {/* Finance Tab */}
                {activeTab === 'finance' && (
                  <div>
                    <h2 className="text-base font-semibold text-slate-800 mb-4 flex items-center gap-2">
                      <DollarSign size={16} className="text-emerald-500" /> Réconciliation Financière
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
                      {[
                        {
                          label: 'Revenu total encaissé',
                          value: stats.financial.filter(f => f.status === 'paid').reduce((s, f) => s + f.amount, 0),
                          icon: <TrendingUp size={18} />,
                          color: 'text-emerald-600',
                          bg: 'bg-emerald-50',
                          border: 'border-emerald-200',
                        },
                        {
                          label: 'Montant en attente',
                          value: stats.financial.filter(f => f.status === 'pending').reduce((s, f) => s + f.amount, 0),
                          icon: <Clock size={18} />,
                          color: 'text-amber-600',
                          bg: 'bg-amber-50',
                          border: 'border-amber-200',
                        },
                        {
                          label: 'Montant en retard',
                          value: stats.financial.filter(f => f.status === 'overdue').reduce((s, f) => s + f.amount, 0),
                          icon: <XCircle size={18} />,
                          color: 'text-red-600',
                          bg: 'bg-red-50',
                          border: 'border-red-200',
                        },
                      ].map((item, i) => (
                        <div key={i} className={`border ${item.border} rounded-xl p-4 ${item.bg}`}>
                          <div className={`flex items-center gap-2 mb-2 ${item.color}`}>
                            {item.icon}
                            <span className="text-xs font-semibold">{item.label}</span>
                          </div>
                          <div className={`text-2xl font-bold ${item.color}`}>
                            {formatCurrencyXOF(item.value)}
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200">
                            <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Poste</th>
                            <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Transactions</th>
                            <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Montant (FCFA)</th>
                            <th className="text-center px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Statut</th>
                          </tr>
                        </thead>
                        <tbody>
                          {stats.financial.map((f, i) => (
                            <tr key={i} className={`border-b border-slate-100 ${i % 2 === 0 ? 'bg-white' : 'bg-slate-50/50'}`}>
                              <td className="px-4 py-3 font-medium text-slate-800">{f.label}</td>
                              <td className="px-4 py-3 text-right text-slate-600">{f.count}</td>
                              <td className="px-4 py-3 text-right font-semibold text-slate-800">{formatCurrencyXOF(f.amount)}</td>
                              <td className="px-4 py-3 text-center">
                                <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full ${
                                  f.status === 'paid' ? 'bg-emerald-100 text-emerald-700' :
                                  f.status === 'pending'? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700'
                                }`}>
                                  {f.status === 'paid' ? <CheckCircle2 size={10} /> : f.status === 'pending' ? <Clock size={10} /> : <XCircle size={10} />}
                                  {f.status === 'paid' ? 'Payé' : f.status === 'pending' ? 'En attente' : 'En retard'}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="bg-slate-800 text-white">
                            <td className="px-4 py-3 font-bold rounded-bl-lg">Total général</td>
                            <td className="px-4 py-3 text-right font-bold">{stats.financial.reduce((s, f) => s + f.count, 0)}</td>
                            <td className="px-4 py-3 text-right font-bold">{stats.financial.reduce((s, f) => s + f.amount, 0).toLocaleString('fr-FR')}</td>
                            <td className="px-4 py-3 rounded-br-lg" />
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        {!loading && !stats && !loadingComps && competitions.length === 0 && (
          <div className="text-center py-20 text-slate-400">
            <BarChart2 size={48} className="mx-auto mb-4 opacity-30" />
            <p className="text-base font-medium">Aucune compétition disponible</p>
            <p className="text-sm mt-1">Créez une compétition pour voir les statistiques consolidées</p>
          </div>
        )}
      </div>
    </div>
  );
}
