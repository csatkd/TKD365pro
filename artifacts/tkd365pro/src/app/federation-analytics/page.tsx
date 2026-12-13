'use client';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import {
  AreaChart, Area, BarChart, Bar, LineChart, Line,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  Cell, PieChart, Pie, RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Legend,
} from 'recharts';
import { Trophy, Users, Target, Activity, TrendingUp, TrendingDown, Minus, Medal, Zap, BarChart2, MapPin, ChevronUp, ChevronDown, Award, Shield, Star, Layers, Globe, Download, FileText, Table2, Calendar, Filter, X, Eye, RefreshCw,  } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

interface DateRange {
  start: string;
  end: string;
  label: string;
}

interface DrillDownAthlete {
  rank: number;
  name: string;
  club: string;
  cat: string;
  medals: number;
  gold: number;
  silver: number;
  bronze: number;
  winRate: number;
  bouts: number;
  competitions: number;
  trend: 'up' | 'down' | 'neutral';
  discipline: string;
  region: string;
  monthlyPerf: { mois: string; wins: number; losses: number }[];
}

interface DrillDownCompetition {
  id: string;
  name: string;
  date: string;
  type: string;
  athletes: number;
  bouts: number;
  medals: number;
  participation: number;
  status: string;
  region: string;
  categories: { name: string; athletes: number; bouts: number }[];
}

// ─── Static Data ──────────────────────────────────────────────────────────────

const ALL_MONTHS = [
  { mois: 'Oct 25', kyorugi: 842, poomsae: 312, total: 1154, avgDuration: 4.2, finishes: 68, date: '2025-10' },
  { mois: 'Nov 25', kyorugi: 1124, poomsae: 487, total: 1611, avgDuration: 4.5, finishes: 94, date: '2025-11' },
  { mois: 'Déc 25', kyorugi: 612, poomsae: 198, total: 810, avgDuration: 4.1, finishes: 41, date: '2025-12' },
  { mois: 'Jan 26', kyorugi: 1387, poomsae: 564, total: 1951, avgDuration: 4.7, finishes: 112, date: '2026-01' },
  { mois: 'Fév 26', kyorugi: 1542, poomsae: 621, total: 2163, avgDuration: 4.6, finishes: 128, date: '2026-02' },
  { mois: 'Mar 26', kyorugi: 1698, poomsae: 712, total: 2410, avgDuration: 4.8, finishes: 147, date: '2026-03' },
  { mois: 'Avr 26', kyorugi: 1143, poomsae: 505, total: 1648, avgDuration: 4.4, finishes: 98, date: '2026-04' },
];

const ALL_PROGRESSION = [
  { mois: 'Oct 25', passages: 87, reçus: 78, taux: 89.7, nouveaux: 124, date: '2025-10' },
  { mois: 'Nov 25', passages: 124, reçus: 108, taux: 87.1, nouveaux: 98, date: '2025-11' },
  { mois: 'Déc 25', passages: 68, reçus: 57, taux: 83.8, nouveaux: 67, date: '2025-12' },
  { mois: 'Jan 26', passages: 143, reçus: 128, taux: 89.5, nouveaux: 142, date: '2026-01' },
  { mois: 'Fév 26', passages: 178, reçus: 156, taux: 87.6, nouveaux: 187, date: '2026-02' },
  { mois: 'Mar 26', passages: 214, reçus: 192, taux: 89.7, nouveaux: 213, date: '2026-03' },
  { mois: 'Avr 26', passages: 233, reçus: 208, taux: 89.3, nouveaux: 198, date: '2026-04' },
];

const boutOutcomeBreakdown = [
  { name: 'Points', value: 58, color: '#3b82f6' },
  { name: 'Pénalités', value: 22, color: '#f97316' },
  { name: 'Abandon', value: 9, color: '#ef4444' },
  { name: 'Supériorité', value: 7, color: '#8b5cf6' },
  { name: 'Autre', value: 4, color: '#94a3b8' },
];

const avgScoreByCategory = [
  { cat: 'U12', kyorugi: 14.2, poomsae: 7.4 },
  { cat: 'U14', kyorugi: 18.7, poomsae: 7.8 },
  { cat: 'U16', kyorugi: 22.4, poomsae: 8.1 },
  { cat: 'U18', kyorugi: 26.1, poomsae: 8.3 },
  { cat: 'Senior', kyorugi: 31.8, poomsae: 8.6 },
  { cat: 'Vétéran', kyorugi: 19.3, poomsae: 8.0 },
];

const beltDistribution = [
  { belt: 'Blanche', color: '#e2e8f0', athletes: 1840, pct: 38.2 },
  { belt: 'Jaune', color: '#fde047', athletes: 1420, pct: 29.5 },
  { belt: 'Orange', color: '#fb923c', athletes: 1180, pct: 24.5 },
  { belt: 'Verte', color: '#4ade80', athletes: 980, pct: 20.4 },
  { belt: 'Bleue', color: '#60a5fa', athletes: 760, pct: 15.8 },
  { belt: 'Rouge', color: '#f87171', athletes: 540, pct: 11.2 },
  { belt: 'Noire', color: '#1e293b', athletes: 320, pct: 6.6 },
];

const athleteRetentionData = [
  { annee: '2022', inscrits: 3240, reinscrits: 2680, taux: 82.7 },
  { annee: '2023', inscrits: 3680, reinscrits: 3124, taux: 84.9 },
  { annee: '2024', inscrits: 4180, reinscrits: 3612, taux: 86.4 },
  { annee: '2025', inscrits: 4500, reinscrits: 3960, taux: 88.0 },
  { annee: '2026', inscrits: 4812, reinscrits: 4320, taux: 89.8 },
];

const regionalData = [
  { region: 'Grand Tunis', clubs: 38, athletes: 1248, medals: 312, bouts: 2847, score: 96, color: '#f59e0b', intensity: 1.0 },
  { region: 'Sfax', clubs: 22, athletes: 724, medals: 187, bouts: 1642, score: 88, color: '#3b82f6', intensity: 0.82 },
  { region: 'Sousse', clubs: 18, athletes: 612, medals: 148, bouts: 1384, score: 84, color: '#8b5cf6', intensity: 0.74 },
  { region: 'Bizerte / Nord', clubs: 14, athletes: 487, medals: 112, bouts: 1087, score: 79, color: '#10b981', intensity: 0.65 },
  { region: 'Cap Bon / Nabeul', clubs: 12, athletes: 398, medals: 89, bouts: 876, score: 74, color: '#f97316', intensity: 0.58 },
  { region: 'Centre / Monastir', clubs: 16, athletes: 521, medals: 124, bouts: 1142, score: 81, color: '#ec4899', intensity: 0.70 },
  { region: 'Sud-Ouest / Gafsa', clubs: 10, athletes: 312, medals: 64, bouts: 687, score: 68, color: '#06b6d4', intensity: 0.50 },
  { region: 'Sud / Gabès', clubs: 8, athletes: 248, medals: 48, bouts: 542, score: 62, color: '#84cc16', intensity: 0.42 },
  { region: 'Nord-Ouest / Béja', clubs: 6, athletes: 187, medals: 34, bouts: 412, score: 56, color: '#a78bfa', intensity: 0.35 },
  { region: 'Kef / Siliana', clubs: 4, athletes: 75, medals: 14, bouts: 228, score: 44, color: '#94a3b8', intensity: 0.22 },
];

const radarMetrics = [
  { metric: 'Participation', A: 89, B: 72, fullMark: 100 },
  { metric: 'Médailles', A: 84, B: 68, fullMark: 100 },
  { metric: 'Rétention', A: 91, B: 74, fullMark: 100 },
  { metric: 'Progression', A: 87, B: 71, fullMark: 100 },
  { metric: 'Engagement', A: 93, B: 78, fullMark: 100 },
  { metric: 'Clubs Actifs', A: 88, B: 65, fullMark: 100 },
];

const kpiCards = [
  { label: 'Compétitions Actives', value: '22', sub: 'saison 2025-26', trend: 'up', delta: '+4 vs S-1', icon: Trophy, color: '#f59e0b', bg: 'from-amber-500/10 to-amber-600/5', border: 'border-amber-500/20' },
  { label: 'Athlètes Licenciés', value: '4 812', sub: 'toutes catégories', trend: 'up', delta: '+312 (+6.9%)', icon: Users, color: '#3b82f6', bg: 'from-blue-500/10 to-blue-600/5', border: 'border-blue-500/20' },
  { label: 'Bouts Disputés', value: '9 347', sub: 'cumul saison', trend: 'up', delta: '+1 204 vs S-1', icon: Zap, color: '#8b5cf6', bg: 'from-violet-500/10 to-violet-600/5', border: 'border-violet-500/20' },
  { label: 'Taux de Participation', value: '89.4%', sub: 'présents / inscrits', trend: 'up', delta: '+2.1 pts', icon: Target, color: '#10b981', bg: 'from-emerald-500/10 to-emerald-600/5', border: 'border-emerald-500/20' },
  { label: 'Clubs Actifs', value: '148', sub: 'sur 162 affiliés', trend: 'neutral', delta: '91.4% actifs', icon: Shield, color: '#f97316', bg: 'from-orange-500/10 to-orange-600/5', border: 'border-orange-500/20' },
  { label: 'Médailles Décernées', value: '2 184', sub: 'or / argent / bronze', trend: 'up', delta: '+287 vs S-1', icon: Medal, color: '#ec4899', bg: 'from-pink-500/10 to-pink-600/5', border: 'border-pink-500/20' },
];

