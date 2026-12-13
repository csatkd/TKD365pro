'use client';
import React, { useState } from 'react';
import TopBar from '@/components/TopBar';
import { Trophy, TrendingUp, Users, Shield, Star, Download, ChevronDown, Award, Target, CheckCircle2, AlertCircle, Swords, Layers, Medal, FileText, Activity, ArrowUp, ArrowDown, Minus, Calendar, Printer, Package } from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  Legend, LineChart, Line, RadarChart, Radar, PolarGrid, PolarAngleAxis,
  PolarRadiusAxis
} from 'recharts';


// ─── Types ────────────────────────────────────────────────────────────────────

type RoleKey = 'Fédération' | 'Ligue' | 'Club' | 'Coach' | 'Arbitre' | 'Maître';
type ReportTab = 'competitions' | 'grades' | 'rankings' | 'arbitres' | 'summaries';

// ─── Role Config ──────────────────────────────────────────────────────────────

const roleConfig: Record<RoleKey, { color: string; bg: string; border: string; tabs: ReportTab[] }> = {
  Fédération: { color: 'text-primary-700',   bg: 'bg-primary-50',   border: 'border-primary-200',   tabs: ['competitions', 'grades', 'rankings', 'arbitres', 'summaries'] },
  Ligue:      { color: 'text-purple-700',    bg: 'bg-purple-50',    border: 'border-purple-200',    tabs: ['competitions', 'grades', 'rankings', 'arbitres', 'summaries'] },
  Club:       { color: 'text-secondary-700', bg: 'bg-secondary-50', border: 'border-secondary-200', tabs: ['competitions', 'grades', 'rankings', 'summaries'] },
  Coach:      { color: 'text-green-700',     bg: 'bg-green-50',     border: 'border-green-200',     tabs: ['grades', 'rankings', 'summaries'] },
  Arbitre:    { color: 'text-blue-700',      bg: 'bg-blue-50',      border: 'border-blue-200',      tabs: ['competitions', 'arbitres'] },
  Maître:     { color: 'text-yellow-700',    bg: 'bg-yellow-50',    border: 'border-yellow-200',    tabs: ['grades', 'rankings', 'summaries'] },
};

const ROLES: RoleKey[] = ['Fédération', 'Ligue', 'Club', 'Coach', 'Arbitre', 'Maître'];

// ─── Mock Data ────────────────────────────────────────────────────────────────

const competitionStats = [
  { name: 'Kyorugi', total: 14, completed: 9, ongoing: 2, upcoming: 3, participants: 2840, medals: 312 },
  { name: 'Poomsae', total: 8,  completed: 5, ongoing: 1, upcoming: 2, participants: 1420, medals: 186 },
  { name: 'Casse',   total: 5,  completed: 3, ongoing: 0, upcoming: 2, participants: 680,  medals: 94 },
];

const participantsChartData = [
  { month: 'Jan', Kyorugi: 320, Poomsae: 180, Casse: 90 },
  { month: 'Fév', Kyorugi: 410, Poomsae: 220, Casse: 110 },
  { month: 'Mar', Kyorugi: 380, Poomsae: 195, Casse: 85 },
  { month: 'Avr', Kyorugi: 520, Poomsae: 310, Casse: 140 },
  { month: 'Mai', Kyorugi: 460, Poomsae: 260, Casse: 120 },
  { month: 'Jun', Kyorugi: 390, Poomsae: 230, Casse: 100 },
];

const beltPassRates = [
  { belt: 'Blanche→Jaune', candidates: 142, passed: 128, rate: 90.1, trend: 'up' },
  { belt: 'Jaune→Orange',  candidates: 118, passed: 102, rate: 86.4, trend: 'up' },
  { belt: 'Orange→Verte',  candidates: 97,  passed: 79,  rate: 81.4, trend: 'down' },
  { belt: 'Verte→Bleue',   candidates: 84,  passed: 65,  rate: 77.4, trend: 'stable' },
  { belt: 'Bleue→Rouge',   candidates: 71,  passed: 52,  rate: 73.2, trend: 'down' },
  { belt: '1er Dan',       candidates: 58,  passed: 38,  rate: 65.5, trend: 'up' },
  { belt: '2e Dan',        candidates: 34,  passed: 21,  rate: 61.8, trend: 'stable' },
  { belt: '3e Dan',        candidates: 19,  passed: 11,  rate: 57.9, trend: 'stable' },
];

const athleteRadarData = [
  { subject: 'Kyorugi', 'Yassine B.': 92, 'Amira T.': 85, 'Khalil M.': 78 },
  { subject: 'Poomsae',  'Yassine B.': 74, 'Amira T.': 88, 'Khalil M.': 82 },
  { subject: 'Endurance','Yassine B.': 88, 'Amira T.': 80, 'Khalil M.': 85 },
  { subject: 'Technique','Yassine B.': 86, 'Amira T.': 90, 'Khalil M.': 79 },
  { subject: 'Régularité','Yassine B.': 90, 'Amira T.': 84, 'Khalil M.': 76 },
  { subject: 'Compétitions','Yassine B.': 95, 'Amira T.': 88, 'Khalil M.': 82 },
];

// ─── NEW: Medal Counts by Club ────────────────────────────────────────────────

const medalsByClub = [
  { club: 'Club Étoile Tunis',    ligue: 'Ligue Tunis',   gold: 18, silver: 12, bronze: 9,  total: 39, athletes: 42, events: 8 },
  { club: 'Club Sfax TKD',        ligue: 'Ligue Sud',     gold: 14, silver: 10, bronze: 11, total: 35, athletes: 38, events: 7 },
  { club: 'Club Espoir Bizerte',  ligue: 'Ligue Nord',    gold: 12, silver: 9,  bronze: 8,  total: 29, athletes: 31, events: 6 },
  { club: 'Club Sousse Elite',    ligue: 'Ligue Centre',  gold: 9,  silver: 11, bronze: 10, total: 30, athletes: 28, events: 7 },
  { club: 'Club Nabeul Sport',    ligue: 'Ligue Cap Bon', gold: 8,  silver: 7,  bronze: 9,  total: 24, athletes: 24, events: 5 },
  { club: 'Club Monastir Champ.', ligue: 'Ligue Centre',  gold: 6,  silver: 8,  bronze: 7,  total: 21, athletes: 20, events: 5 },
  { club: 'Club Gabès TKD',       ligue: 'Ligue Sud-Est', gold: 5,  silver: 6,  bronze: 8,  total: 19, athletes: 18, events: 4 },
  { club: 'Club Kairouan TKD',    ligue: 'Ligue Centre',  gold: 4,  silver: 5,  bronze: 6,  total: 15, athletes: 15, events: 4 },
];

const medalsByClubChartData = medalsByClub.map(c => ({
  name: c.club.replace('Club ', '').split(' ').slice(0, 2).join(' '),
  Or: c.gold,
  Argent: c.silver,
  Bronze: c.bronze,
}));

const arbitrePerformance = [
  { name: 'Karim Belhaj',    grade: 'International', assignments: 18, confirmed: 17, refused: 1, avgScore: 4.8, specialties: ['Kyorugi', 'Poomsae'], incidents: 0 },
  { name: 'Leila Dridi',     grade: 'National A',    assignments: 14, confirmed: 13, refused: 1, avgScore: 4.6, specialties: ['Poomsae'],             incidents: 0 },
  { name: 'Nabil Ferchichi', grade: 'National A',    assignments: 12, confirmed: 11, refused: 1, avgScore: 4.5, specialties: ['Kyorugi'],             incidents: 1 },
  { name: 'Sonia Mrad',      grade: 'National B',    assignments: 10, confirmed: 10, refused: 0, avgScore: 4.4, specialties: ['Kyorugi', 'Casse'],    incidents: 0 },
  { name: 'Tarek Ouali',     grade: 'National B',    assignments: 9,  confirmed: 8,  refused: 1, avgScore: 4.2, specialties: ['Casse'],               incidents: 0 },
  { name: 'Hana Zouari',     grade: 'Régional',      assignments: 7,  confirmed: 7,  refused: 0, avgScore: 4.1, specialties: ['Poomsae'],             incidents: 1 },
  { name: 'Bilel Saidi',     grade: 'Régional',      assignments: 6,  confirmed: 5,  refused: 1, avgScore: 3.9, specialties: ['Kyorugi'],             incidents: 0 },
];

const arbitreChartData = [
  { name: 'Karim B.',  Assignations: 18, Confirmées: 17, Score: 4.8 },
  { name: 'Leila D.',  Assignations: 14, Confirmées: 13, Score: 4.6 },
  { name: 'Nabil F.',  Assignations: 12, Confirmées: 11, Score: 4.5 },
  { name: 'Sonia M.',  Assignations: 10, Confirmées: 10, Score: 4.4 },
  { name: 'Tarek O.',  Assignations: 9,  Confirmées: 8,  Score: 4.2 },
  { name: 'Hana Z.',   Assignations: 7,  Confirmées: 7,  Score: 4.1 },
  { name: 'Bilel S.',  Assignations: 6,  Confirmées: 5,  Score: 3.9 },
];

const beltPassChartData = beltPassRates.map(b => ({ name: b.belt.split('→')[0] || b.belt, rate: b.rate }));

const clubPassRates = [
  { club: 'Club Étoile Tunis',    ligue: 'Ligue Tunis',   candidates: 52, passed: 47, rate: 90.4 },
  { club: 'Club Sfax TKD',        ligue: 'Ligue Sud',     candidates: 48, passed: 42, rate: 87.5 },
  { club: 'Club Espoir Bizerte',  ligue: 'Ligue Nord',    candidates: 41, passed: 34, rate: 82.9 },
  { club: 'Club Sousse Elite',    ligue: 'Ligue Centre',  candidates: 38, passed: 30, rate: 78.9 },
  { club: 'Club Nabeul Sport',    ligue: 'Ligue Cap Bon', candidates: 35, passed: 27, rate: 77.1 },
  { club: 'Club Monastir Champ.', ligue: 'Ligue Centre',  candidates: 30, passed: 22, rate: 73.3 },
  { club: 'Club Gabès TKD',       ligue: 'Ligue Sud-Est', candidates: 28, passed: 19, rate: 67.9 },
  { club: 'Club Kairouan TKD',    ligue: 'Ligue Centre',  candidates: 24, passed: 15, rate: 62.5 },
];

const athleteRankings = [
  { rank: 1,  name: 'Yassine Bouaziz', club: 'Club Étoile Tunis',    belt: '2e Dan', category: 'Senior -68kg',  gold: 5, silver: 2, bronze: 1, points: 1240, trend: 'up' },
  { rank: 2,  name: 'Amira Trabelsi',  club: 'Club Sfax TKD',        belt: '1er Dan', category: 'Senior -57kg', gold: 4, silver: 3, bronze: 2, points: 1185, trend: 'up' },
  { rank: 3,  name: 'Khalil Mansour',  club: 'Club Espoir Bizerte',  belt: '2e Dan', category: 'Senior -80kg',  gold: 3, silver: 4, bronze: 2, points: 1120, trend: 'stable' },
  { rank: 4,  name: 'Sana Belhaj',     club: 'Club Sousse Elite',    belt: '1er Dan', category: 'U21 -53kg',   gold: 3, silver: 2, bronze: 3, points: 1050, trend: 'up' },
  { rank: 5,  name: 'Omar Ferchichi',  club: 'Club Nabeul Sport',    belt: '1er Dan', category: 'Senior -74kg', gold: 2, silver: 3, bronze: 2, points: 980,  trend: 'down' },
  { rank: 6,  name: 'Rim Zouari',      club: 'Club Monastir Champ.', belt: 'Rouge',  category: 'U18 -46kg',    gold: 2, silver: 2, bronze: 4, points: 920,  trend: 'stable' },
  { rank: 7,  name: 'Bilel Dridi',     club: 'Club Gabès TKD',       belt: '1er Dan', category: 'Senior -87kg', gold: 2, silver: 1, bronze: 3, points: 870,  trend: 'up' },
  { rank: 8,  name: 'Hana Mrad',       club: 'Club Kairouan TKD',    belt: 'Rouge',  category: 'U21 -62kg',    gold: 1, silver: 3, bronze: 2, points: 820,  trend: 'down' },
];