// ─── Drill-down data ──────────────────────────────────────────────────────────

const DRILL_ATHLETES: DrillDownAthlete[] = [
  {
    rank: 1, name: 'Yassine Trabelsi', club: 'Étoile Tunis', cat: 'Senior -80kg',
    medals: 8, gold: 5, silver: 2, bronze: 1, winRate: 91.2, bouts: 34, competitions: 6,
    trend: 'up', discipline: 'Kyorugi', region: 'Grand Tunis',
    monthlyPerf: [
      { mois: 'Oct 25', wins: 4, losses: 0 }, { mois: 'Nov 25', wins: 6, losses: 1 },
      { mois: 'Jan 26', wins: 7, losses: 0 }, { mois: 'Fév 26', wins: 8, losses: 1 },
      { mois: 'Mar 26', wins: 6, losses: 1 }, { mois: 'Avr 26', wins: 3, losses: 0 },
    ],
  },
  {
    rank: 2, name: 'Amira Belhaj', club: 'Académie Sfax', cat: 'Senior -57kg',
    medals: 7, gold: 4, silver: 2, bronze: 1, winRate: 88.4, bouts: 29, competitions: 5,
    trend: 'up', discipline: 'Kyorugi', region: 'Sfax',
    monthlyPerf: [
      { mois: 'Oct 25', wins: 3, losses: 1 }, { mois: 'Nov 25', wins: 5, losses: 0 },
      { mois: 'Jan 26', wins: 6, losses: 1 }, { mois: 'Fév 26', wins: 7, losses: 1 },
      { mois: 'Mar 26', wins: 5, losses: 0 }, { mois: 'Avr 26', wins: 3, losses: 1 },
    ],
  },
  {
    rank: 3, name: 'Karim Mansouri', club: 'Sousse Champions', cat: 'U18 -73kg',
    medals: 6, gold: 3, silver: 2, bronze: 1, winRate: 85.7, bouts: 28, competitions: 5,
    trend: 'neutral', discipline: 'Kyorugi', region: 'Sousse',
    monthlyPerf: [
      { mois: 'Oct 25', wins: 3, losses: 1 }, { mois: 'Nov 25', wins: 4, losses: 1 },
      { mois: 'Jan 26', wins: 5, losses: 1 }, { mois: 'Fév 26', wins: 6, losses: 1 },
      { mois: 'Mar 26', wins: 5, losses: 1 }, { mois: 'Avr 26', wins: 5, losses: 1 },
    ],
  },
  {
    rank: 4, name: 'Sana Khelifi', club: 'Bizerte Elite', cat: 'Senior -49kg',
    medals: 6, gold: 3, silver: 2, bronze: 1, winRate: 84.1, bouts: 27, competitions: 5,
    trend: 'up', discipline: 'Kyorugi', region: 'Bizerte / Nord',
    monthlyPerf: [
      { mois: 'Oct 25', wins: 2, losses: 0 }, { mois: 'Nov 25', wins: 4, losses: 1 },
      { mois: 'Jan 26', wins: 5, losses: 1 }, { mois: 'Fév 26', wins: 6, losses: 1 },
      { mois: 'Mar 26', wins: 5, losses: 1 }, { mois: 'Avr 26', wins: 5, losses: 1 },
    ],
  },
  {
    rank: 5, name: 'Mehdi Chaabane', club: 'Monastir TKD', cat: 'U18 -63kg',
    medals: 5, gold: 2, silver: 2, bronze: 1, winRate: 82.9, bouts: 24, competitions: 4,
    trend: 'down', discipline: 'Kyorugi', region: 'Centre / Monastir',
    monthlyPerf: [
      { mois: 'Oct 25', wins: 3, losses: 0 }, { mois: 'Nov 25', wins: 4, losses: 1 },
      { mois: 'Jan 26', wins: 4, losses: 1 }, { mois: 'Fév 26', wins: 5, losses: 2 },
      { mois: 'Mar 26', wins: 4, losses: 2 }, { mois: 'Avr 26', wins: 4, losses: 2 },
    ],
  },
  {
    rank: 6, name: 'Leila Hamdi', club: 'Nabeul TKD', cat: 'U16 -44kg',
    medals: 5, gold: 2, silver: 2, bronze: 1, winRate: 80.0, bouts: 20, competitions: 4,
    trend: 'up', discipline: 'Poomsae', region: 'Cap Bon / Nabeul',
    monthlyPerf: [
      { mois: 'Oct 25', wins: 2, losses: 1 }, { mois: 'Nov 25', wins: 3, losses: 0 },
      { mois: 'Jan 26', wins: 4, losses: 1 }, { mois: 'Fév 26', wins: 4, losses: 1 },
      { mois: 'Mar 26', wins: 4, losses: 1 }, { mois: 'Avr 26', wins: 3, losses: 0 },
    ],
  },
  {
    rank: 7, name: 'Amine Bouaziz', club: 'Gafsa Sport', cat: 'Senior +80kg',
    medals: 4, gold: 2, silver: 1, bronze: 1, winRate: 78.3, bouts: 23, competitions: 4,
    trend: 'neutral', discipline: 'Kyorugi', region: 'Sud-Ouest / Gafsa',
    monthlyPerf: [
      { mois: 'Oct 25', wins: 2, losses: 1 }, { mois: 'Nov 25', wins: 3, losses: 1 },
      { mois: 'Jan 26', wins: 3, losses: 1 }, { mois: 'Fév 26', wins: 4, losses: 1 },
      { mois: 'Mar 26', wins: 4, losses: 2 }, { mois: 'Avr 26', wins: 2, losses: 1 },
    ],
  },
  {
    rank: 8, name: 'Nour Jebali', club: 'Gabès Champions', cat: 'U14 -37kg',
    medals: 4, gold: 1, silver: 2, bronze: 1, winRate: 75.0, bouts: 16, competitions: 3,
    trend: 'up', discipline: 'Poomsae', region: 'Sud / Gabès',
    monthlyPerf: [
      { mois: 'Oct 25', wins: 1, losses: 1 }, { mois: 'Nov 25', wins: 2, losses: 0 },
      { mois: 'Jan 26', wins: 3, losses: 1 }, { mois: 'Fév 26', wins: 3, losses: 1 },
      { mois: 'Mar 26', wins: 3, losses: 1 }, { mois: 'Avr 26', wins: 0, losses: 0 },
    ],
  },
];

const DRILL_COMPETITIONS: DrillDownCompetition[] = [
  {
    id: 'c1', name: 'Championnat National Senior 2026', date: '2026-03-15', type: 'Kyorugi',
    athletes: 312, bouts: 487, medals: 96, participation: 94.2, status: 'Terminé', region: 'Grand Tunis',
    categories: [
      { name: 'Senior -58kg H', athletes: 24, bouts: 46 },
      { name: 'Senior -68kg H', athletes: 28, bouts: 54 },
      { name: 'Senior -80kg H', athletes: 22, bouts: 42 },
      { name: 'Senior -49kg F', athletes: 18, bouts: 34 },
      { name: 'Senior -57kg F', athletes: 20, bouts: 38 },
    ],
  },
  {
    id: 'c2', name: 'Open Poomsae Sfax 2026', date: '2026-02-08', type: 'Poomsae',
    athletes: 198, bouts: 312, medals: 60, participation: 91.4, status: 'Terminé', region: 'Sfax',
    categories: [
      { name: 'U14 Individuel', athletes: 42, bouts: 68 },
      { name: 'U16 Individuel', athletes: 38, bouts: 62 },
      { name: 'Senior Individuel', athletes: 56, bouts: 88 },
      { name: 'Paires Mixtes', athletes: 32, bouts: 52 },
      { name: 'Équipes', athletes: 30, bouts: 42 },
    ],
  },
  {
    id: 'c3', name: 'Coupe Régionale Sousse U18', date: '2026-01-20', type: 'Kyorugi',
    athletes: 156, bouts: 243, medals: 48, participation: 88.5, status: 'Terminé', region: 'Sousse',
    categories: [
      { name: 'U18 -55kg H', athletes: 20, bouts: 38 },
      { name: 'U18 -63kg H', athletes: 24, bouts: 46 },
      { name: 'U18 -73kg H', athletes: 18, bouts: 34 },
      { name: 'U18 -44kg F', athletes: 16, bouts: 30 },
      { name: 'U18 -52kg F', athletes: 14, bouts: 26 },
    ],
  },
  {
    id: 'c4', name: 'Grand Prix Cassé Tunis 2026', date: '2026-04-05', type: 'Cassé',
    athletes: 87, bouts: 134, medals: 27, participation: 96.6, status: 'Terminé', region: 'Grand Tunis',
    categories: [
      { name: 'Cassé Bois', athletes: 28, bouts: 44 },
      { name: 'Cassé Tuiles', athletes: 22, bouts: 34 },
      { name: 'Cassé Vitesse', athletes: 18, bouts: 28 },
      { name: 'Cassé Puissance', athletes: 19, bouts: 28 },
    ],
  },
  {
    id: 'c5', name: 'Championnat Jeunes Bizerte', date: '2025-11-12', type: 'Kyorugi',
    athletes: 224, bouts: 356, medals: 72, participation: 90.2, status: 'Terminé', region: 'Bizerte / Nord',
    categories: [
      { name: 'U12 -25kg', athletes: 32, bouts: 52 },
      { name: 'U12 -30kg', athletes: 28, bouts: 46 },
      { name: 'U14 -37kg', athletes: 36, bouts: 58 },
      { name: 'U14 -45kg', athletes: 30, bouts: 48 },
      { name: 'U16 -48kg', athletes: 26, bouts: 42 },
    ],
  },
];