const athleteProgressionData = [
  { month: 'Oct', 'Yassine B.': 780, 'Amira T.': 720, 'Khalil M.': 690, 'Sana B.': 650 },
  { month: 'Nov', 'Yassine B.': 850, 'Amira T.': 790, 'Khalil M.': 730, 'Sana B.': 700 },
  { month: 'Déc', 'Yassine B.': 900, 'Amira T.': 840, 'Khalil M.': 780, 'Sana B.': 740 },
  { month: 'Jan', 'Yassine B.': 980, 'Amira T.': 920, 'Khalil M.': 850, 'Sana B.': 810 },
  { month: 'Fév', 'Yassine B.': 1050, 'Amira T.': 980, 'Khalil M.': 920, 'Sana B.': 880 },
  { month: 'Mar', 'Yassine B.': 1120, 'Amira T.': 1050, 'Khalil M.': 970, 'Sana B.': 950 },
  { month: 'Avr', 'Yassine B.': 1240, 'Amira T.': 1185, 'Khalil M.': 1120, 'Sana B.': 1050 },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

const tabLabels: Record<ReportTab, string> = {
  competitions: 'Statistiques Compétitions',
  grades:       'Taux de Réussite Grades',
  rankings:     'Classements & Progression',
  arbitres:     'Performance Arbitres',
  summaries:    'Résumés Téléchargeables',
};

const tabIcons: Record<ReportTab, React.ElementType> = {
  competitions: Trophy,
  grades:       Award,
  rankings:     Medal,
  arbitres:     Shield,
  summaries:    FileText,
};

function TrendIcon({ trend }: { trend: string }) {
  if (trend === 'up')   return <ArrowUp size={13} className="text-green-600" />;
  if (trend === 'down') return <ArrowDown size={13} className="text-red-500" />;
  return <Minus size={13} className="text-navy-400" />;
}

function StarRating({ score }: { score: number }) {
  return (
    <div className="flex items-center gap-0.5">
      {[1,2,3,4,5].map(i => (
        <Star key={i} size={11} className={i <= Math.round(score) ? 'text-yellow-400 fill-yellow-400' : 'text-navy-200'} />
      ))}
      <span className="ml-1 text-xs font-600 text-navy-700">{score.toFixed(1)}</span>
    </div>
  );
}

// ─── Export Helpers ───────────────────────────────────────────────────────────

function exportCSV(filename: string, headers: string[], rows: string[][]) {
  const bom = '\uFEFF';
  const csvContent = bom + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function exportPDF(title: string, headers: string[], rows: string[][]) {
  const tableRows = rows.map(r => `<tr>${r.map(c => `<td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;font-size:12px;">${c}</td>`).join('')}</tr>`).join('');
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title>
  <style>body{font-family:sans-serif;padding:24px;color:#1e293b}h1{font-size:20px;margin-bottom:4px}p{font-size:12px;color:#64748b;margin-bottom:16px}table{width:100%;border-collapse:collapse}th{background:#f8fafc;padding:8px 10px;text-align:left;font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:#64748b;border-bottom:2px solid #e2e8f0}</style>
  </head><body><h1>${title}</h1><p>Généré le ${new Date().toLocaleDateString('fr-FR')} — TKD365</p>
  <table><thead><tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${tableRows}</tbody></table>
  <script>window.onload=()=>{window.print()}<\/script></body></html>`;
  const w = window.open('', '_blank');
  if (w) { w.document.write(html); w.document.close(); }
}

// ─── Export Button ────────────────────────────────────────────────────────────

function ExportButton({ label, onClick }: { label: string; onClick?: () => void }) {
  return (
    <button
      onClick={onClick ?? (() => alert(`Export "${label}" — fonctionnalité disponible avec l'intégration backend`))}
      className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-navy-200 bg-white text-navy-600 text-sm font-500 hover:bg-navy-50 hover:border-navy-300 transition-all duration-150 active:scale-95"
    >
      <Download size={14} />
      {label}
    </button>
  );
}

// ─── Section: Competition Stats ───────────────────────────────────────────────

function CompetitionStatsSection() {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Compétitions', value: '27', sub: 'Saison 2025–2026', icon: Trophy, color: 'text-primary-600', bg: 'bg-primary-50' },
          { label: 'Participants Total', value: '4 940', sub: '+12% vs saison préc.', icon: Users, color: 'text-purple-600', bg: 'bg-purple-50' },
          { label: 'Médailles Décernées', value: '592', sub: 'Or / Argent / Bronze', icon: Medal, color: 'text-secondary-600', bg: 'bg-secondary-50' },
          { label: 'Taux de Complétion', value: '63%', sub: '17 / 27 terminées', icon: CheckCircle2, color: 'text-green-600', bg: 'bg-green-50' },
        ].map((kpi, i) => (
          <div key={i} className="bg-white rounded-xl border border-navy-100 p-4 card-shadow-sm">
            <div className={`w-9 h-9 rounded-lg ${kpi.bg} flex items-center justify-center mb-3`}>
              <kpi.icon size={18} className={kpi.color} />
            </div>
            <p className="text-2xl font-800 text-navy-900">{kpi.value}</p>
            <p className="text-sm font-600 text-navy-700 mt-0.5">{kpi.label}</p>
            <p className="text-xs text-navy-400 mt-0.5">{kpi.sub}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {competitionStats.map((cs, i) => {
          const TypeIcon = i === 0 ? Swords : i === 1 ? Star : Layers;
          const colors = ['text-primary-700 bg-primary-50 border-primary-200', 'text-purple-700 bg-purple-50 border-purple-200', 'text-secondary-700 bg-secondary-50 border-secondary-200'];
          return (
            <div key={cs.name} className="bg-white rounded-xl border border-navy-100 p-5 card-shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-sm font-600 ${colors[i]}`}>
                  <TypeIcon size={15} />
                  {cs.name}
                </div>
                <span className="text-2xl font-800 text-navy-900">{cs.total}</span>
              </div>
              <div className="space-y-2">
                {[
                  { label: 'Terminées', val: cs.completed, color: 'bg-green-500' },
                  { label: 'En cours',  val: cs.ongoing,   color: 'bg-secondary-500' },
                  { label: 'À venir',   val: cs.upcoming,  color: 'bg-blue-400' },
                ].map(s => (
                  <div key={s.label} className="flex items-center gap-2">
                    <div className="flex-1 h-1.5 bg-navy-100 rounded-full overflow-hidden">
                      <div className={`h-full ${s.color} rounded-full`} style={{ width: `${(s.val / cs.total) * 100}%` }} />
                    </div>
                    <span className="text-xs text-navy-500 w-20">{s.label}</span>
                    <span className="text-xs font-700 text-navy-800 w-4 text-right">{s.val}</span>
                  </div>
                ))}
              </div>
              <div className="mt-4 pt-3 border-t border-navy-100 flex justify-between text-xs text-navy-500">
                <span><span className="font-700 text-navy-800">{cs.participants.toLocaleString()}</span> participants</span>
                <span><span className="font-700 text-navy-800">{cs.medals}</span> médailles</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Participants chart */}
      <div className="bg-white rounded-xl border border-navy-100 p-5 card-shadow-sm">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h3 className="text-sm font-700 text-navy-800">Évolution des Participants par Discipline</h3>
            <p className="text-xs text-navy-400 mt-0.5">Jan – Jun 2026</p>
          </div>
          <ExportButton label="Exporter CSV" onClick={() => exportCSV('participants_discipline.csv',
            ['Mois', 'Kyorugi', 'Poomsae', 'Casse'],
            participantsChartData.map(d => [d.month, String(d.Kyorugi), String(d.Poomsae), String(d.Casse)])
          )} />
        </div>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={participantsChartData} barSize={14} barGap={4}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
            <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="Kyorugi" fill="#e85d04" radius={[3,3,0,0]} />
            <Bar dataKey="Poomsae" fill="#7c3aed" radius={[3,3,0,0]} />
            <Bar dataKey="Casse"   fill="#1d4ed8" radius={[3,3,0,0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

// ─── Section: Grade Pass Rates ────────────────────────────────────────────────

function GradePassRatesSection() {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Candidats', value: '622', sub: 'Saison 2025–2026', icon: Users, color: 'text-primary-600', bg: 'bg-primary-50' },
          { label: 'Taux Global Réussite', value: '76.8%', sub: '+2.1% vs saison préc.', icon: TrendingUp, color: 'text-green-600', bg: 'bg-green-50' },
          { label: 'Examens Organisés', value: '34', sub: 'Toutes ceintures', icon: FileText, color: 'text-purple-600', bg: 'bg-purple-50' },
          { label: 'Clubs Participants', value: '18', sub: 'Sur 7 ligues', icon: Target, color: 'text-secondary-600', bg: 'bg-secondary-50' },
        ].map((kpi, i) => (
          <div key={i} className="bg-white rounded-xl border border-navy-100 p-4 card-shadow-sm">
            <div className={`w-9 h-9 rounded-lg ${kpi.bg} flex items-center justify-center mb-3`}>
              <kpi.icon size={18} className={kpi.color} />
            </div>
            <p className="text-2xl font-800 text-navy-900">{kpi.value}</p>
            <p className="text-sm font-600 text-navy-700 mt-0.5">{kpi.label}</p>
            <p className="text-xs text-navy-400 mt-0.5">{kpi.sub}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        {/* Belt pass rates table */}
        <div className="lg:col-span-3 bg-white rounded-xl border border-navy-100 card-shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-navy-100">
            <h3 className="text-sm font-700 text-navy-800">Taux de Réussite par Ceinture</h3>
            <ExportButton label="Exporter" onClick={() => exportCSV('taux_ceintures.csv',
              ['Ceinture', 'Candidats', 'Reçus', 'Taux (%)'],
              beltPassRates.map(b => [b.belt, String(b.candidates), String(b.passed), String(b.rate)])
            )} />
          </div>
          <div className="divide-y divide-navy-50">
            {beltPassRates.map((b, i) => (
              <div key={i} className="flex items-center gap-3 px-5 py-3 hover:bg-navy-50/50 transition-colors">
                <span className="text-xs font-600 text-navy-500 w-5">{i + 1}</span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-600 text-navy-800 truncate">{b.belt}</p>
                  <p className="text-xs text-navy-400">{b.passed}/{b.candidates} reçus</p>
                </div>
                <div className="w-24 h-1.5 bg-navy-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${b.rate >= 80 ? 'bg-green-500' : b.rate >= 70 ? 'bg-secondary-500' : 'bg-red-400'}`}
                    style={{ width: `${b.rate}%` }}
                  />
                </div>
                <span className={`text-sm font-700 w-12 text-right ${b.rate >= 80 ? 'text-green-700' : b.rate >= 70 ? 'text-secondary-700' : 'text-red-600'}`}>
                  {b.rate}%
                </span>
                <TrendIcon trend={b.trend} />
              </div>
            ))}
          </div>
        </div>

        {/* Chart */}
        <div className="lg:col-span-2 bg-white rounded-xl border border-navy-100 p-5 card-shadow-sm">
          <h3 className="text-sm font-700 text-navy-800 mb-4">Taux par Niveau</h3>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={beltPassChartData} layout="vertical" barSize={12}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
              <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} tickFormatter={v => `${v}%`} />
              <YAxis dataKey="name" type="category" tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} width={60} />
              <Tooltip formatter={(v: number) => [`${v}%`, 'Taux']} contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }} />
              <Bar dataKey="rate" fill="#e85d04" radius={[0,3,3,0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Club pass rates */}
      <div className="bg-white rounded-xl border border-navy-100 card-shadow-sm overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-navy-100">
          <h3 className="text-sm font-700 text-navy-800">Taux de Réussite par Club</h3>
          <ExportButton label="Exporter CSV" onClick={() => exportCSV('taux_clubs.csv',
            ['Club', 'Ligue', 'Candidats', 'Reçus', 'Taux (%)'],
            clubPassRates.map(c => [c.club, c.ligue, String(c.candidates), String(c.passed), String(c.rate)])
          )} />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-navy-50/60">
                <th className="text-left px-5 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide">Club</th>
                <th className="text-left px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide">Ligue</th>
                <th className="text-center px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide">Candidats</th>
                <th className="text-center px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide">Reçus</th>
                <th className="text-left px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide w-40">Taux</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy-50">
              {clubPassRates.map((c, i) => (
                <tr key={i} className="hover:bg-navy-50/40 transition-colors">
                  <td className="px-5 py-3 font-600 text-navy-800">{c.club}</td>
                  <td className="px-4 py-3 text-navy-500 text-xs">{c.ligue}</td>
                  <td className="px-4 py-3 text-center text-navy-700 font-500">{c.candidates}</td>
                  <td className="px-4 py-3 text-center text-navy-700 font-500">{c.passed}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-1.5 bg-navy-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${c.rate >= 80 ? 'bg-green-500' : c.rate >= 70 ? 'bg-secondary-500' : 'bg-red-400'}`}
                          style={{ width: `${c.rate}%` }}
                        />
                      </div>
                      <span className={`text-xs font-700 w-10 text-right ${c.rate >= 80 ? 'text-green-700' : c.rate >= 70 ? 'text-secondary-700' : 'text-red-600'}`}>
                        {c.rate}%
                      </span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ─── Section: Athlete Rankings + Progression ─────────────────────────────────

function AthleteRankingsSection() {
  const [filterCat, setFilterCat] = useState<string>('Tous');
  const [activeAthlete, setActiveAthlete] = useState<string>('Yassine B.');
  const categories = ['Tous', 'Senior', 'U21', 'U18'];
  const filtered = filterCat === 'Tous' ? athleteRankings : athleteRankings.filter(a => a.category.startsWith(filterCat));

  const progressionAthletes = ['Yassine B.', 'Amira T.', 'Khalil M.', 'Sana B.'];
  const progressionColors: Record<string, string> = {
    'Yassine B.': '#e85d04',
    'Amira T.':   '#7c3aed',
    'Khalil M.':  '#1d4ed8',
    'Sana B.':    '#16a34a',
  };

  return (
    <div className="space-y-6">
      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Athlètes Classés', value: '284', sub: 'Toutes catégories', icon: Users, color: 'text-primary-600', bg: 'bg-primary-50' },
          { label: 'Médailles Or', value: '94', sub: 'Saison 2025–2026', icon: Medal, color: 'text-yellow-600', bg: 'bg-yellow-50' },
          { label: 'Clubs Représentés', value: '18', sub: 'Sur 7 ligues', icon: Target, color: 'text-purple-600', bg: 'bg-purple-50' },
          { label: 'Catégories Actives', value: '22', sub: 'Kyorugi + Poomsae', icon: Activity, color: 'text-green-600', bg: 'bg-green-50' },
        ].map((kpi, i) => (
          <div key={i} className="bg-white rounded-xl border border-navy-100 p-4 card-shadow-sm">
            <div className={`w-9 h-9 rounded-lg ${kpi.bg} flex items-center justify-center mb-3`}>
              <kpi.icon size={18} className={kpi.color} />
            </div>
            <p className="text-2xl font-800 text-navy-900">{kpi.value}</p>
            <p className="text-sm font-600 text-navy-700 mt-0.5">{kpi.label}</p>
            <p className="text-xs text-navy-400 mt-0.5">{kpi.sub}</p>
          </div>
        ))}
      </div>

      {/* ── NEW: Athlete Progression Charts ── */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        {/* Points progression line chart */}
        <div className="lg:col-span-3 bg-white rounded-xl border border-navy-100 p-5 card-shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-700 text-navy-800">Progression des Points — Top 4 Athlètes</h3>
              <p className="text-xs text-navy-400 mt-0.5">Oct 2025 → Avr 2026</p>
            </div>
            <ExportButton label="Exporter CSV" onClick={() => exportCSV('progression_athletes.csv',
              ['Mois', ...progressionAthletes],
              athleteProgressionData.map(d => [d.month, ...progressionAthletes.map(a => String((d as any)[a]))])
            )} />
          </div>
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={athleteProgressionData} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} domain={[600, 1300]} />
              <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              {progressionAthletes.map(athlete => (
                <Line
                  key={athlete}
                  type="monotone"
                  dataKey={athlete}
                  stroke={progressionColors[athlete]}
                  strokeWidth={2.5}
                  dot={{ r: 3, fill: progressionColors[athlete], strokeWidth: 0 }}
                  activeDot={{ r: 5, strokeWidth: 2, stroke: '#fff' }}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>

        {/* Radar chart — athlete profile */}
        <div className="lg:col-span-2 bg-white rounded-xl border border-navy-100 p-5 card-shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-700 text-navy-800">Profil de Performance</h3>
              <p className="text-xs text-navy-400 mt-0.5">Comparaison Top 3</p>
            </div>
          </div>
          <ResponsiveContainer width="100%" height={200}>
            <RadarChart data={athleteRadarData}>
              <PolarGrid stroke="#e2e8f0" />
              <PolarAngleAxis dataKey="subject" tick={{ fontSize: 10, fill: '#64748b' }} />
              <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fontSize: 9, fill: '#94a3b8' }} />
              <Radar name="Yassine B." dataKey="Yassine B." stroke="#e85d04" fill="#e85d04" fillOpacity={0.15} strokeWidth={2} />
              <Radar name="Amira T."   dataKey="Amira T."   stroke="#7c3aed" fill="#7c3aed" fillOpacity={0.1}  strokeWidth={2} />
              <Radar name="Khalil M."  dataKey="Khalil M."  stroke="#1d4ed8" fill="#1d4ed8" fillOpacity={0.1}  strokeWidth={2} />
              <Legend wrapperStyle={{ fontSize: 10 }} />
              <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 11 }} />
            </RadarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* ── NEW: Medal Counts by Club ── */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        {/* Stacked bar chart */}
        <div className="lg:col-span-2 bg-white rounded-xl border border-navy-100 p-5 card-shadow-sm">
          <div className="mb-4">
            <h3 className="text-sm font-700 text-navy-800">Médailles par Club</h3>
            <p className="text-xs text-navy-400 mt-0.5">Or / Argent / Bronze — Saison 2025–2026</p>
          </div>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={medalsByClubChartData} layout="vertical" barSize={10} barGap={2}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
              <XAxis type="number" tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
              <YAxis dataKey="name" type="category" tick={{ fontSize: 9, fill: '#64748b' }} axisLine={false} tickLine={false} width={72} />
              <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="Or"     stackId="a" fill="#f59e0b" radius={[0,0,0,0]} />
              <Bar dataKey="Argent" stackId="a" fill="#94a3b8" radius={[0,0,0,0]} />
              <Bar dataKey="Bronze" stackId="a" fill="#c2773a" radius={[0,3,3,0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Medal table */}
        <div className="lg:col-span-3 bg-white rounded-xl border border-navy-100 card-shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-navy-100">
            <h3 className="text-sm font-700 text-navy-800">Palmarès par Club</h3>
            <ExportButton label="Exporter CSV" onClick={() => exportCSV('medailles_clubs.csv',
              ['Club', 'Ligue', 'Or', 'Argent', 'Bronze', 'Total', 'Athlètes'],
              medalsByClub.map(c => [c.club, c.ligue, String(c.gold), String(c.silver), String(c.bronze), String(c.total), String(c.athletes)])
            )} />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-navy-50/60">
                  <th className="text-center px-3 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide w-8">#</th>
                  <th className="text-left px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide">Club</th>
                  <th className="text-center px-3 py-3 text-xs font-600 text-yellow-600 uppercase tracking-wide">🥇</th>
                  <th className="text-center px-3 py-3 text-xs font-600 text-slate-500 uppercase tracking-wide">🥈</th>
                  <th className="text-center px-3 py-3 text-xs font-600 text-orange-600 uppercase tracking-wide">🥉</th>
                  <th className="text-center px-3 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide">Total</th>
                  <th className="text-center px-3 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide hidden md:table-cell">Athlètes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-50">
                {medalsByClub.map((c, i) => (
                  <tr key={i} className="hover:bg-navy-50/40 transition-colors">
                    <td className="px-3 py-3 text-center">
                      {i < 3 ? (
                        <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-800 ${i === 0 ? 'bg-yellow-100 text-yellow-700' : i === 1 ? 'bg-slate-100 text-slate-600' : 'bg-orange-100 text-orange-700'}`}>{i + 1}</span>
                      ) : (
                        <span className="text-xs text-navy-400 font-600">{i + 1}</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-600 text-navy-800 text-sm">{c.club}</p>
                      <p className="text-xs text-navy-400">{c.ligue}</p>
                    </td>
                    <td className="px-3 py-3 text-center font-700 text-yellow-700">{c.gold}</td>
                    <td className="px-3 py-3 text-center font-700 text-slate-500">{c.silver}</td>
                    <td className="px-3 py-3 text-center font-700 text-orange-600">{c.bronze}</td>
                    <td className="px-3 py-3 text-center">
                      <span className="px-2 py-0.5 rounded-md bg-navy-100 text-navy-700 text-xs font-700">{c.total}</span>
                    </td>
                    <td className="px-3 py-3 text-center text-navy-600 text-xs font-500 hidden md:table-cell">{c.athletes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Rankings table */}
      <div className="bg-white rounded-xl border border-navy-100 card-shadow-sm overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 py-4 border-b border-navy-100">
          <h3 className="text-sm font-700 text-navy-800">Classement National des Athlètes</h3>
          <div className="flex items-center gap-2">
            <div className="flex gap-1">
              {categories.map(cat => (
                <button
                  key={cat}
                  onClick={() => setFilterCat(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-600 transition-all duration-150 ${filterCat === cat ? 'gradient-orange text-white' : 'bg-navy-50 text-navy-600 hover:bg-navy-100'}`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <ExportButton label="Exporter" onClick={() => exportCSV('classement_athletes.csv',
              ['Rang', 'Nom', 'Club', 'Ceinture', 'Catégorie', 'Or', 'Argent', 'Bronze', 'Points'],
              filtered.map(a => [String(a.rank), a.name, a.club, a.belt, a.category, String(a.gold), String(a.silver), String(a.bronze), String(a.points)])
            )} />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-navy-50/60">
                <th className="text-center px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide w-12">#</th>
                <th className="text-left px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide">Athlète</th>
                <th className="text-left px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide hidden md:table-cell">Catégorie</th>
                <th className="text-center px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide">🥇</th>
                <th className="text-center px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide">🥈</th>
                <th className="text-center px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide">🥉</th>
                <th className="text-right px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide">Points</th>
                <th className="text-center px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide w-10">↕</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy-50">
              {filtered.map((a) => (
                <tr key={a.rank} className="hover:bg-navy-50/40 transition-colors">
                  <td className="px-4 py-3 text-center">
                    {a.rank <= 3 ? (
                      <span className={`inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-800 ${a.rank === 1 ? 'bg-yellow-100 text-yellow-700' : a.rank === 2 ? 'bg-slate-100 text-slate-600' : 'bg-orange-100 text-orange-700'}`}>
                        {a.rank}
                      </span>
                    ) : (
                      <span className="text-xs font-600 text-navy-500">{a.rank}</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-600 text-navy-800">{a.name}</p>
                    <p className="text-xs text-navy-400">{a.club} · {a.belt}</p>
                  </td>
                  <td className="px-4 py-3 text-xs text-navy-600 hidden md:table-cell">{a.category}</td>
                  <td className="px-4 py-3 text-center font-700 text-yellow-700">{a.gold}</td>
                  <td className="px-4 py-3 text-center font-700 text-slate-500">{a.silver}</td>
                  <td className="px-4 py-3 text-center font-700 text-orange-600">{a.bronze}</td>
                  <td className="px-4 py-3 text-right font-800 text-navy-900">{a.points.toLocaleString()}</td>
                  <td className="px-4 py-3 text-center"><TrendIcon trend={a.trend} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ─── Section: Arbitre Performance ────────────────────────────────────────────

function ArbitrePerformanceSection() {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Arbitres Actifs', value: '42', sub: 'Saison 2025–2026', icon: Shield, color: 'text-primary-600', bg: 'bg-primary-50' },
          { label: 'Taux Confirmation', value: '91.4%', sub: 'Désignations confirmées', icon: CheckCircle2, color: 'text-green-600', bg: 'bg-green-50' },
          { label: 'Score Moyen', value: '4.4/5', sub: 'Évaluation performance', icon: Star, color: 'text-yellow-600', bg: 'bg-yellow-50' },
          { label: 'Incidents Signalés', value: '2', sub: 'Sur 76 assignations', icon: AlertCircle, color: 'text-red-500', bg: 'bg-red-50' },
        ].map((kpi, i) => (
          <div key={i} className="bg-white rounded-xl border border-navy-100 p-4 card-shadow-sm">
            <div className={`w-9 h-9 rounded-lg ${kpi.bg} flex items-center justify-center mb-3`}>
              <kpi.icon size={18} className={kpi.color} />
            </div>
            <p className="text-2xl font-800 text-navy-900">{kpi.value}</p>
            <p className="text-sm font-600 text-navy-700 mt-0.5">{kpi.label}</p>
            <p className="text-xs text-navy-400 mt-0.5">{kpi.sub}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <div className="lg:col-span-2 bg-white rounded-xl border border-navy-100 p-5 card-shadow-sm">
          <h3 className="text-sm font-700 text-navy-800 mb-4">Assignations vs Confirmées</h3>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={arbitreChartData} barSize={10} barGap={3}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 9, fill: '#64748b' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="Assignations" fill="#cbd5e1" radius={[3,3,0,0]} />
              <Bar dataKey="Confirmées"   fill="#e85d04" radius={[3,3,0,0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="lg:col-span-3 bg-white rounded-xl border border-navy-100 card-shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-navy-100">
            <h3 className="text-sm font-700 text-navy-800">Performance des Arbitres</h3>
            <ExportButton label="Exporter" onClick={() => exportCSV('performance_arbitres.csv',
              ['Nom', 'Grade', 'Assignations', 'Confirmées', 'Score Moyen', 'Incidents'],
              arbitrePerformance.map(a => [a.name, a.grade, String(a.assignments), String(a.confirmed), String(a.avgScore), String(a.incidents)])
            )} />
          </div>
          <div className="divide-y divide-navy-50">
            {arbitrePerformance.map((a, i) => (
              <div key={i} className="flex items-center gap-3 px-5 py-3 hover:bg-navy-50/50 transition-colors">
                <div className="w-8 h-8 rounded-full gradient-navy flex items-center justify-center shrink-0">
                  <span className="text-xs font-700 text-white">{a.name.split(' ').map(n => n[0]).join('')}</span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-600 text-navy-800">{a.name}</p>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-xs text-navy-400">{a.grade}</span>
                    <div className="flex gap-1">
                      {a.specialties.map(s => (
                        <span key={s} className="px-1.5 py-0.5 rounded text-[10px] font-600 bg-navy-100 text-navy-600">{s}</span>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <StarRating score={a.avgScore} />
                  <p className="text-xs text-navy-400 mt-0.5">{a.confirmed}/{a.assignments} confirmées</p>
                </div>
                {a.incidents > 0 && (
                  <div className="w-5 h-5 rounded-full bg-red-100 flex items-center justify-center shrink-0" title={`${a.incidents} incident(s)`}>
                    <AlertCircle size={11} className="text-red-500" />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── NEW: Section: Downloadable Report Summaries ──────────────────────────────

interface ReportSummaryCard {
  id: string;
  title: string;
  description: string;
  icon: React.ElementType;
  iconColor: string;
  iconBg: string;
  stats: { label: string; value: string }[];
  csvHeaders: string[];
  csvRows: string[][];
  pdfTitle: string;
}

function ReportSummariesSection() {
  const [downloading, setDownloading] = useState<string | null>(null);

  const handleDownload = (type: 'csv' | 'pdf', card: ReportSummaryCard) => {
    setDownloading(`${card.id}-${type}`);
    setTimeout(() => {
      if (type === 'csv') {
        exportCSV(`${card.id}_rapport.csv`, card.csvHeaders, card.csvRows);
      } else {
        exportPDF(card.pdfTitle, card.csvHeaders, card.csvRows);
      }
      setDownloading(null);
    }, 400);
  };

  const reportCards: ReportSummaryCard[] = [
    {
      id: 'competitions',
      title: 'Rapport Compétitions',
      description: 'Statistiques complètes des tournois, participants et résultats par discipline pour la saison 2025–2026.',
      icon: Trophy,
      iconColor: 'text-primary-600',
      iconBg: 'bg-primary-50',
      stats: [
        { label: 'Compétitions', value: '27' },
        { label: 'Participants', value: '4 940' },
        { label: 'Médailles', value: '592' },
        { label: 'Complétion', value: '63%' },
      ],
      csvHeaders: ['Discipline', 'Total', 'Terminées', 'En cours', 'À venir', 'Participants', 'Médailles'],
      csvRows: competitionStats.map(c => [c.name, String(c.total), String(c.completed), String(c.ongoing), String(c.upcoming), String(c.participants), String(c.medals)]),
      pdfTitle: 'Rapport Compétitions — Saison 2025–2026',
    },
    {
      id: 'grades',
      title: 'Rapport Passages de Grade',
      description: 'Taux de réussite par ceinture et par club, évolution sur la saison avec comparaison année précédente.',
      icon: Award,
      iconColor: 'text-purple-600',
      iconBg: 'bg-purple-50',
      stats: [
        { label: 'Candidats', value: '622' },
        { label: 'Taux global', value: '76.8%' },
        { label: 'Examens', value: '34' },
        { label: 'Clubs', value: '18' },
      ],
      csvHeaders: ['Ceinture', 'Candidats', 'Reçus', 'Taux (%)', 'Tendance'],
      csvRows: beltPassRates.map(b => [b.belt, String(b.candidates), String(b.passed), String(b.rate), b.trend]),
      pdfTitle: 'Rapport Passages de Grade — Saison 2025–2026',
    },
    {
      id: 'medals',
      title: 'Rapport Palmarès Clubs',
      description: 'Décompte des médailles par club et par ligue, classement général et performance par discipline.',
      icon: Medal,
      iconColor: 'text-yellow-600',
      iconBg: 'bg-yellow-50',
      stats: [
        { label: 'Clubs', value: '8' },
        { label: 'Total médailles', value: '212' },
        { label: 'Médailles Or', value: '76' },
        { label: 'Ligues', value: '7' },
      ],
      csvHeaders: ['Club', 'Ligue', 'Or', 'Argent', 'Bronze', 'Total', 'Athlètes', 'Événements'],
      csvRows: medalsByClub.map(c => [c.club, c.ligue, String(c.gold), String(c.silver), String(c.bronze), String(c.total), String(c.athletes), String(c.events)]),
      pdfTitle: 'Rapport Palmarès par Club — Saison 2025–2026',
    },
    {
      id: 'rankings',
      title: 'Rapport Classements Athlètes',
      description: 'Classement national complet avec progression des points, médailles et catégories de compétition.',
      icon: TrendingUp,
      iconColor: 'text-green-600',
      iconBg: 'bg-green-50',
      stats: [
        { label: 'Athlètes classés', value: '284' },
        { label: 'Médailles Or', value: '94' },
        { label: 'Catégories', value: '22' },
        { label: 'Clubs', value: '18' },
      ],
      csvHeaders: ['Rang', 'Nom', 'Club', 'Ceinture', 'Catégorie', 'Or', 'Argent', 'Bronze', 'Points'],
      csvRows: athleteRankings.map(a => [String(a.rank), a.name, a.club, a.belt, a.category, String(a.gold), String(a.silver), String(a.bronze), String(a.points)]),
      pdfTitle: 'Classement National des Athlètes — Saison 2025–2026',
    },
    {
      id: 'arbitres',
      title: 'Rapport Performance Arbitres',
      description: 'Évaluation des arbitres actifs : taux de confirmation, scores de performance et incidents signalés.',
      icon: Shield,
      iconColor: 'text-blue-600',
      iconBg: 'bg-blue-50',
      stats: [
        { label: 'Arbitres actifs', value: '42' },
        { label: 'Taux confirmation', value: '91.4%' },
        { label: 'Score moyen', value: '4.4/5' },
        { label: 'Incidents', value: '2' },
      ],
      csvHeaders: ['Nom', 'Grade', 'Assignations', 'Confirmées', 'Score', 'Incidents'],
      csvRows: arbitrePerformance.map(a => [a.name, a.grade, String(a.assignments), String(a.confirmed), String(a.avgScore), String(a.incidents)]),
      pdfTitle: 'Rapport Performance Arbitres — Saison 2025–2026',
    },
    {
      id: 'progression',
      title: 'Rapport Progression Athlètes',
      description: 'Évolution mensuelle des points des meilleurs athlètes sur la saison avec analyse de tendance.',
      icon: Activity,
      iconColor: 'text-secondary-600',
      iconBg: 'bg-secondary-50',
      stats: [
        { label: 'Athlètes suivis', value: '4' },
        { label: 'Mois couverts', value: '7' },
        { label: 'Points max', value: '1 240' },
        { label: 'Progression moy.', value: '+51%' },
      ],
      csvHeaders: ['Mois', 'Yassine B.', 'Amira T.', 'Khalil M.', 'Sana B.'],
      csvRows: athleteProgressionData.map(d => [d.month, String(d['Yassine B.']), String(d['Amira T.']), String(d['Khalil M.']), String(d['Sana B.'])]),
      pdfTitle: 'Rapport Progression des Athlètes — Saison 2025–2026',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header info */}
      <div className="bg-white rounded-xl border border-navy-100 p-5 card-shadow-sm">
        <div className="flex items-start gap-4">
          <div className="w-10 h-10 rounded-xl bg-primary-50 flex items-center justify-center shrink-0">
            <Package size={20} className="text-primary-600" />
          </div>
          <div className="flex-1">
            <h3 className="text-sm font-700 text-navy-800">Résumés de Rapports Téléchargeables</h3>
            <p className="text-xs text-navy-500 mt-1 leading-relaxed">
              Téléchargez les rapports complets de la saison 2025–2026 en format CSV (données brutes) ou PDF (mise en page imprimable). Chaque rapport inclut toutes les données filtrées selon votre rôle.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy-50 text-navy-600 text-xs font-600 border border-navy-200">
              <Calendar size={12} />
              Saison 2025–2026
            </div>
          </div>
        </div>
      </div>

      {/* Report cards grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {reportCards.map(card => (
          <div key={card.id} className="bg-white rounded-xl border border-navy-100 card-shadow-sm overflow-hidden hover:border-navy-200 transition-colors">
            {/* Card header */}
            <div className="p-5 pb-4">
              <div className="flex items-start gap-3 mb-3">
                <div className={`w-9 h-9 rounded-lg ${card.iconBg} flex items-center justify-center shrink-0`}>
                  <card.icon size={18} className={card.iconColor} />
                </div>
                <div className="flex-1 min-w-0">
                  <h4 className="text-sm font-700 text-navy-800 leading-tight">{card.title}</h4>
                  <p className="text-xs text-navy-400 mt-1 leading-relaxed">{card.description}</p>
                </div>
              </div>

              {/* Mini stats */}
              <div className="grid grid-cols-2 gap-2 mt-4">
                {card.stats.map((s, i) => (
                  <div key={i} className="bg-navy-50/60 rounded-lg px-3 py-2">
                    <p className="text-xs font-700 text-navy-800">{s.value}</p>
                    <p className="text-[10px] text-navy-400 mt-0.5">{s.label}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Download actions */}
            <div className="px-5 pb-5 flex gap-2">
              <button
                onClick={() => handleDownload('csv', card)}
                disabled={downloading === `${card.id}-csv`}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-navy-200 bg-white text-navy-600 text-xs font-600 hover:bg-navy-50 hover:border-navy-300 transition-all duration-150 active:scale-95 disabled:opacity-60"
              >
                {downloading === `${card.id}-csv` ? (
                  <span className="w-3 h-3 border-2 border-navy-400 border-t-transparent rounded-full animate-spin" />
                ) : (
                  <Download size={12} />
                )}
                CSV
              </button>
              <button
                onClick={() => handleDownload('pdf', card)}
                disabled={downloading === `${card.id}-pdf`}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-primary-200 bg-primary-50 text-primary-700 text-xs font-600 hover:bg-primary-100 transition-all duration-150 active:scale-95 disabled:opacity-60"
              >
                {downloading === `${card.id}-pdf` ? (
                  <span className="w-3 h-3 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
                ) : (
                  <Printer size={12} />
                )}
                PDF
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Bulk download */}
      <div className="bg-gradient-to-r from-navy-900 to-navy-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-700 text-white">Télécharger tous les rapports</h3>
          <p className="text-xs text-navy-300 mt-1">Pack complet de la saison 2025–2026 — 6 rapports en CSV</p>
        </div>
        <button
          onClick={() => {
            reportCards.forEach((card, i) => {
              setTimeout(() => exportCSV(`${card.id}_rapport.csv`, card.csvHeaders, card.csvRows), i * 200);
            });
          }}
          className="flex items-center gap-2 px-5 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all duration-150 active:scale-95 shrink-0"
        >
          <Download size={15} />
          Tout télécharger (CSV)
        </button>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function ReportsPage() {
  const [role, setRole] = useState<RoleKey>('Fédération');
  const [activeTab, setActiveTab] = useState<ReportTab>('competitions');
  const [roleDropOpen, setRoleDropOpen] = useState(false);

  const availableTabs = roleConfig[role].tabs;
  const currentTab = availableTabs.includes(activeTab) ? activeTab : availableTabs[0];

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />

      {/* Header Banner */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 left-1/4 w-96 h-96 bg-primary-500 rounded-full blur-3xl" />
          <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-secondary-600 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8 lg:py-12">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex items-center gap-2 mb-3">
                <span className="px-3 py-1 rounded-full bg-primary-500/20 text-primary-300 text-xs font-600 border border-primary-500/30">
                  Saison 2025–2026
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-800 text-white leading-tight">
                Rapports &amp; Statistiques
                <span className="block text-gradient-orange">Tableau de Bord Analytique</span>
              </h1>
              <p className="mt-2 text-navy-300 text-sm max-w-xl">
                Statistiques compétitions, progression athlètes, taux de réussite grades, palmarès clubs et rapports téléchargeables.
              </p>
            </div>
            {/* Role selector */}
            <div className="relative self-start lg:self-auto">
              <button
                onClick={() => setRoleDropOpen(!roleDropOpen)}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl border bg-white/10 border-white/20 text-white text-sm font-600 hover:bg-white/20 transition-all duration-150 min-w-[140px] sm:min-w-[160px] justify-between"
              >
                <div className="flex items-center gap-2">
                  <Shield size={15} />
                  <span>{role}</span>
                </div>
                <ChevronDown size={14} className={`transition-transform duration-150 ${roleDropOpen ? 'rotate-180' : ''}`} />
              </button>
              {roleDropOpen && (
                <div className="absolute left-0 lg:right-0 lg:left-auto top-full mt-2 w-48 bg-white rounded-xl border border-navy-200 card-shadow-md z-50 animate-fade-in overflow-hidden">
                  {ROLES.map(r => (
                    <button
                      key={r}
                      onClick={() => { setRole(r); setRoleDropOpen(false); setActiveTab(roleConfig[r].tabs[0]); }}
                      className={`w-full text-left px-4 py-2.5 text-sm font-500 transition-colors hover:bg-navy-50 ${role === r ? 'bg-primary-50 text-primary-700 font-600' : 'text-navy-700'}`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6 sm:py-8">
        {/* Role access info */}
        <div className={`flex items-start sm:items-center gap-2 px-4 py-2.5 rounded-xl border mb-5 sm:mb-6 ${roleConfig[role].bg} ${roleConfig[role].border}`}>
          <Shield size={14} className={`${roleConfig[role].color} shrink-0 mt-0.5 sm:mt-0`} />
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between flex-1 gap-1 sm:gap-0">
            <span className={`text-sm font-600 ${roleConfig[role].color}`}>
              Vue {role} — {availableTabs.length} rapport{availableTabs.length > 1 ? 's' : ''} disponible{availableTabs.length > 1 ? 's' : ''}
            </span>
            <span className="text-xs text-navy-400 hidden sm:block">
              {availableTabs.map(t => tabLabels[t]).join(' · ')}
            </span>
          </div>
        </div>

        {/* Tabs — scrollable on mobile */}
        <div className="flex gap-1 bg-white rounded-xl border border-navy-100 p-1 mb-5 sm:mb-6 overflow-x-auto card-shadow-sm">
          {availableTabs.map(tab => {
            const TabIcon = tabIcons[tab];
            const isActive = currentTab === tab;
            return (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-lg text-xs sm:text-sm font-600 whitespace-nowrap transition-all duration-150 flex-shrink-0 sm:flex-1 justify-center ${isActive ? 'gradient-orange text-white card-shadow-sm' : 'text-navy-600 hover:bg-navy-50'}`}
              >
                <TabIcon size={14} />
                <span className="hidden sm:inline">{tabLabels[tab]}</span>
                <span className="sm:hidden">{tab === 'competitions' ? 'Compét.' : tab === 'grades' ? 'Grades' : tab === 'rankings' ? 'Classem.' : tab === 'arbitres' ? 'Arbitres' : 'Résumés'}</span>
              </button>
            );
          })}
        </div>

        {/* Tab content */}
        {currentTab === 'competitions' && <CompetitionStatsSection />}
        {currentTab === 'grades'       && <GradePassRatesSection />}
        {currentTab === 'rankings'     && <AthleteRankingsSection />}
        {currentTab === 'arbitres'     && <ArbitrePerformanceSection />}
        {currentTab === 'summaries'    && <ReportSummariesSection />}
      </div>
    </div>
  );
}