// ─── Preset date ranges ───────────────────────────────────────────────────────

const DATE_PRESETS: DateRange[] = [
  { start: '2025-10', end: '2026-04', label: 'Toute la saison' },
  { start: '2026-01', end: '2026-04', label: 'T2 2026 (Jan–Avr)' },
  { start: '2025-10', end: '2025-12', label: 'T1 2025 (Oct–Déc)' },
  { start: '2026-03', end: '2026-04', label: '2 derniers mois' },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

const TrendIcon = ({ trend }: { trend: string }) => {
  if (trend === 'up') return <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />;
  if (trend === 'down') return <TrendingDown className="w-3.5 h-3.5 text-red-400" />;
  return <Minus className="w-3.5 h-3.5 text-slate-400" />;
};

const CustomTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 shadow-xl text-xs">
      <p className="text-slate-300 font-medium mb-1">{label}</p>
      {payload.map((p: any, i: number) => (
        <p key={i} style={{ color: p.color }} className="font-semibold">{p.name}: {p.value}</p>
      ))}
    </div>
  );
};

// ─── CSV Export ───────────────────────────────────────────────────────────────

function exportCSV(data: any[], filename: string, headers: string[], rowMapper: (row: any) => string[]) {
  const csvRows = [headers.join(','), ...data.map((row) => rowMapper(row).map((v) => `"${v}"`).join(','))];
  const blob = new Blob(['\uFEFF' + csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function exportAthletesCSV(athletes: DrillDownAthlete[]) {
  exportCSV(
    athletes,
    `classement_athletes_${new Date().toISOString().slice(0, 10)}.csv`,
    ['Rang', 'Nom', 'Club', 'Catégorie', 'Discipline', 'Région', 'Médailles', 'Or', 'Argent', 'Bronze', 'Win Rate (%)', 'Bouts', 'Compétitions'],
    (a) => [String(a.rank), a.name, a.club, a.cat, a.discipline, a.region, String(a.medals), String(a.gold), String(a.silver), String(a.bronze), String(a.winRate), String(a.bouts), String(a.competitions)],
  );
}

function exportCompetitionsCSV(competitions: DrillDownCompetition[]) {
  exportCSV(
    competitions,
    `metriques_competitions_${new Date().toISOString().slice(0, 10)}.csv`,
    ['Nom', 'Date', 'Type', 'Région', 'Athlètes', 'Bouts', 'Médailles', 'Participation (%)', 'Statut'],
    (c) => [c.name, c.date, c.type, c.region, String(c.athletes), String(c.bouts), String(c.medals), String(c.participation), c.status],
  );
}

function exportBoutsCSV(data: typeof ALL_MONTHS) {
  exportCSV(
    data,
    `bouts_mensuels_${new Date().toISOString().slice(0, 10)}.csv`,
    ['Mois', 'Kyorugi', 'Poomsae', 'Total', 'Durée Moy. (min)', 'Finishes'],
    (d) => [d.mois, String(d.kyorugi), String(d.poomsae), String(d.total), String(d.avgDuration), String(d.finishes)],
  );
}

// ─── PDF Export ───────────────────────────────────────────────────────────────

async function exportPDF(
  athletes: DrillDownAthlete[],
  competitions: DrillDownCompetition[],
  bouts: typeof ALL_MONTHS,
  dateLabel: string,
) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  let y = 0;

  const addPage = () => {
    doc.addPage();
    y = 20;
  };

  const checkY = (needed: number) => {
    if (y + needed > pageH - 20) addPage();
  };

  // Header
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageW, 40, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text('TKD365 Pro', 14, 14);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'normal');
  doc.text('Analytics Fédération — Rapport Officiel', 14, 23);
  doc.setFontSize(9);
  doc.setTextColor(148, 163, 184);
  doc.text(`Période: ${dateLabel}`, 14, 31);
  doc.text(`Généré le ${new Date().toLocaleDateString('fr-FR')} à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`, pageW - 14, 31, { align: 'right' });
  y = 50;

  // Section: Classement Athlètes
  doc.setTextColor(15, 23, 42);
  doc.setFillColor(245, 158, 11);
  doc.rect(14, y, pageW - 28, 8, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text('CLASSEMENT ATHLÈTES', 18, y + 5.5);
  y += 12;

  // Table header
  doc.setFillColor(30, 41, 59);
  doc.rect(14, y, pageW - 28, 7, 'F');
  doc.setTextColor(148, 163, 184);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  const athCols = [14, 22, 52, 82, 112, 130, 148, 162, 176, 190];
  const athHeaders = ['#', 'Athlète', 'Club', 'Catégorie', 'Disc.', 'Médailles', 'Or', 'Arg.', 'Bron.', 'Win%'];
  athHeaders.forEach((h, i) => doc.text(h, athCols[i], y + 5));
  y += 9;

  athletes.forEach((a, idx) => {
    checkY(7);
    if (idx % 2 === 0) { doc.setFillColor(248, 250, 252); doc.rect(14, y, pageW - 28, 6.5, 'F'); }
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    const vals = [String(a.rank), a.name.substring(0, 18), a.club.substring(0, 18), a.cat.substring(0, 14), a.discipline.substring(0, 8), String(a.medals), String(a.gold), String(a.silver), String(a.bronze), `${a.winRate}%`];
    vals.forEach((v, i) => doc.text(v, athCols[i], y + 4.5));
    y += 7;
  });

  y += 8;
  checkY(20);

  // Section: Métriques Compétitions
  doc.setFillColor(59, 130, 246);
  doc.rect(14, y, pageW - 28, 8, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text('MÉTRIQUES COMPÉTITIONS', 18, y + 5.5);
  y += 12;

  doc.setFillColor(30, 41, 59);
  doc.rect(14, y, pageW - 28, 7, 'F');
  doc.setTextColor(148, 163, 184);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  const compCols = [14, 60, 95, 115, 130, 145, 160, 175];
  const compHeaders = ['Compétition', 'Date', 'Type', 'Région', 'Athlètes', 'Bouts', 'Médailles', 'Partic.%'];
  compHeaders.forEach((h, i) => doc.text(h, compCols[i], y + 5));
  y += 9;

  competitions.forEach((c, idx) => {
    checkY(7);
    if (idx % 2 === 0) { doc.setFillColor(248, 250, 252); doc.rect(14, y, pageW - 28, 6.5, 'F'); }
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    const vals = [c.name.substring(0, 28), c.date, c.type, c.region.substring(0, 12), String(c.athletes), String(c.bouts), String(c.medals), `${c.participation}%`];
    vals.forEach((v, i) => doc.text(v, compCols[i], y + 4.5));
    y += 7;
  });

  y += 8;
  checkY(20);

  // Section: Bouts Mensuels
  doc.setFillColor(139, 92, 246);
  doc.rect(14, y, pageW - 28, 8, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text('BOUTS MENSUELS', 18, y + 5.5);
  y += 12;

  doc.setFillColor(30, 41, 59);
  doc.rect(14, y, pageW - 28, 7, 'F');
  doc.setTextColor(148, 163, 184);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  const boutCols = [14, 40, 70, 100, 130, 160];
  const boutHeaders = ['Mois', 'Kyorugi', 'Poomsae', 'Total', 'Durée Moy.', 'Finishes'];
  boutHeaders.forEach((h, i) => doc.text(h, boutCols[i], y + 5));
  y += 9;

  bouts.forEach((b, idx) => {
    checkY(7);
    if (idx % 2 === 0) { doc.setFillColor(248, 250, 252); doc.rect(14, y, pageW - 28, 6.5, 'F'); }
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    const vals = [b.mois, String(b.kyorugi), String(b.poomsae), String(b.total), `${b.avgDuration} min`, String(b.finishes)];
    vals.forEach((v, i) => doc.text(v, boutCols[i], y + 4.5));
    y += 7;
  });

  // Footer
  const totalPages = (doc as any).internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFillColor(248, 250, 252);
    doc.rect(0, pageH - 12, pageW, 12, 'F');
    doc.setTextColor(100, 116, 139);
    doc.setFontSize(7);
    doc.setFont('helvetica', 'normal');
    doc.text('TKD365 Pro — Document officiel généré automatiquement. Valide pour archives fédérales.', 14, pageH - 4);
    doc.text(`Page ${i} / ${totalPages}`, pageW - 14, pageH - 4, { align: 'right' });
  }

  doc.save(`analytics_federation_${new Date().toISOString().slice(0, 10)}.pdf`);
}

// ─── Tabs ─────────────────────────────────────────────────────────────────────

type Tab = 'kpis' | 'bouts' | 'progression' | 'regions' | 'rankings' | 'competitions';

const TABS: { id: Tab; label: string; icon: React.ElementType }[] = [
  { id: 'kpis', label: 'KPIs', icon: Trophy },
  { id: 'bouts', label: 'Bouts', icon: Zap },
  { id: 'progression', label: 'Progression', icon: TrendingUp },
  { id: 'regions', label: 'Régions', icon: MapPin },
  { id: 'rankings', label: 'Classements', icon: Award },
  { id: 'competitions', label: 'Compétitions', icon: BarChart2 },
];

// ─── Drill-down Modal ─────────────────────────────────────────────────────────

function AthleteDrillDown({ athlete, onClose }: { athlete: DrillDownAthlete; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500/20 to-amber-600/10 border border-amber-500/30 flex items-center justify-center">
              <span className="text-amber-400 font-black text-sm">#{athlete.rank}</span>
            </div>
            <div>
              <h2 className="text-base font-bold text-white">{athlete.name}</h2>
              <p className="text-xs text-slate-400">{athlete.club} · {athlete.cat} · {athlete.discipline}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* KPI row */}
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: 'Médailles', value: athlete.medals, sub: `${athlete.gold}🥇 ${athlete.silver}🥈 ${athlete.bronze}🥉`, color: '#f59e0b' },
              { label: 'Win Rate', value: `${athlete.winRate}%`, sub: `${athlete.bouts} bouts disputés`, color: '#10b981' },
              { label: 'Compétitions', value: athlete.competitions, sub: `Région: ${athlete.region}`, color: '#3b82f6' },
            ].map((k) => (
              <div key={k.label} className="bg-slate-800/60 rounded-xl p-3 border border-slate-700/50">
                <p className="text-xs text-slate-400 mb-1">{k.label}</p>
                <p className="text-xl font-black" style={{ color: k.color }}>{k.value}</p>
                <p className="text-xs text-slate-500 mt-0.5">{k.sub}</p>
              </div>
            ))}
          </div>

          {/* Monthly performance chart */}
          <div className="bg-slate-800/40 rounded-xl p-4 border border-slate-700/50">
            <h3 className="text-xs font-semibold text-slate-300 mb-3 flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-violet-400" />
              Performance mensuelle — Victoires vs Défaites
            </h3>
            <ResponsiveContainer width="100%" height={160}>
              <BarChart data={athlete.monthlyPerf} barGap={2}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="mois" tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} />
                <Tooltip content={<CustomTooltip />} />
                <Bar dataKey="wins" name="Victoires" fill="#10b981" radius={[3, 3, 0, 0]} />
                <Bar dataKey="losses" name="Défaites" fill="#ef4444" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Medal breakdown */}
          <div className="bg-slate-800/40 rounded-xl p-4 border border-slate-700/50">
            <h3 className="text-xs font-semibold text-slate-300 mb-3 flex items-center gap-1.5">
              <Medal className="w-3.5 h-3.5 text-amber-400" />
              Répartition des médailles
            </h3>
            <div className="grid grid-cols-3 gap-3">
              {[
                { label: 'Or', count: athlete.gold, color: '#f59e0b', emoji: '🥇' },
                { label: 'Argent', count: athlete.silver, color: '#94a3b8', emoji: '🥈' },
                { label: 'Bronze', count: athlete.bronze, color: '#f97316', emoji: '🥉' },
              ].map((m) => (
                <div key={m.label} className="text-center bg-slate-900/60 rounded-xl p-3 border border-slate-700/30">
                  <div className="text-2xl mb-1">{m.emoji}</div>
                  <div className="text-xl font-black" style={{ color: m.color }}>{m.count}</div>
                  <div className="text-xs text-slate-400">{m.label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function CompetitionDrillDown({ competition, onClose }: { competition: DrillDownCompetition; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl">
        <div className="flex items-center justify-between p-5 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500/20 to-blue-600/10 border border-blue-500/30 flex items-center justify-center">
              <Trophy className="w-5 h-5 text-blue-400" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">{competition.name}</h2>
              <p className="text-xs text-slate-400">{competition.date} · {competition.type} · {competition.region}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* KPI row */}
          <div className="grid grid-cols-4 gap-3">
            {[
              { label: 'Athlètes', value: competition.athletes, color: '#3b82f6' },
              { label: 'Bouts', value: competition.bouts, color: '#8b5cf6' },
              { label: 'Médailles', value: competition.medals, color: '#f59e0b' },
              { label: 'Participation', value: `${competition.participation}%`, color: '#10b981' },
            ].map((k) => (
              <div key={k.label} className="bg-slate-800/60 rounded-xl p-3 border border-slate-700/50 text-center">
                <p className="text-xs text-slate-400 mb-1">{k.label}</p>
                <p className="text-xl font-black" style={{ color: k.color }}>{k.value}</p>
              </div>
            ))}
          </div>

          {/* Categories breakdown */}
          <div className="bg-slate-800/40 rounded-xl p-4 border border-slate-700/50">
            <h3 className="text-xs font-semibold text-slate-300 mb-3 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-emerald-400" />
              Répartition par catégorie
            </h3>
            <ResponsiveContainer width="100%" height={180}>
              <BarChart data={competition.categories} layout="vertical" barGap={2}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                <XAxis type="number" tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis dataKey="name" type="category" tick={{ fill: '#94a3b8', fontSize: 9 }} axisLine={false} tickLine={false} width={100} />
                <Tooltip content={<CustomTooltip />} />
                <Bar dataKey="athletes" name="Athlètes" fill="#3b82f6" radius={[0, 3, 3, 0]} />
                <Bar dataKey="bouts" name="Bouts" fill="#8b5cf6" radius={[0, 3, 3, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Category table */}
          <div className="bg-slate-800/40 rounded-xl p-4 border border-slate-700/50">
            <h3 className="text-xs font-semibold text-slate-300 mb-3">Détail par catégorie</h3>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-700">
                  <th className="text-left text-slate-500 font-medium py-1.5 px-2">Catégorie</th>
                  <th className="text-right text-slate-500 font-medium py-1.5 px-2">Athlètes</th>
                  <th className="text-right text-slate-500 font-medium py-1.5 px-2">Bouts</th>
                  <th className="text-right text-slate-500 font-medium py-1.5 px-2">Moy. bouts/athlète</th>
                </tr>
              </thead>
              <tbody>
                {competition.categories.map((cat) => (
                  <tr key={cat.name} className="border-b border-slate-800/50">
                    <td className="py-2 px-2 text-slate-300">{cat.name}</td>
                    <td className="py-2 px-2 text-right text-blue-400 font-semibold">{cat.athletes}</td>
                    <td className="py-2 px-2 text-right text-violet-400 font-semibold">{cat.bouts}</td>
                    <td className="py-2 px-2 text-right text-slate-400">{(cat.bouts / cat.athletes).toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function FederationAnalyticsPage() {
  const [activeTab, setActiveTab] = useState<Tab>('kpis');
  const [mounted, setMounted] = useState(false);

  // Date range
  const [dateRange, setDateRange] = useState<DateRange>(DATE_PRESETS[0]);
  const [customStart, setCustomStart] = useState('2025-10');
  const [customEnd, setCustomEnd] = useState('2026-04');
  const [showDatePicker, setShowDatePicker] = useState(false);

  // Export state
  const [exporting, setExporting] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);

  // Drill-down state
  const [drillAthlete, setDrillAthlete] = useState<DrillDownAthlete | null>(null);
  const [drillCompetition, setDrillCompetition] = useState<DrillDownCompetition | null>(null);

  // Filters for rankings tab
  const [rankFilter, setRankFilter] = useState<{ discipline: string; region: string; search: string }>({
    discipline: 'Tous', region: 'Toutes', search: '',
  });

  // Filters for competitions tab
  const [compFilter, setCompFilter] = useState<{ type: string; region: string; search: string }>({
    type: 'Tous', region: 'Toutes', search: '',
  });

  useEffect(() => { setMounted(true); }, []);

  // Filter data by date range
  const filteredBouts = useMemo(() => {
    return ALL_MONTHS.filter((d) => d.date >= dateRange.start && d.date <= dateRange.end);
  }, [dateRange]);

  const filteredProgression = useMemo(() => {
    return ALL_PROGRESSION.filter((d) => d.date >= dateRange.start && d.date <= dateRange.end);
  }, [dateRange]);

  // Derived KPIs from filtered data
  const filteredKPIs = useMemo(() => {
    const totalBouts = filteredBouts.reduce((s, d) => s + d.total, 0);
    const totalKyorugi = filteredBouts.reduce((s, d) => s + d.kyorugi, 0);
    const totalPoomsae = filteredBouts.reduce((s, d) => s + d.poomsae, 0);
    const avgDuration = filteredBouts.length > 0
      ? (filteredBouts.reduce((s, d) => s + d.avgDuration, 0) / filteredBouts.length).toFixed(1)
      : '0';
    const totalPassages = filteredProgression.reduce((s, d) => s + d.passages, 0);
    const totalNouveaux = filteredProgression.reduce((s, d) => s + d.nouveaux, 0);
    return { totalBouts, totalKyorugi, totalPoomsae, avgDuration, totalPassages, totalNouveaux };
  }, [filteredBouts, filteredProgression]);

  // Filtered athletes
  const filteredAthletes = useMemo(() => {
    return DRILL_ATHLETES.filter((a) => {
      if (rankFilter.discipline !== 'Tous' && a.discipline !== rankFilter.discipline) return false;
      if (rankFilter.region !== 'Toutes' && a.region !== rankFilter.region) return false;
      if (rankFilter.search && !a.name.toLowerCase().includes(rankFilter.search.toLowerCase()) && !a.club.toLowerCase().includes(rankFilter.search.toLowerCase())) return false;
      return true;
    });
  }, [rankFilter]);

  // Filtered competitions
  const filteredCompetitions = useMemo(() => {
    return DRILL_COMPETITIONS.filter((c) => {
      if (compFilter.type !== 'Tous' && c.type !== compFilter.type) return false;
      if (compFilter.region !== 'Toutes' && c.region !== compFilter.region) return false;
      if (compFilter.search && !c.name.toLowerCase().includes(compFilter.search.toLowerCase())) return false;
      return true;
    });
  }, [compFilter]);

  const handleApplyCustomDate = useCallback(() => {
    setDateRange({ start: customStart, end: customEnd, label: `${customStart} → ${customEnd}` });
    setShowDatePicker(false);
  }, [customStart, customEnd]);

  const handleExportPDF = useCallback(async () => {
    setExporting(true);
    setShowExportMenu(false);
    try {
      await exportPDF(filteredAthletes, filteredCompetitions, filteredBouts, dateRange.label);
    } finally {
      setExporting(false);
    }
  }, [filteredAthletes, filteredCompetitions, filteredBouts, dateRange.label]);

  const handleExportCSV = useCallback((type: 'athletes' | 'competitions' | 'bouts') => {
    setShowExportMenu(false);
    if (type === 'athletes') exportAthletesCSV(filteredAthletes);
    else if (type === 'competitions') exportCompetitionsCSV(filteredCompetitions);
    else exportBoutsCSV(filteredBouts);
  }, [filteredAthletes, filteredCompetitions, filteredBouts]);

  if (!mounted) return null;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <TopBar />

      {/* Header */}
      <div className="border-b border-slate-800 bg-slate-900/60 backdrop-blur-sm sticky top-0 z-20">
        <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 py-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center shadow-lg shadow-amber-500/20">
                <BarChart2 className="w-5 h-5 text-white" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-white tracking-tight">Analytics Fédération</h1>
                <p className="text-xs text-slate-400">Tableau de bord analytique — Saison 2025-26</p>
              </div>
            </div>

            {/* Controls */}
            <div className="flex items-center gap-2 flex-wrap">
              {/* Date range picker */}
              <div className="relative">
                <button
                  onClick={() => { setShowDatePicker((v) => !v); setShowExportMenu(false); }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs text-slate-300 hover:border-amber-500/50 hover:text-amber-300 transition-all"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  {dateRange.label}
                  <ChevronDown className="w-3 h-3" />
                </button>

                {showDatePicker && (
                  <div className="absolute right-0 top-full mt-2 w-72 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl z-30 p-4">
                    <p className="text-xs font-semibold text-slate-300 mb-3 flex items-center gap-1.5">
                      <Filter className="w-3.5 h-3.5 text-amber-400" />
                      Filtrer par période
                    </p>
                    <div className="space-y-1.5 mb-4">
                      {DATE_PRESETS.map((preset) => (
                        <button
                          key={preset.label}
                          onClick={() => { setDateRange(preset); setShowDatePicker(false); }}
                          className={`w-full text-left px-3 py-2 rounded-lg text-xs transition-all ${
                            dateRange.label === preset.label
                              ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30' :'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                          }`}
                        >
                          {preset.label}
                          <span className="text-slate-600 ml-2">{preset.start} → {preset.end}</span>
                        </button>
                      ))}
                    </div>
                    <div className="border-t border-slate-800 pt-3">
                      <p className="text-xs text-slate-500 mb-2">Période personnalisée (YYYY-MM)</p>
                      <div className="flex gap-2 items-center mb-2">
                        <input
                          type="month"
                          value={customStart}
                          onChange={(e) => setCustomStart(e.target.value)}
                          className="flex-1 bg-slate-800 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-slate-300 focus:outline-none focus:border-amber-500/50"
                        />
                        <span className="text-slate-600 text-xs">→</span>
                        <input
                          type="month"
                          value={customEnd}
                          onChange={(e) => setCustomEnd(e.target.value)}
                          className="flex-1 bg-slate-800 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-slate-300 focus:outline-none focus:border-amber-500/50"
                        />
                      </div>
                      <button
                        onClick={handleApplyCustomDate}
                        className="w-full py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-400 text-xs font-medium hover:bg-amber-500/25 transition-colors"
                      >
                        Appliquer
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Export button */}
              <div className="relative">
                <button
                  onClick={() => { setShowExportMenu((v) => !v); setShowDatePicker(false); }}
                  disabled={exporting}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-medium hover:bg-emerald-500/20 transition-all disabled:opacity-50"
                >
                  {exporting ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                  Exporter
                  <ChevronDown className="w-3 h-3" />
                </button>

                {showExportMenu && (
                  <div className="absolute right-0 top-full mt-2 w-56 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl z-30 overflow-hidden">
                    <div className="p-2">
                      <p className="text-xs text-slate-500 px-2 py-1 font-medium">PDF</p>
                      <button
                        onClick={handleExportPDF}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
                      >
                        <FileText className="w-3.5 h-3.5 text-red-400" />
                        Rapport complet PDF
                      </button>
                    </div>
                    <div className="border-t border-slate-800 p-2">
                      <p className="text-xs text-slate-500 px-2 py-1 font-medium">CSV</p>
                      <button
                        onClick={() => handleExportCSV('athletes')}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
                      >
                        <Table2 className="w-3.5 h-3.5 text-emerald-400" />
                        Classement athlètes CSV
                      </button>
                      <button
                        onClick={() => handleExportCSV('competitions')}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
                      >
                        <Table2 className="w-3.5 h-3.5 text-emerald-400" />
                        Métriques compétitions CSV
                      </button>
                      <button
                        onClick={() => handleExportCSV('bouts')}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
                      >
                        <Table2 className="w-3.5 h-3.5 text-emerald-400" />
                        Bouts mensuels CSV
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                En direct
              </span>
            </div>
          </div>

          {/* Active period badge */}
          <div className="flex items-center gap-2 mt-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400 text-xs">
              <Calendar className="w-3 h-3" />
              Période active: <strong>{dateRange.label}</strong>
              {filteredBouts.length < ALL_MONTHS.length && (
                <span className="text-amber-500/70">({filteredBouts.length}/{ALL_MONTHS.length} mois)</span>
              )}
            </span>
          </div>

          {/* Tabs */}
          <div className="flex gap-1 mt-3 overflow-x-auto pb-0.5">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap ${
                    activeTab === tab.id
                      ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30' :'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Click outside to close dropdowns */}
      {(showDatePicker || showExportMenu) && (
        <div className="fixed inset-0 z-10" onClick={() => { setShowDatePicker(false); setShowExportMenu(false); }} />
      )}

      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 py-6 space-y-6">

        {/* ── TAB: KPIs ── */}
        {activeTab === 'kpis' && (
          <>
            {/* Dynamic KPI summary from filtered data */}
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
              {[
                { label: 'Bouts (période)', value: filteredKPIs.totalBouts.toLocaleString(), sub: dateRange.label, trend: 'up', delta: `${filteredBouts.length} mois`, icon: Zap, color: '#8b5cf6', bg: 'from-violet-500/10 to-violet-600/5', border: 'border-violet-500/20' },
                { label: 'Kyorugi', value: filteredKPIs.totalKyorugi.toLocaleString(), sub: 'bouts disputés', trend: 'up', delta: `${Math.round(filteredKPIs.totalKyorugi / (filteredKPIs.totalBouts || 1) * 100)}%`, icon: Target, color: '#3b82f6', bg: 'from-blue-500/10 to-blue-600/5', border: 'border-blue-500/20' },
                { label: 'Poomsae', value: filteredKPIs.totalPoomsae.toLocaleString(), sub: 'bouts disputés', trend: 'up', delta: `${Math.round(filteredKPIs.totalPoomsae / (filteredKPIs.totalBouts || 1) * 100)}%`, icon: Activity, color: '#f59e0b', bg: 'from-amber-500/10 to-amber-600/5', border: 'border-amber-500/20' },
                { label: 'Durée Moy.', value: `${filteredKPIs.avgDuration} min`, sub: 'par bout', trend: 'neutral', delta: 'moy. période', icon: Trophy, color: '#10b981', bg: 'from-emerald-500/10 to-emerald-600/5', border: 'border-emerald-500/20' },
                { label: 'Passages Grade', value: filteredKPIs.totalPassages.toLocaleString(), sub: 'période sélectionnée', trend: 'up', delta: 'cumulé', icon: Star, color: '#f97316', bg: 'from-orange-500/10 to-orange-600/5', border: 'border-orange-500/20' },
                { label: 'Nouveaux Licenciés', value: filteredKPIs.totalNouveaux.toLocaleString(), sub: 'période sélectionnée', trend: 'up', delta: 'cumulé', icon: Users, color: '#ec4899', bg: 'from-pink-500/10 to-pink-600/5', border: 'border-pink-500/20' },
              ].map((kpi) => {
                const Icon = kpi.icon;
                return (
                  <div key={kpi.label} className={`bg-gradient-to-br ${kpi.bg} border ${kpi.border} rounded-xl p-4 flex flex-col gap-2`}>
                    <div className="flex items-center justify-between">
                      <Icon className="w-4 h-4" style={{ color: kpi.color }} />
                      <span className={`text-xs font-medium flex items-center gap-0.5 ${kpi.trend === 'up' ? 'text-emerald-400' : 'text-slate-400'}`}>
                        {kpi.trend === 'up' && <ChevronUp className="w-3 h-3" />}
                        {kpi.delta}
                      </span>
                    </div>
                    <div>
                      <p className="text-xl font-bold text-white leading-none">{kpi.value}</p>
                      <p className="text-xs text-slate-400 mt-0.5">{kpi.label}</p>
                      <p className="text-xs text-slate-500">{kpi.sub}</p>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Static KPI cards */}
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
              {kpiCards.map((kpi) => {
                const Icon = kpi.icon;
                return (
                  <div key={kpi.label} className={`bg-gradient-to-br ${kpi.bg} border ${kpi.border} rounded-xl p-4 flex flex-col gap-2`}>
                    <div className="flex items-center justify-between">
                      <Icon className="w-4 h-4" style={{ color: kpi.color }} />
                      <span className={`text-xs font-medium flex items-center gap-0.5 ${kpi.trend === 'up' ? 'text-emerald-400' : kpi.trend === 'down' ? 'text-red-400' : 'text-slate-400'}`}>
                        {kpi.trend === 'up' ? <ChevronUp className="w-3 h-3" /> : kpi.trend === 'down' ? <ChevronDown className="w-3 h-3" /> : null}
                        {kpi.delta}
                      </span>
                    </div>
                    <div>
                      <p className="text-xl font-bold text-white leading-none">{kpi.value}</p>
                      <p className="text-xs text-slate-400 mt-0.5">{kpi.label}</p>
                      <p className="text-xs text-slate-500">{kpi.sub}</p>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Charts row */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-white mb-1 flex items-center gap-2">
                  <Activity className="w-4 h-4 text-amber-400" />
                  Bouts disputés par mois
                </h3>
                <p className="text-xs text-slate-500 mb-4">Période: {dateRange.label}</p>
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={filteredBouts} barGap={2}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="mois" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip content={<CustomTooltip />} />
                    <Bar dataKey="kyorugi" name="Kyorugi" fill="#3b82f6" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="poomsae" name="Poomsae" fill="#8b5cf6" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                  <Target className="w-4 h-4 text-violet-400" />
                  Résultats des bouts
                </h3>
                <ResponsiveContainer width="100%" height={160}>
                  <PieChart>
                    <Pie data={boutOutcomeBreakdown} cx="50%" cy="50%" innerRadius={45} outerRadius={70} paddingAngle={3} dataKey="value">
                      {boutOutcomeBreakdown.map((entry, i) => (
                        <Cell key={i} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v: any) => `${v}%`} contentStyle={{ background: '#1e293b', border: '1px solid #334155', borderRadius: 8, fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="grid grid-cols-2 gap-1 mt-2">
                  {boutOutcomeBreakdown.map((item) => (
                    <div key={item.name} className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: item.color }} />
                      <span className="text-xs text-slate-400">{item.name}</span>
                      <span className="text-xs font-semibold text-white ml-auto">{item.value}%</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Score moyen + Radar */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                  <Star className="w-4 h-4 text-amber-400" />
                  Score moyen par catégorie d'âge
                </h3>
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={avgScoreByCategory} layout="vertical" barGap={3}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                    <XAxis type="number" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis dataKey="cat" type="category" tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} width={50} />
                    <Tooltip content={<CustomTooltip />} />
                    <Bar dataKey="kyorugi" name="Kyorugi" fill="#3b82f6" radius={[0, 3, 3, 0]} />
                    <Bar dataKey="poomsae" name="Poomsae" fill="#8b5cf6" radius={[0, 3, 3, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-emerald-400" />
                  Radar de performance fédérale
                </h3>
                <ResponsiveContainer width="100%" height={200}>
                  <RadarChart data={radarMetrics}>
                    <PolarGrid stroke="#1e293b" />
                    <PolarAngleAxis dataKey="metric" tick={{ fill: '#64748b', fontSize: 10 }} />
                    <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fill: '#475569', fontSize: 9 }} />
                    <Radar name="2025-26" dataKey="A" stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.2} />
                    <Radar name="2024-25" dataKey="B" stroke="#3b82f6" fill="#3b82f6" fillOpacity={0.15} />
                    <Legend wrapperStyle={{ fontSize: 11, color: '#94a3b8' }} />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </>
        )}

        {/* ── TAB: BOUTS ── */}
        {activeTab === 'bouts' && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[
                { label: 'Total Bouts', value: filteredKPIs.totalBouts.toLocaleString(), icon: Zap, color: '#8b5cf6', delta: dateRange.label },
                { label: 'Durée Moy. Bout', value: `${filteredKPIs.avgDuration} min`, icon: Activity, color: '#3b82f6', delta: 'moy. période' },
                { label: 'Finishes Directes', value: filteredBouts.reduce((s, d) => s + d.finishes, 0).toString(), icon: Target, color: '#f59e0b', delta: `${filteredBouts.length} mois` },
                { label: 'Taux Complétion', value: '96.2%', icon: Trophy, color: '#10b981', delta: '+1.1 pts' },
              ].map((c) => {
                const Icon = c.icon;
                return (
                  <div key={c.label} className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                    <div className="flex items-center gap-2 mb-2">
                      <Icon className="w-4 h-4" style={{ color: c.color }} />
                      <span className="text-xs text-slate-400">{c.label}</span>
                    </div>
                    <p className="text-2xl font-bold text-white">{c.value}</p>
                    <p className="text-xs text-emerald-400 mt-0.5">{c.delta}</p>
                  </div>
                );
              })}
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-white mb-1 flex items-center gap-2">
                <Activity className="w-4 h-4 text-violet-400" />
                Évolution mensuelle des bouts — Kyorugi vs Poomsae
              </h3>
              <p className="text-xs text-slate-500 mb-4">Période: {dateRange.label}</p>
              <ResponsiveContainer width="100%" height={260}>
                <AreaChart data={filteredBouts}>
                  <defs>
                    <linearGradient id="kyorugiGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="poomsaeGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="mois" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip content={<CustomTooltip />} />
                  <Area type="monotone" dataKey="kyorugi" name="Kyorugi" stroke="#3b82f6" fill="url(#kyorugiGrad)" strokeWidth={2} />
                  <Area type="monotone" dataKey="poomsae" name="Poomsae" stroke="#8b5cf6" fill="url(#poomsaeGrad)" strokeWidth={2} />
                  <Legend wrapperStyle={{ fontSize: 11, color: '#94a3b8' }} />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                  <Zap className="w-4 h-4 text-amber-400" />
                  Finishes directes par mois
                </h3>
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={filteredBouts}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="mois" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip content={<CustomTooltip />} />
                    <Bar dataKey="finishes" name="Finishes" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                  <Activity className="w-4 h-4 text-blue-400" />
                  Durée moyenne des bouts (min)
                </h3>
                <ResponsiveContainer width="100%" height={200}>
                  <LineChart data={filteredBouts}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="mois" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis domain={[3.5, 5.5]} tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip content={<CustomTooltip />} />
                    <Line type="monotone" dataKey="avgDuration" name="Durée moy." stroke="#3b82f6" strokeWidth={2.5} dot={{ fill: '#3b82f6', r: 4 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                <Target className="w-4 h-4 text-emerald-400" />
                Répartition des issues de bouts
              </h3>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                {boutOutcomeBreakdown.map((item) => (
                  <div key={item.name} className="bg-slate-800/50 rounded-xl p-4 text-center border border-slate-700/50">
                    <div className="w-10 h-10 rounded-full mx-auto mb-2 flex items-center justify-center" style={{ background: `${item.color}20`, border: `2px solid ${item.color}40` }}>
                      <span className="text-sm font-bold" style={{ color: item.color }}>{item.value}%</span>
                    </div>
                    <p className="text-xs text-slate-300 font-medium">{item.name}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{Math.round(filteredKPIs.totalBouts * item.value / 100)} bouts</p>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {/* ── TAB: PROGRESSION ── */}
        {activeTab === 'progression' && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[
                { label: 'Passages de Grade', value: filteredKPIs.totalPassages.toLocaleString(), icon: Star, color: '#f59e0b', delta: dateRange.label },
                { label: 'Taux de Réussite', value: '88.6%', icon: Trophy, color: '#10b981', delta: '+1.2 pts vs S-1' },
                { label: 'Nouveaux Licenciés', value: filteredKPIs.totalNouveaux.toLocaleString(), icon: Users, color: '#3b82f6', delta: dateRange.label },
                { label: 'Rétention Globale', value: '89.8%', icon: TrendingUp, color: '#8b5cf6', delta: '+1.8 pts vs S-1' },
              ].map((c) => {
                const Icon = c.icon;
                return (
                  <div key={c.label} className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                    <div className="flex items-center gap-2 mb-2">
                      <Icon className="w-4 h-4" style={{ color: c.color }} />
                      <span className="text-xs text-slate-400">{c.label}</span>
                    </div>
                    <p className="text-2xl font-bold text-white">{c.value}</p>
                    <p className="text-xs text-emerald-400 mt-0.5">{c.delta}</p>
                  </div>
                );
              })}
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-white mb-1 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-400" />
                Passages de grade — Tendance mensuelle
              </h3>
              <p className="text-xs text-slate-500 mb-4">Période: {dateRange.label}</p>
              <ResponsiveContainer width="100%" height={240}>
                <AreaChart data={filteredProgression}>
                  <defs>
                    <linearGradient id="passGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#f59e0b" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="recuGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="mois" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip content={<CustomTooltip />} />
                  <Area type="monotone" dataKey="passages" name="Passages" stroke="#f59e0b" fill="url(#passGrad)" strokeWidth={2} />
                  <Area type="monotone" dataKey="reçus" name="Reçus" stroke="#10b981" fill="url(#recuGrad)" strokeWidth={2} />
                  <Legend wrapperStyle={{ fontSize: 11, color: '#94a3b8' }} />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-amber-400" />
                  Distribution par ceinture
                </h3>
                <div className="space-y-2.5">
                  {beltDistribution.map((b) => (
                    <div key={b.belt} className="flex items-center gap-3">
                      <span className="w-14 text-xs text-slate-400 text-right">{b.belt}</span>
                      <div className="flex-1 h-5 bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full flex items-center justify-end pr-2 transition-all duration-700"
                          style={{ width: `${b.pct}%`, background: b.color === '#e2e8f0' ? '#94a3b8' : b.color }}
                        >
                          <span className="text-xs font-bold text-slate-900">{b.pct}%</span>
                        </div>
                      </div>
                      <span className="w-12 text-xs text-slate-400 text-right">{b.athletes.toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                  <Users className="w-4 h-4 text-blue-400" />
                  Rétention des athlètes — Évolution annuelle
                </h3>
                <ResponsiveContainer width="100%" height={200}>
                  <LineChart data={athleteRetentionData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="annee" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis domain={[75, 95]} tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip content={<CustomTooltip />} />
                    <Line type="monotone" dataKey="taux" name="Taux rétention %" stroke="#3b82f6" strokeWidth={2.5} dot={{ fill: '#3b82f6', r: 4 }} />
                  </LineChart>
                </ResponsiveContainer>
                <div className="grid grid-cols-3 gap-2 mt-3">
                  {athleteRetentionData.slice(-3).map((d) => (
                    <div key={d.annee} className="bg-slate-800/50 rounded-lg p-2 text-center">
                      <p className="text-xs text-slate-500">{d.annee}</p>
                      <p className="text-sm font-bold text-blue-400">{d.taux}%</p>
                      <p className="text-xs text-slate-500">{d.inscrits.toLocaleString()} licenciés</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}

        {/* ── TAB: REGIONS ── */}
        {activeTab === 'regions' && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[
                { label: 'Régions Actives', value: '10 / 10', icon: Globe, color: '#f59e0b', delta: '100% couverture' },
                { label: 'Clubs par Région', value: '14.8 moy.', icon: Shield, color: '#3b82f6', delta: 'min 4 — max 38' },
                { label: 'Athlètes / Région', value: '481 moy.', icon: Users, color: '#10b981', delta: 'Grand Tunis: 1 248' },
                { label: 'Score Régional Moy.', value: '73.2 / 100', icon: BarChart2, color: '#8b5cf6', delta: '+4.1 pts vs S-1' },
              ].map((c) => {
                const Icon = c.icon;
                return (
                  <div key={c.label} className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                    <div className="flex items-center gap-2 mb-2">
                      <Icon className="w-4 h-4" style={{ color: c.color }} />
                      <span className="text-xs text-slate-400">{c.label}</span>
                    </div>
                    <p className="text-xl font-bold text-white">{c.value}</p>
                    <p className="text-xs text-slate-400 mt-0.5">{c.delta}</p>
                  </div>
                );
              })}
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-white mb-1 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-amber-400" />
                Heatmap de performance régionale
              </h3>
              <p className="text-xs text-slate-500 mb-4">Score composite: clubs actifs, athlètes, médailles, bouts disputés</p>
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
                {regionalData.map((r) => (
                  <div
                    key={r.region}
                    className="relative rounded-xl p-4 border overflow-hidden cursor-pointer hover:scale-[1.02] transition-transform"
                    style={{
                      background: `linear-gradient(135deg, ${r.color}${Math.round(r.intensity * 25).toString(16).padStart(2, '0')} 0%, ${r.color}08 100%)`,
                      borderColor: `${r.color}30`,
                    }}
                  >
                    <div className="absolute top-2 right-2 w-2 h-2 rounded-full" style={{ background: r.color, opacity: r.intensity }} />
                    <div className="mb-2">
                      <p className="text-xs font-semibold text-white leading-tight">{r.region}</p>
                    </div>
                    <div className="text-2xl font-black mb-1" style={{ color: r.color }}>{r.score}</div>
                    <div className="w-full h-1.5 bg-slate-800 rounded-full mb-2">
                      <div className="h-full rounded-full" style={{ width: `${r.score}%`, background: r.color }} />
                    </div>
                    <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-xs">
                      <span className="text-slate-500">Clubs</span><span className="text-slate-300 font-medium text-right">{r.clubs}</span>
                      <span className="text-slate-500">Athlètes</span><span className="text-slate-300 font-medium text-right">{r.athletes}</span>
                      <span className="text-slate-500">Médailles</span><span className="text-slate-300 font-medium text-right">{r.medals}</span>
                      <span className="text-slate-500">Bouts</span><span className="text-slate-300 font-medium text-right">{r.bouts}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                  <Users className="w-4 h-4 text-blue-400" />
                  Athlètes par région
                </h3>
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={regionalData} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                    <XAxis type="number" tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} />
                    <YAxis dataKey="region" type="category" tick={{ fill: '#94a3b8', fontSize: 10 }} axisLine={false} tickLine={false} width={110} />
                    <Tooltip content={<CustomTooltip />} />
                    <Bar dataKey="athletes" name="Athlètes" radius={[0, 4, 4, 0]}>
                      {regionalData.map((r, i) => <Cell key={i} fill={r.color} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                  <Medal className="w-4 h-4 text-amber-400" />
                  Médailles par région
                </h3>
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={regionalData} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                    <XAxis type="number" tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} />
                    <YAxis dataKey="region" type="category" tick={{ fill: '#94a3b8', fontSize: 10 }} axisLine={false} tickLine={false} width={110} />
                    <Tooltip content={<CustomTooltip />} />
                    <Bar dataKey="medals" name="Médailles" radius={[0, 4, 4, 0]}>
                      {regionalData.map((r, i) => <Cell key={i} fill={r.color} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </>
        )}

        {/* ── TAB: CLASSEMENTS (Drill-down) ── */}
        {activeTab === 'rankings' && (
          <>
            {/* Filters */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <div className="flex items-center gap-3 flex-wrap">
                <div className="flex items-center gap-1.5 text-xs text-slate-400">
                  <Filter className="w-3.5 h-3.5" />
                  Filtres:
                </div>
                <input
                  type="text"
                  placeholder="Rechercher athlète / club..."
                  value={rankFilter.search}
                  onChange={(e) => setRankFilter((f) => ({ ...f, search: e.target.value }))}
                  className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-300 placeholder-slate-500 focus:outline-none focus:border-amber-500/50 w-48"
                />
                <select
                  value={rankFilter.discipline}
                  onChange={(e) => setRankFilter((f) => ({ ...f, discipline: e.target.value }))}
                  className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-300 focus:outline-none focus:border-amber-500/50"
                >
                  {['Tous', 'Kyorugi', 'Poomsae'].map((d) => <option key={d}>{d}</option>)}
                </select>
                <select
                  value={rankFilter.region}
                  onChange={(e) => setRankFilter((f) => ({ ...f, region: e.target.value }))}
                  className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-300 focus:outline-none focus:border-amber-500/50"
                >
                  {['Toutes', ...regionalData.map((r) => r.region)].map((r) => <option key={r}>{r}</option>)}
                </select>
                {(rankFilter.discipline !== 'Tous' || rankFilter.region !== 'Toutes' || rankFilter.search) && (
                  <button
                    onClick={() => setRankFilter({ discipline: 'Tous', region: 'Toutes', search: '' })}
                    className="flex items-center gap-1 text-xs text-slate-400 hover:text-red-400 transition-colors"
                  >
                    <X className="w-3 h-3" /> Réinitialiser
                  </button>
                )}
                <span className="ml-auto text-xs text-slate-500">{filteredAthletes.length} athlète(s)</span>
                <button
                  onClick={() => exportAthletesCSV(filteredAthletes)}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs hover:bg-emerald-500/20 transition-colors"
                >
                  <Download className="w-3 h-3" /> CSV
                </button>
              </div>
            </div>

            {/* Rankings table with drill-down */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-white mb-1 flex items-center gap-2">
                <Award className="w-4 h-4 text-amber-400" />
                Classement Athlètes — Drill-down disponible
              </h3>
              <p className="text-xs text-slate-500 mb-4">Cliquez sur une ligne pour voir le détail complet de l'athlète</p>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-800">
                      {['#', 'Athlète', 'Club', 'Catégorie', 'Discipline', 'Région', 'Médailles', 'Or', 'Win Rate', 'Bouts', 'Tendance', ''].map((h) => (
                        <th key={h} className="text-left text-slate-500 font-medium py-2 px-3">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredAthletes.length === 0 ? (
                      <tr><td colSpan={12} className="py-8 text-center text-slate-500 text-xs">Aucun athlète trouvé pour ces filtres</td></tr>
                    ) : filteredAthletes.map((a) => (
                      <tr
                        key={a.rank}
                        className="border-b border-slate-800/50 hover:bg-slate-800/40 transition-colors cursor-pointer group"
                        onClick={() => setDrillAthlete(a)}
                      >
                        <td className="py-2.5 px-3">
                          <span className={`w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold ${
                            a.rank === 1 ? 'bg-amber-500/20 text-amber-400' :
                            a.rank === 2 ? 'bg-slate-400/20 text-slate-300' :
                            a.rank === 3 ? 'bg-orange-700/20 text-orange-400' : 'bg-slate-800 text-slate-400'
                          }`}>{a.rank}</span>
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-white">{a.name}</td>
                        <td className="py-2.5 px-3 text-slate-400">{a.club}</td>
                        <td className="py-2.5 px-3 text-slate-400">{a.cat}</td>
                        <td className="py-2.5 px-3">
                          <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${a.discipline === 'Kyorugi' ? 'bg-blue-500/15 text-blue-400' : 'bg-violet-500/15 text-violet-400'}`}>
                            {a.discipline}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-400 text-xs">{a.region}</td>
                        <td className="py-2.5 px-3">
                          <span className="flex items-center gap-1 text-amber-400 font-semibold">
                            <Medal className="w-3 h-3" />{a.medals}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-amber-400 font-bold">{a.gold}🥇</td>
                        <td className="py-2.5 px-3 text-emerald-400 font-semibold">{a.winRate}%</td>
                        <td className="py-2.5 px-3 text-slate-400">{a.bouts}</td>
                        <td className="py-2.5 px-3"><TrendIcon trend={a.trend} /></td>
                        <td className="py-2.5 px-3">
                          <span className="flex items-center gap-1 text-slate-500 group-hover:text-amber-400 transition-colors text-xs">
                            <Eye className="w-3.5 h-3.5" /> Détail
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Medal summary chart */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                <Medal className="w-4 h-4 text-amber-400" />
                Répartition des médailles — Top athlètes
              </h3>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={filteredAthletes.slice(0, 8)} barGap={2}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="name" tick={{ fill: '#64748b', fontSize: 9 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip content={<CustomTooltip />} />
                  <Bar dataKey="gold" name="Or" fill="#f59e0b" radius={[2, 2, 0, 0]} />
                  <Bar dataKey="silver" name="Argent" fill="#94a3b8" radius={[2, 2, 0, 0]} />
                  <Bar dataKey="bronze" name="Bronze" fill="#f97316" radius={[2, 2, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </>
        )}

        {/* ── TAB: COMPÉTITIONS (Drill-down) ── */}
        {activeTab === 'competitions' && (
          <>
            {/* Filters */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <div className="flex items-center gap-3 flex-wrap">
                <div className="flex items-center gap-1.5 text-xs text-slate-400">
                  <Filter className="w-3.5 h-3.5" />
                  Filtres:
                </div>
                <input
                  type="text"
                  placeholder="Rechercher compétition..."
                  value={compFilter.search}
                  onChange={(e) => setCompFilter((f) => ({ ...f, search: e.target.value }))}
                  className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-300 placeholder-slate-500 focus:outline-none focus:border-blue-500/50 w-48"
                />
                <select
                  value={compFilter.type}
                  onChange={(e) => setCompFilter((f) => ({ ...f, type: e.target.value }))}
                  className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-300 focus:outline-none focus:border-blue-500/50"
                >
                  {['Tous', 'Kyorugi', 'Poomsae', 'Cassé'].map((t) => <option key={t}>{t}</option>)}
                </select>
                <select
                  value={compFilter.region}
                  onChange={(e) => setCompFilter((f) => ({ ...f, region: e.target.value }))}
                  className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-300 focus:outline-none focus:border-blue-500/50"
                >
                  {['Toutes', ...regionalData.map((r) => r.region)].map((r) => <option key={r}>{r}</option>)}
                </select>
                {(compFilter.type !== 'Tous' || compFilter.region !== 'Toutes' || compFilter.search) && (
                  <button
                    onClick={() => setCompFilter({ type: 'Tous', region: 'Toutes', search: '' })}
                    className="flex items-center gap-1 text-xs text-slate-400 hover:text-red-400 transition-colors"
                  >
                    <X className="w-3 h-3" /> Réinitialiser
                  </button>
                )}
                <span className="ml-auto text-xs text-slate-500">{filteredCompetitions.length} compétition(s)</span>
                <button
                  onClick={() => exportCompetitionsCSV(filteredCompetitions)}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs hover:bg-emerald-500/20 transition-colors"
                >
                  <Download className="w-3 h-3" /> CSV
                </button>
              </div>
            </div>

            {/* Competition cards with drill-down */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredCompetitions.length === 0 ? (
                <div className="col-span-3 py-12 text-center text-slate-500 text-sm">Aucune compétition trouvée pour ces filtres</div>
              ) : filteredCompetitions.map((c) => (
                <div
                  key={c.id}
                  className="bg-slate-900 border border-slate-800 rounded-xl p-5 cursor-pointer hover:border-blue-500/40 hover:bg-slate-800/60 transition-all group"
                  onClick={() => setDrillCompetition(c)}
                >
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex-1 min-w-0">
                      <h3 className="text-sm font-bold text-white leading-tight mb-1">{c.name}</h3>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${
                          c.type === 'Kyorugi' ? 'bg-blue-500/15 text-blue-400' :
                          c.type === 'Poomsae' ? 'bg-violet-500/15 text-violet-400' :
                          'bg-orange-500/15 text-orange-400'
                        }`}>{c.type}</span>
                        <span className="text-xs text-slate-500">{c.date}</span>
                        <span className="text-xs text-slate-500">{c.region}</span>
                      </div>
                    </div>
                    <span className="flex items-center gap-1 text-xs text-slate-500 group-hover:text-blue-400 transition-colors ml-2 shrink-0">
                      <Eye className="w-3.5 h-3.5" /> Détail
                    </span>
                  </div>

                  <div className="grid grid-cols-4 gap-2 mb-3">
                    {[
                      { label: 'Athlètes', value: c.athletes, color: '#3b82f6' },
                      { label: 'Bouts', value: c.bouts, color: '#8b5cf6' },
                      { label: 'Médailles', value: c.medals, color: '#f59e0b' },
                      { label: 'Partic.', value: `${c.participation}%`, color: '#10b981' },
                    ].map((k) => (
                      <div key={k.label} className="text-center">
                        <p className="text-base font-black" style={{ color: k.color }}>{k.value}</p>
                        <p className="text-xs text-slate-500">{k.label}</p>
                      </div>
                    ))}
                  </div>

                  {/* Participation bar */}
                  <div className="w-full h-1.5 bg-slate-800 rounded-full">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${c.participation}%`,
                        background: c.participation >= 90 ? '#10b981' : c.participation >= 80 ? '#f59e0b' : '#ef4444',
                      }}
                    />
                  </div>
                  <p className="text-xs text-slate-500 mt-1">{c.categories.length} catégories · {c.status}</p>
                </div>
              ))}
            </div>

            {/* Comparison chart */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                <BarChart2 className="w-4 h-4 text-blue-400" />
                Comparaison des métriques — Compétitions filtrées
              </h3>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={filteredCompetitions} barGap={2}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="name" tick={{ fill: '#64748b', fontSize: 9 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip content={<CustomTooltip />} />
                  <Bar dataKey="athletes" name="Athlètes" fill="#3b82f6" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="bouts" name="Bouts" fill="#8b5cf6" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="medals" name="Médailles" fill="#f59e0b" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </>
        )}
      </div>

      {/* Drill-down modals */}
      {drillAthlete && <AthleteDrillDown athlete={drillAthlete} onClose={() => setDrillAthlete(null)} />}
      {drillCompetition && <CompetitionDrillDown competition={drillCompetition} onClose={() => setDrillCompetition(null)} />}
    </div>
  );
}
