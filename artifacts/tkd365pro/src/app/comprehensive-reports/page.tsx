'use client';
import React, { useState } from 'react';
import TopBar from '@/components/TopBar';
import { Trophy, Users, DollarSign, Award, Download, FileText, Filter, TrendingUp, BarChart2, Calendar, CheckCircle2, AlertCircle, Printer, Package, Medal, Target, Banknote, Receipt, ClipboardList, UserCheck, Tag, ArrowUp, ArrowDown, Minus, RefreshCw } from 'lucide-react';
import { XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend, Line, PieChart as RechartsPie, Pie, Cell, AreaChart, Area } from 'recharts';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type ReportSection = 'competitions' | 'athletes' | 'financial' | 'certifications' | 'participants';

// ─── Mock Data ────────────────────────────────────────────────────────────────

const events = [
  { id: 'e1', name: 'Championnat National Kyorugi 2026', type: 'Kyorugi', date: '2026-03-15', location: 'Tunis', status: 'Terminé', participants: 312, categories: 18, revenue: 15600, expenses: 9800, certIssued: 56 },
  { id: 'e2', name: 'Coupe Nationale Poomsae 2026', type: 'Poomsae', date: '2026-02-20', location: 'Sfax', status: 'Terminé', participants: 248, categories: 12, revenue: 12400, expenses: 7200, certIssued: 48 },
  { id: 'e3', name: 'Open International Casse', type: 'Casse', date: '2026-01-18', location: 'Sousse', status: 'Terminé', participants: 186, categories: 8, revenue: 9300, expenses: 5800, certIssued: 32 },
  { id: 'e4', name: 'Championnat Régional Ligue Tunis', type: 'Kyorugi', date: '2026-04-05', location: 'Tunis', status: 'En cours', participants: 198, categories: 14, revenue: 9900, expenses: 6200, certIssued: 0 },
  { id: 'e5', name: 'Tournoi Jeunes Espoirs', type: 'Kyorugi', date: '2026-04-20', location: 'Bizerte', status: 'À venir', participants: 0, categories: 10, revenue: 0, expenses: 2100, certIssued: 0 },
  { id: 'e6', name: 'Examen Grades Dan 2026', type: 'Grades', date: '2026-03-28', location: 'Tunis', status: 'Terminé', participants: 94, categories: 5, revenue: 4700, expenses: 1800, certIssued: 71 },
];

const categories = [
  { id: 'c1', name: 'Senior -58kg', type: 'Kyorugi', gender: 'Masculin', athletes: 24, registered: 22, checkedIn: 20, medals: { gold: 1, silver: 1, bronze: 2 } },
  { id: 'c2', name: 'Senior -68kg', type: 'Kyorugi', gender: 'Masculin', athletes: 28, registered: 26, checkedIn: 25, medals: { gold: 1, silver: 1, bronze: 2 } },
  { id: 'c3', name: 'Senior -57kg', type: 'Kyorugi', gender: 'Féminin', athletes: 18, registered: 17, checkedIn: 16, medals: { gold: 1, silver: 1, bronze: 2 } },
  { id: 'c4', name: 'U21 -74kg', type: 'Kyorugi', gender: 'Masculin', athletes: 22, registered: 20, checkedIn: 19, medals: { gold: 1, silver: 1, bronze: 2 } },
  { id: 'c5', name: 'U18 -49kg', type: 'Kyorugi', gender: 'Féminin', athletes: 16, registered: 15, checkedIn: 14, medals: { gold: 1, silver: 1, bronze: 2 } },
  { id: 'c6', name: 'Poomsae Senior Individuel', type: 'Poomsae', gender: 'Mixte', athletes: 42, registered: 40, checkedIn: 38, medals: { gold: 1, silver: 1, bronze: 2 } },
  { id: 'c7', name: 'Poomsae U18 Paire', type: 'Poomsae', gender: 'Mixte', athletes: 30, registered: 28, checkedIn: 26, medals: { gold: 1, silver: 1, bronze: 2 } },
  { id: 'c8', name: 'Casse Technique', type: 'Casse', gender: 'Mixte', athletes: 38, registered: 35, checkedIn: 33, medals: { gold: 1, silver: 1, bronze: 2 } },
];

const athleteStats = [
  { name: 'Yassine Ben Ali', club: 'Club Étoile Tunis', ligue: 'Ligue Tunis', belt: '2e Dan', events: 8, wins: 6, losses: 2, gold: 3, silver: 1, bronze: 0, points: 1240, certCount: 4 },
  { name: 'Amira Trabelsi', club: 'Club Sfax TKD', ligue: 'Ligue Sud', belt: '1er Dan', events: 7, wins: 5, losses: 2, gold: 2, silver: 2, bronze: 1, points: 1180, certCount: 3 },
  { name: 'Khalil Mansouri', club: 'Club Espoir Bizerte', ligue: 'Ligue Nord', belt: '2e Dan', events: 6, wins: 4, losses: 2, gold: 2, silver: 1, bronze: 2, points: 1050, certCount: 3 },
  { name: 'Sana Bouazizi', club: 'Club Nabeul Sport', ligue: 'Ligue Cap Bon', belt: '1er Dan', events: 7, wins: 4, losses: 3, gold: 2, silver: 0, bronze: 3, points: 980, certCount: 2 },
  { name: 'Mehdi Chaabane', club: 'Club Sousse Elite', ligue: 'Ligue Centre', belt: '3e Dan', events: 5, wins: 3, losses: 2, gold: 1, silver: 3, bronze: 1, points: 920, certCount: 5 },
  { name: 'Fatma Jebali', club: 'Club Étoile Tunis', ligue: 'Ligue Tunis', belt: '1er Dan', events: 6, wins: 3, losses: 3, gold: 1, silver: 2, bronze: 2, points: 860, certCount: 2 },
  { name: 'Omar Khelifi', club: 'Club Gabès TKD', ligue: 'Ligue Sud-Est', belt: '2e Dan', events: 5, wins: 3, losses: 2, gold: 1, silver: 1, bronze: 2, points: 810, certCount: 3 },
  { name: 'Rania Hamdi', club: 'Club Monastir', ligue: 'Ligue Centre', belt: '1er Dan', events: 5, wins: 3, losses: 2, gold: 1, silver: 1, bronze: 2, points: 760, certCount: 2 },
];

const financialMonthly = [
  { month: 'Oct', recettes: 8200, depenses: 5100, net: 3100 },
  { month: 'Nov', recettes: 11400, depenses: 6800, net: 4600 },
  { month: 'Déc', recettes: 7600, depenses: 4200, net: 3400 },
  { month: 'Jan', recettes: 9300, depenses: 5800, net: 3500 },
  { month: 'Fév', recettes: 12400, depenses: 7200, net: 5200 },
  { month: 'Mar', recettes: 20300, depenses: 11600, net: 8700 },
  { month: 'Avr', recettes: 9900, depenses: 6200, net: 3700 },
];

const financialByCategory = [
  { category: 'Inscriptions', amount: 38200, pct: 49 },
  { category: 'Licences', amount: 18600, pct: 24 },
  { category: 'Passages Grade', amount: 9400, pct: 12 },
  { category: 'Sponsors', amount: 7800, pct: 10 },
  { category: 'Autres', amount: 3900, pct: 5 },
];

const expensesByCategory = [
  { category: 'Arbitres & Staff', amount: 18400, pct: 44 },
  { category: 'Locations Salles', amount: 9800, pct: 23 },
  { category: 'Équipements', amount: 6200, pct: 15 },
  { category: 'Communication', amount: 4100, pct: 10 },
  { category: 'Divers', amount: 3400, pct: 8 },
];

const PIE_COLORS = ['#e85d04', '#7c3aed', '#1d4ed8', '#16a34a', '#ca8a04'];

const certifications = [
  { event: 'Championnat National Kyorugi 2026', type: 'Médaille Or', issued: 18, pending: 0, total: 18 },
  { event: 'Championnat National Kyorugi 2026', type: 'Médaille Argent', issued: 18, pending: 0, total: 18 },
  { event: 'Championnat National Kyorugi 2026', type: 'Médaille Bronze', issued: 20, pending: 0, total: 20 },
  { event: 'Coupe Nationale Poomsae 2026', type: 'Médaille Or', issued: 12, pending: 0, total: 12 },
  { event: 'Coupe Nationale Poomsae 2026', type: 'Médaille Argent', issued: 12, pending: 0, total: 12 },
  { event: 'Coupe Nationale Poomsae 2026', type: 'Médaille Bronze', issued: 24, pending: 0, total: 24 },
  { event: 'Examen Grades Dan 2026', type: 'Certificat 1er Dan', issued: 38, pending: 2, total: 40 },
  { event: 'Examen Grades Dan 2026', type: 'Certificat 2e Dan', issued: 21, pending: 1, total: 22 },
  { event: 'Examen Grades Dan 2026', type: 'Certificat 3e Dan', issued: 10, pending: 0, total: 10 },
  { event: 'Open International Casse', type: 'Diplôme Participation', issued: 186, pending: 0, total: 186 },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function exportCSV(filename: string, headers: string[], rows: string[][]) {
  const bom = '\uFEFF';
  const csv = bom + [headers.join(','), ...rows.map(r => r.map(c => `"${c}"`).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

function exportPDF(title: string, headers: string[], rows: string[][]) {
  const tableRows = rows.map(r =>
    `<tr>${r.map(c => `<td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;font-size:11px;">${c}</td>`).join('')}</tr>`
  ).join('');
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title>
  <style>body{font-family:sans-serif;padding:24px;color:#1e293b}h1{font-size:18px;margin-bottom:4px}p.sub{font-size:11px;color:#64748b;margin-bottom:16px}table{width:100%;border-collapse:collapse}th{background:#f8fafc;padding:8px 10px;text-align:left;font-size:10px;text-transform:uppercase;letter-spacing:.05em;color:#64748b;border-bottom:2px solid #e2e8f0}</style>
  </head><body><h1>${title}</h1><p class="sub">Généré le ${new Date().toLocaleDateString('fr-FR')} — TKD365</p>
  <table><thead><tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${tableRows}</tbody></table>
  <script>window.onload=()=>{window.print()}<\/script></body></html>`;
  const w = window.open('', '_blank');
  if (w) { w.document.write(html); w.document.close(); }
}

function TrendBadge({ value, suffix = '' }: { value: number; suffix?: string }) {
  const isPos = value > 0;
  const isNeg = value < 0;
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-600 ${isPos ? 'text-green-600' : isNeg ? 'text-red-500' : 'text-navy-400'}`}>
      {isPos ? <ArrowUp size={11} /> : isNeg ? <ArrowDown size={11} /> : <Minus size={11} />}
      {Math.abs(value)}{suffix}
    </span>
  );
}

function KpiCard({ label, value, sub, icon: Icon, color, bg, trend }: {
  label: string; value: string; sub: string; icon: React.ElementType;
  color: string; bg: string; trend?: number;
}) {
  return (
    <div className="bg-white rounded-xl border border-navy-100 p-4 card-shadow-sm">
      <div className={`w-9 h-9 rounded-lg ${bg} flex items-center justify-center mb-3`}>
        <Icon size={18} className={color} />
      </div>
      <p className="text-2xl font-800 text-navy-900">{value}</p>
      <p className="text-sm font-600 text-navy-700 mt-0.5">{label}</p>
      <div className="flex items-center justify-between mt-0.5">
        <p className="text-xs text-navy-400">{sub}</p>
        {trend !== undefined && <TrendBadge value={trend} suffix="%" />}
      </div>
    </div>
  );
}

// ─── Section: Competition Summaries ──────────────────────────────────────────

function CompetitionSummariesSection() {
  const [selectedEvent, setSelectedEvent] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('Tous');

  const filtered = events.filter(e =>
    (typeFilter === 'Tous' || e.type === typeFilter) &&
    (selectedEvent === 'all' || e.id === selectedEvent)
  );

  const totalParticipants = filtered.reduce((s, e) => s + e.participants, 0);
  const totalRevenue = filtered.reduce((s, e) => s + e.revenue, 0);
  const totalCerts = filtered.reduce((s, e) => s + e.certIssued, 0);
  const completedCount = filtered.filter(e => e.status === 'Terminé').length;

  const statusColor: Record<string, string> = {
    'Terminé': 'bg-green-100 text-green-700',
    'En cours': 'bg-secondary-100 text-secondary-700',
    'À venir': 'bg-blue-100 text-blue-700',
  };

  const typeColor: Record<string, string> = {
    'Kyorugi': 'bg-primary-100 text-primary-700',
    'Poomsae': 'bg-purple-100 text-purple-700',
    'Casse': 'bg-yellow-100 text-yellow-700',
    'Grades': 'bg-green-100 text-green-700',
  };

  return (
    <div className="space-y-6">
      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Événements" value={String(filtered.length)} sub={`${completedCount} terminés`} icon={Trophy} color="text-primary-600" bg="bg-primary-50" trend={8} />
        <KpiCard label="Participants" value={totalParticipants.toLocaleString()} sub="Toutes disciplines" icon={Users} color="text-purple-600" bg="bg-purple-50" trend={12} />
        <KpiCard label="Recettes Totales" value={`${(totalRevenue / 1000).toFixed(1)}k DT`} sub="Frais d'inscription" icon={DollarSign} color="text-green-600" bg="bg-green-50" trend={15} />
        <KpiCard label="Certificats Émis" value={String(totalCerts)} sub="Médailles + diplômes" icon={Award} color="text-secondary-600" bg="bg-secondary-50" trend={6} />
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-navy-100 p-4 card-shadow-sm flex flex-wrap gap-3 items-center">
        <div className="flex items-center gap-2 text-sm font-600 text-navy-600">
          <Filter size={14} />
          Filtres :
        </div>
        <div className="flex gap-2 flex-wrap">
          {['Tous', 'Kyorugi', 'Poomsae', 'Casse', 'Grades'].map(t => (
            <button key={t} onClick={() => setTypeFilter(t)}
              className={`px-3 py-1.5 rounded-lg text-xs font-600 transition-all ${typeFilter === t ? 'gradient-orange text-white' : 'border border-navy-200 text-navy-600 hover:bg-navy-50'}`}>
              {t}
            </button>
          ))}
        </div>
        <div className="ml-auto flex gap-2">
          <button onClick={() => exportCSV('competition_summaries.csv',
            ['Événement', 'Type', 'Date', 'Lieu', 'Statut', 'Participants', 'Catégories', 'Recettes (DT)', 'Dépenses (DT)', 'Certificats'],
            filtered.map(e => [e.name, e.type, e.date, e.location, e.status, String(e.participants), String(e.categories), String(e.revenue), String(e.expenses), String(e.certIssued)])
          )} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-navy-200 text-navy-600 text-xs font-600 hover:bg-navy-50 transition-all">
            <Download size={12} /> CSV
          </button>
          <button onClick={() => exportPDF('Résumés Compétitions', 
            ['Événement', 'Type', 'Statut', 'Participants', 'Recettes', 'Certificats'],
            filtered.map(e => [e.name, e.type, e.status, String(e.participants), `${e.revenue} DT`, String(e.certIssued)])
          )} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-primary-200 bg-primary-50 text-primary-700 text-xs font-600 hover:bg-primary-100 transition-all">
            <Printer size={12} /> PDF
          </button>
        </div>
      </div>

      {/* Events table */}
      <div className="bg-white rounded-xl border border-navy-100 card-shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-navy-100 flex items-center justify-between">
          <h3 className="text-sm font-700 text-navy-800">Résumés par Événement</h3>
          <span className="text-xs text-navy-400">{filtered.length} événement{filtered.length > 1 ? 's' : ''}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-navy-50/60">
                {['Événement', 'Type', 'Date', 'Statut', 'Participants', 'Catégories', 'Recettes', 'Dépenses', 'Bénéfice', 'Certificats'].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-navy-50">
              {filtered.map(e => {
                const net = e.revenue - e.expenses;
                return (
                  <tr key={e.id} className="hover:bg-navy-50/40 transition-colors">
                    <td className="px-4 py-3">
                      <p className="font-600 text-navy-800 text-xs leading-tight max-w-[200px]">{e.name}</p>
                      <p className="text-[10px] text-navy-400 mt-0.5">{e.location}</p>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-600 ${typeColor[e.type] || 'bg-navy-100 text-navy-600'}`}>{e.type}</span>
                    </td>
                    <td className="px-4 py-3 text-xs text-navy-600 whitespace-nowrap">{e.date}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-600 ${statusColor[e.status]}`}>{e.status}</span>
                    </td>
                    <td className="px-4 py-3 text-center font-700 text-navy-800">{e.participants || '—'}</td>
                    <td className="px-4 py-3 text-center text-navy-600">{e.categories}</td>
                    <td className="px-4 py-3 text-right font-600 text-green-700">{e.revenue > 0 ? `${e.revenue.toLocaleString()} DT` : '—'}</td>
                    <td className="px-4 py-3 text-right font-600 text-red-600">{e.expenses.toLocaleString()} DT</td>
                    <td className="px-4 py-3 text-right">
                      <span className={`font-700 text-xs ${net > 0 ? 'text-green-700' : 'text-red-600'}`}>
                        {net > 0 ? '+' : ''}{net.toLocaleString()} DT
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      {e.certIssued > 0 ? (
                        <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-700 text-[10px] font-600">{e.certIssued}</span>
                      ) : <span className="text-navy-300 text-xs">—</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Categories breakdown */}
      <div className="bg-white rounded-xl border border-navy-100 card-shadow-sm overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-navy-100">
          <h3 className="text-sm font-700 text-navy-800">Résumé par Catégorie</h3>
          <button onClick={() => exportCSV('categories_summary.csv',
            ['Catégorie', 'Type', 'Genre', 'Inscrits', 'Enregistrés', 'Présents', 'Or', 'Argent', 'Bronze'],
            categories.map(c => [c.name, c.type, c.gender, String(c.athletes), String(c.registered), String(c.checkedIn), String(c.medals.gold), String(c.medals.silver), String(c.medals.bronze)])
          )} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-navy-200 text-navy-600 text-xs font-600 hover:bg-navy-50 transition-all">
            <Download size={12} /> Exporter CSV
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-navy-50/60">
                {['Catégorie', 'Type', 'Genre', 'Inscrits', 'Enregistrés', 'Présents', 'Taux Présence', 'Médailles'].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-navy-50">
              {categories.map(c => {
                const presRate = c.registered > 0 ? Math.round((c.checkedIn / c.registered) * 100) : 0;
                return (
                  <tr key={c.id} className="hover:bg-navy-50/40 transition-colors">
                    <td className="px-4 py-3 font-600 text-navy-800 text-xs">{c.name}</td>
                    <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded text-[10px] font-600 ${c.type === 'Kyorugi' ? 'bg-primary-100 text-primary-700' : c.type === 'Poomsae' ? 'bg-purple-100 text-purple-700' : 'bg-yellow-100 text-yellow-700'}`}>{c.type}</span></td>
                    <td className="px-4 py-3 text-xs text-navy-500">{c.gender}</td>
                    <td className="px-4 py-3 text-center font-600 text-navy-800">{c.athletes}</td>
                    <td className="px-4 py-3 text-center text-navy-600">{c.registered}</td>
                    <td className="px-4 py-3 text-center text-navy-600">{c.checkedIn}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="w-16 h-1.5 bg-navy-100 rounded-full overflow-hidden">
                          <div className={`h-full rounded-full ${presRate >= 90 ? 'bg-green-500' : presRate >= 75 ? 'bg-secondary-500' : 'bg-red-400'}`} style={{ width: `${presRate}%` }} />
                        </div>
                        <span className={`text-xs font-700 ${presRate >= 90 ? 'text-green-700' : presRate >= 75 ? 'text-secondary-700' : 'text-red-600'}`}>{presRate}%</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <span className="px-1.5 py-0.5 rounded bg-yellow-100 text-yellow-700 text-[10px] font-700">{c.medals.gold}🥇</span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-700">{c.medals.silver}🥈</span>
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 text-[10px] font-700">{c.medals.bronze}🥉</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ─── Section: Athlete Statistics Exports ─────────────────────────────────────

function AthleteStatsSection() {
  const [sortBy, setSortBy] = useState<'points' | 'gold' | 'events'>('points');
  const [filterLigue, setFilterLigue] = useState('Toutes');

  const ligues = ['Toutes', ...Array.from(new Set(athleteStats.map(a => a.ligue)))];
  const sorted = [...athleteStats]
    .filter(a => filterLigue === 'Toutes' || a.ligue === filterLigue)
    .sort((a, b) => b[sortBy] - a[sortBy]);

  return (
    <div className="space-y-6">
      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Athlètes Actifs" value="284" sub="Saison 2025–2026" icon={Users} color="text-primary-600" bg="bg-primary-50" trend={9} />
        <KpiCard label="Médailles Or" value="94" sub="Toutes disciplines" icon={Medal} color="text-yellow-600" bg="bg-yellow-50" trend={14} />
        <KpiCard label="Certificats Émis" value="207" sub="Médailles + grades" icon={Award} color="text-purple-600" bg="bg-purple-50" trend={7} />
        <KpiCard label="Clubs Représentés" value="18" sub="Sur 7 ligues" icon={Target} color="text-green-600" bg="bg-green-50" trend={3} />
      </div>

      {/* Filters + export */}
      <div className="bg-white rounded-xl border border-navy-100 p-4 card-shadow-sm flex flex-wrap gap-3 items-center">
        <div className="flex items-center gap-2 text-sm font-600 text-navy-600">
          <Filter size={14} />
          Trier par :
        </div>
        <div className="flex gap-2">
          {[{ key: 'points', label: 'Points' }, { key: 'gold', label: 'Médailles Or' }, { key: 'events', label: 'Événements' }].map(s => (
            <button key={s.key} onClick={() => setSortBy(s.key as any)}
              className={`px-3 py-1.5 rounded-lg text-xs font-600 transition-all ${sortBy === s.key ? 'gradient-orange text-white' : 'border border-navy-200 text-navy-600 hover:bg-navy-50'}`}>
              {s.label}
            </button>
          ))}
        </div>
        <select value={filterLigue} onChange={e => setFilterLigue(e.target.value)}
          className="ml-2 px-3 py-1.5 rounded-lg border border-navy-200 text-xs font-600 text-navy-700 bg-white outline-none focus:border-primary-400">
          {ligues.map(l => <option key={l} value={l}>{l}</option>)}
        </select>
        <div className="ml-auto flex gap-2">
          <button onClick={() => exportCSV('athlete_statistics.csv',
            ['Nom', 'Club', 'Ligue', 'Ceinture', 'Événements', 'Victoires', 'Défaites', 'Or', 'Argent', 'Bronze', 'Points', 'Certificats'],
            sorted.map(a => [a.name, a.club, a.ligue, a.belt, String(a.events), String(a.wins), String(a.losses), String(a.gold), String(a.silver), String(a.bronze), String(a.points), String(a.certCount)])
          )} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-navy-200 text-navy-600 text-xs font-600 hover:bg-navy-50 transition-all">
            <Download size={12} /> CSV
          </button>
          <button onClick={() => exportPDF('Statistiques Athlètes',
            ['Nom', 'Club', 'Ceinture', 'Victoires', 'Or', 'Points'],
            sorted.map(a => [a.name, a.club, a.belt, String(a.wins), String(a.gold), String(a.points)])
          )} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-primary-200 bg-primary-50 text-primary-700 text-xs font-600 hover:bg-primary-100 transition-all">
            <Printer size={12} /> PDF
          </button>
        </div>
      </div>

      {/* Athletes table */}
      <div className="bg-white rounded-xl border border-navy-100 card-shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-navy-100 flex items-center justify-between">
          <h3 className="text-sm font-700 text-navy-800">Statistiques Détaillées par Athlète</h3>
          <span className="text-xs text-navy-400">{sorted.length} athlète{sorted.length > 1 ? 's' : ''}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-navy-50/60">
                {['#', 'Athlète', 'Club / Ligue', 'Ceinture', 'Événements', 'V/D', 'Médailles', 'Points', 'Certificats'].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-navy-50">
              {sorted.map((a, i) => (
                <tr key={a.name} className="hover:bg-navy-50/40 transition-colors">
                  <td className="px-4 py-3 text-xs font-700 text-navy-400">{i + 1}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-full gradient-navy flex items-center justify-center shrink-0">
                        <span className="text-[10px] font-700 text-white">{a.name.split(' ').map(n => n[0]).join('').slice(0, 2)}</span>
                      </div>
                      <span className="font-600 text-navy-800 text-xs">{a.name}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-xs font-500 text-navy-700">{a.club}</p>
                    <p className="text-[10px] text-navy-400">{a.ligue}</p>
                  </td>
                  <td className="px-4 py-3"><span className="px-2 py-0.5 rounded bg-navy-100 text-navy-700 text-[10px] font-600">{a.belt}</span></td>
                  <td className="px-4 py-3 text-center font-600 text-navy-800">{a.events}</td>
                  <td className="px-4 py-3">
                    <span className="text-green-700 font-700 text-xs">{a.wins}</span>
                    <span className="text-navy-300 text-xs mx-1">/</span>
                    <span className="text-red-500 font-700 text-xs">{a.losses}</span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1">
                      <span className="text-xs font-700 text-yellow-600">{a.gold}🥇</span>
                      <span className="text-xs font-700 text-slate-500">{a.silver}🥈</span>
                      <span className="text-xs font-700 text-amber-600">{a.bronze}🥉</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right font-800 text-primary-700">{a.points.toLocaleString()}</td>
                  <td className="px-4 py-3 text-center">
                    <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-700 text-[10px] font-600">{a.certCount}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bulk export panel */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          { title: 'Export Classement National', desc: 'Tous les athlètes classés par points', icon: Medal, color: 'text-yellow-600', bg: 'bg-yellow-50', headers: ['Rang', 'Nom', 'Club', 'Points', 'Or', 'Argent', 'Bronze'], rows: sorted.map((a, i) => [String(i+1), a.name, a.club, String(a.points), String(a.gold), String(a.silver), String(a.bronze)]) },
          { title: 'Export Statistiques Victoires', desc: 'Taux de victoire par athlète', icon: TrendingUp, color: 'text-green-600', bg: 'bg-green-50', headers: ['Nom', 'Club', 'Victoires', 'Défaites', 'Taux (%)'], rows: sorted.map(a => [a.name, a.club, String(a.wins), String(a.losses), String(Math.round(a.wins/(a.wins+a.losses)*100))]) },
          { title: 'Export Certificats Athlètes', desc: 'Nombre de certificats par athlète', icon: Award, color: 'text-purple-600', bg: 'bg-purple-50', headers: ['Nom', 'Club', 'Ceinture', 'Certificats'], rows: sorted.map(a => [a.name, a.club, a.belt, String(a.certCount)]) },
        ].map((card, i) => (
          <div key={i} className="bg-white rounded-xl border border-navy-100 p-4 card-shadow-sm">
            <div className="flex items-start gap-3 mb-3">
              <div className={`w-8 h-8 rounded-lg ${card.bg} flex items-center justify-center shrink-0`}>
                <card.icon size={16} className={card.color} />
              </div>
              <div>
                <h4 className="text-xs font-700 text-navy-800">{card.title}</h4>
                <p className="text-[10px] text-navy-400 mt-0.5">{card.desc}</p>
              </div>
            </div>
            <div className="flex gap-2">
              <button onClick={() => exportCSV(`${card.title.toLowerCase().replace(/ /g, '_')}.csv`, card.headers, card.rows)}
                className="flex-1 flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-navy-200 text-navy-600 text-[10px] font-600 hover:bg-navy-50 transition-all">
                <Download size={10} /> CSV
              </button>
              <button onClick={() => exportPDF(card.title, card.headers, card.rows)}
                className="flex-1 flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-primary-200 bg-primary-50 text-primary-700 text-[10px] font-600 hover:bg-primary-100 transition-all">
                <Printer size={10} /> PDF
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Section: Financial Dashboard ────────────────────────────────────────────

function FinancialDashboardSection() {
  const totalRevenue = financialMonthly.reduce((s, m) => s + m.recettes, 0);
  const totalExpenses = financialMonthly.reduce((s, m) => s + m.depenses, 0);
  const totalNet = totalRevenue - totalExpenses;
  const margin = Math.round((totalNet / totalRevenue) * 100);

  return (
    <div className="space-y-6">
      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Recettes Totales" value={`${(totalRevenue/1000).toFixed(1)}k DT`} sub="Saison 2025–2026" icon={Banknote} color="text-green-600" bg="bg-green-50" trend={15} />
        <KpiCard label="Dépenses Totales" value={`${(totalExpenses/1000).toFixed(1)}k DT`} sub="Toutes charges" icon={Receipt} color="text-red-600" bg="bg-red-50" trend={-8} />
        <KpiCard label="Bénéfice Net" value={`${(totalNet/1000).toFixed(1)}k DT`} sub="Après charges" icon={TrendingUp} color="text-primary-600" bg="bg-primary-50" trend={22} />
        <KpiCard label="Marge Nette" value={`${margin}%`} sub="Ratio bénéfice/recettes" icon={BarChart2} color="text-purple-600" bg="bg-purple-50" trend={5} />
      </div>

      {/* Revenue vs Expenses chart */}
      <div className="bg-white rounded-xl border border-navy-100 p-5 card-shadow-sm">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h3 className="text-sm font-700 text-navy-800">Recettes vs Dépenses — Évolution Mensuelle</h3>
            <p className="text-xs text-navy-400 mt-0.5">Oct 2025 → Avr 2026</p>
          </div>
          <button onClick={() => exportCSV('financial_monthly.csv',
            ['Mois', 'Recettes (DT)', 'Dépenses (DT)', 'Net (DT)'],
            financialMonthly.map(m => [m.month, String(m.recettes), String(m.depenses), String(m.net)])
          )} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-navy-200 text-navy-600 text-xs font-600 hover:bg-navy-50 transition-all">
            <Download size={12} /> CSV
          </button>
        </div>
        <ResponsiveContainer width="100%" height={240}>
          <AreaChart data={financialMonthly} margin={{ top: 4, right: 8, left: -10, bottom: 0 }}>
            <defs>
              <linearGradient id="recGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#16a34a" stopOpacity={0.15} />
                <stop offset="95%" stopColor="#16a34a" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="depGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#dc2626" stopOpacity={0.12} />
                <stop offset="95%" stopColor="#dc2626" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
            <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} tickFormatter={v => `${(v/1000).toFixed(0)}k`} />
            <Tooltip formatter={(v: number) => [`${v.toLocaleString()} DT`]} contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Area type="monotone" dataKey="recettes" name="Recettes" stroke="#16a34a" strokeWidth={2.5} fill="url(#recGrad)" />
            <Area type="monotone" dataKey="depenses" name="Dépenses" stroke="#dc2626" strokeWidth={2.5} fill="url(#depGrad)" />
            <Line type="monotone" dataKey="net" name="Bénéfice Net" stroke="#e85d04" strokeWidth={2} strokeDasharray="5 3" dot={{ r: 3, fill: '#e85d04' }} />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      {/* Revenue + Expense breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Revenue by category */}
        <div className="bg-white rounded-xl border border-navy-100 p-5 card-shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-700 text-navy-800">Recettes par Catégorie</h3>
            <button onClick={() => exportCSV('recettes_categories.csv',
              ['Catégorie', 'Montant (DT)', '% Total'],
              financialByCategory.map(c => [c.category, String(c.amount), `${c.pct}%`])
            )} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-navy-200 text-navy-600 text-[10px] font-600 hover:bg-navy-50 transition-all">
              <Download size={10} /> CSV
            </button>
          </div>
          <div className="flex gap-4 items-center">
            <ResponsiveContainer width={140} height={140}>
              <RechartsPie>
                <Pie data={financialByCategory} dataKey="amount" nameKey="category" cx="50%" cy="50%" outerRadius={60} innerRadius={35}>
                  {financialByCategory.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                </Pie>
                <Tooltip formatter={(v: number) => [`${v.toLocaleString()} DT`]} contentStyle={{ borderRadius: 8, fontSize: 11 }} />
              </RechartsPie>
            </ResponsiveContainer>
            <div className="flex-1 space-y-2">
              {financialByCategory.map((c, i) => (
                <div key={i} className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: PIE_COLORS[i % PIE_COLORS.length] }} />
                  <span className="text-xs text-navy-600 flex-1">{c.category}</span>
                  <span className="text-xs font-700 text-navy-800">{c.amount.toLocaleString()} DT</span>
                  <span className="text-[10px] text-navy-400 w-8 text-right">{c.pct}%</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Expenses by category */}
        <div className="bg-white rounded-xl border border-navy-100 p-5 card-shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-700 text-navy-800">Dépenses par Catégorie</h3>
            <button onClick={() => exportCSV('depenses_categories.csv',
              ['Catégorie', 'Montant (DT)', '% Total'],
              expensesByCategory.map(c => [c.category, String(c.amount), `${c.pct}%`])
            )} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-navy-200 text-navy-600 text-[10px] font-600 hover:bg-navy-50 transition-all">
              <Download size={10} /> CSV
            </button>
          </div>
          <div className="space-y-3">
            {expensesByCategory.map((c, i) => (
              <div key={i} className="flex items-center gap-3">
                <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: PIE_COLORS[i % PIE_COLORS.length] }} />
                <div className="flex-1">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-600 text-navy-700">{c.category}</span>
                    <span className="text-xs font-700 text-navy-800">{c.amount.toLocaleString()} DT</span>
                  </div>
                  <div className="h-1.5 bg-navy-100 rounded-full overflow-hidden">
                    <div className="h-full rounded-full" style={{ width: `${c.pct}%`, backgroundColor: PIE_COLORS[i % PIE_COLORS.length] }} />
                  </div>
                </div>
                <span className="text-[10px] text-navy-400 w-8 text-right">{c.pct}%</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Financial by event */}
      <div className="bg-white rounded-xl border border-navy-100 card-shadow-sm overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-navy-100">
          <h3 className="text-sm font-700 text-navy-800">Tableau Financier par Événement</h3>
          <button onClick={() => exportCSV('financial_by_event.csv',
            ['Événement', 'Type', 'Recettes (DT)', 'Dépenses (DT)', 'Bénéfice (DT)', 'Marge (%)'],
            events.map(e => [e.name, e.type, String(e.revenue), String(e.expenses), String(e.revenue - e.expenses), e.revenue > 0 ? String(Math.round(((e.revenue - e.expenses) / e.revenue) * 100)) : '—'])
          )} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-navy-200 text-navy-600 text-xs font-600 hover:bg-navy-50 transition-all">
            <Download size={12} /> Exporter CSV
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-navy-50/60">
                {['Événement', 'Type', 'Recettes', 'Dépenses', 'Bénéfice', 'Marge'].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-navy-50">
              {events.filter(e => e.revenue > 0 || e.expenses > 0).map(e => {
                const net = e.revenue - e.expenses;
                const margin = e.revenue > 0 ? Math.round((net / e.revenue) * 100) : null;
                return (
                  <tr key={e.id} className="hover:bg-navy-50/40 transition-colors">
                    <td className="px-4 py-3 font-600 text-navy-800 text-xs max-w-[200px]">{e.name}</td>
                    <td className="px-4 py-3"><span className="px-2 py-0.5 rounded text-[10px] font-600 bg-navy-100 text-navy-600">{e.type}</span></td>
                    <td className="px-4 py-3 text-right font-600 text-green-700">{e.revenue.toLocaleString()} DT</td>
                    <td className="px-4 py-3 text-right font-600 text-red-600">{e.expenses.toLocaleString()} DT</td>
                    <td className="px-4 py-3 text-right">
                      <span className={`font-700 text-xs ${net >= 0 ? 'text-green-700' : 'text-red-600'}`}>
                        {net >= 0 ? '+' : ''}{net.toLocaleString()} DT
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {margin !== null ? (
                        <span className={`px-2 py-0.5 rounded text-[10px] font-700 ${margin >= 30 ? 'bg-green-100 text-green-700' : margin >= 15 ? 'bg-yellow-100 text-yellow-700' : 'bg-red-100 text-red-600'}`}>
                          {margin}%
                        </span>
                      ) : <span className="text-navy-300 text-xs">—</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ─── Section: Bulk Certifications ────────────────────────────────────────────

function CertificationsSection() {
  const [selectedType, setSelectedType] = useState('Tous');
  const types = ['Tous', 'Médaille Or', 'Médaille Argent', 'Médaille Bronze', 'Certificat Dan', 'Diplôme'];

  const filtered = certifications.filter(c =>
    selectedType === 'Tous' ||
    (selectedType === 'Certificat Dan' && c.type.includes('Dan')) ||
    (selectedType === 'Diplôme' && c.type.includes('Diplôme')) ||
    c.type === selectedType
  );

  const totalIssued = filtered.reduce((s, c) => s + c.issued, 0);
  const totalPending = filtered.reduce((s, c) => s + c.pending, 0);
  const totalCerts = filtered.reduce((s, c) => s + c.total, 0);

  return (
    <div className="space-y-6">
      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Certificats Émis" value={String(totalIssued)} sub="Tous types confondus" icon={Award} color="text-green-600" bg="bg-green-50" />
        <KpiCard label="En Attente" value={String(totalPending)} sub="À émettre" icon={AlertCircle} color="text-yellow-600" bg="bg-yellow-50" />
        <KpiCard label="Total Prévu" value={String(totalCerts)} sub="Médailles + certificats" icon={ClipboardList} color="text-primary-600" bg="bg-primary-50" />
        <KpiCard label="Taux Émission" value={`${totalCerts > 0 ? Math.round((totalIssued / totalCerts) * 100) : 0}%`} sub="Certificats émis / prévus" icon={CheckCircle2} color="text-purple-600" bg="bg-purple-50" />
      </div>

      {/* Type filter */}
      <div className="bg-white rounded-xl border border-navy-100 p-4 card-shadow-sm flex flex-wrap gap-2 items-center">
        <span className="text-xs font-600 text-navy-600 mr-1">Type :</span>
        {types.map(t => (
          <button key={t} onClick={() => setSelectedType(t)}
            className={`px-3 py-1.5 rounded-lg text-xs font-600 transition-all ${selectedType === t ? 'gradient-orange text-white' : 'border border-navy-200 text-navy-600 hover:bg-navy-50'}`}>
            {t}
          </button>
        ))}
        <div className="ml-auto flex gap-2">
          <button onClick={() => exportCSV('certifications_bulk.csv',
            ['Événement', 'Type Certificat', 'Émis', 'En Attente', 'Total'],
            filtered.map(c => [c.event, c.type, String(c.issued), String(c.pending), String(c.total)])
          )} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-navy-200 text-navy-600 text-xs font-600 hover:bg-navy-50 transition-all">
            <Download size={12} /> CSV
          </button>
          <button onClick={() => exportPDF('Rapport Certifications Bulk',
            ['Événement', 'Type', 'Émis', 'En Attente', 'Total'],
            filtered.map(c => [c.event, c.type, String(c.issued), String(c.pending), String(c.total)])
          )} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-primary-200 bg-primary-50 text-primary-700 text-xs font-600 hover:bg-primary-100 transition-all">
            <Printer size={12} /> PDF
          </button>
        </div>
      </div>

      {/* Certifications table */}
      <div className="bg-white rounded-xl border border-navy-100 card-shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-navy-100 flex items-center justify-between">
          <h3 className="text-sm font-700 text-navy-800">Certifications par Événement et Type</h3>
          <span className="text-xs text-navy-400">{filtered.length} entrée{filtered.length > 1 ? 's' : ''}</span>
        </div>
        <div className="divide-y divide-navy-50">
          {filtered.map((c, i) => {
            const rate = c.total > 0 ? Math.round((c.issued / c.total) * 100) : 0;
            return (
              <div key={i} className="flex items-center gap-4 px-5 py-3.5 hover:bg-navy-50/40 transition-colors">
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-600 text-navy-800 truncate">{c.event}</p>
                  <p className="text-[10px] text-navy-400 mt-0.5">{c.type}</p>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-center">
                    <p className="text-sm font-800 text-green-700">{c.issued}</p>
                    <p className="text-[10px] text-navy-400">Émis</p>
                  </div>
                  {c.pending > 0 && (
                    <div className="text-center">
                      <p className="text-sm font-800 text-yellow-600">{c.pending}</p>
                      <p className="text-[10px] text-navy-400">En attente</p>
                    </div>
                  )}
                  <div className="text-center">
                    <p className="text-sm font-800 text-navy-800">{c.total}</p>
                    <p className="text-[10px] text-navy-400">Total</p>
                  </div>
                  <div className="w-24">
                    <div className="flex items-center justify-between mb-1">
                      <span className={`text-xs font-700 ${rate === 100 ? 'text-green-700' : rate >= 90 ? 'text-secondary-700' : 'text-yellow-600'}`}>{rate}%</span>
                      {rate === 100 && <CheckCircle2 size={12} className="text-green-500" />}
                    </div>
                    <div className="h-1.5 bg-navy-100 rounded-full overflow-hidden">
                      <div className={`h-full rounded-full ${rate === 100 ? 'bg-green-500' : rate >= 90 ? 'bg-secondary-500' : 'bg-yellow-400'}`} style={{ width: `${rate}%` }} />
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bulk action panel */}
      <div className="bg-white rounded-xl border border-navy-100 p-5 card-shadow-sm">
        <h3 className="text-sm font-700 text-navy-800 mb-4">Actions Bulk — Émission de Certificats</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { label: 'Émettre toutes les médailles', icon: Medal, count: 104, color: 'text-yellow-600', bg: 'bg-yellow-50', border: 'border-yellow-200' },
            { label: 'Émettre certificats Dan', icon: Award, count: 72, color: 'text-purple-600', bg: 'bg-purple-50', border: 'border-purple-200' },
            { label: 'Émettre diplômes participation', icon: FileText, count: 186, color: 'text-blue-600', bg: 'bg-blue-50', border: 'border-blue-200' },
            { label: 'Tout exporter en lot', icon: Package, count: 362, color: 'text-primary-600', bg: 'bg-primary-50', border: 'border-primary-200' },
          ].map((action, i) => (
            <button key={i} onClick={() => exportCSV(`bulk_${action.label.toLowerCase().replace(/ /g, '_')}.csv`,
              ['Événement', 'Type', 'Émis', 'Total'],
              filtered.map(c => [c.event, c.type, String(c.issued), String(c.total)])
            )} className={`flex items-center gap-3 p-3.5 rounded-xl border ${action.border} ${action.bg} hover:opacity-80 transition-all text-left`}>
              <action.icon size={18} className={action.color} />
              <div>
                <p className={`text-xs font-700 ${action.color}`}>{action.label}</p>
                <p className="text-[10px] text-navy-400 mt-0.5">{action.count} certificats</p>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── Section: Participant Reports ─────────────────────────────────────────────

function ParticipantReportsSection() {
  const [groupBy, setGroupBy] = useState<'event' | 'category' | 'club'>('event');

  const byEvent = events.map(e => ({
    key: e.name, type: e.type, count: e.participants, categories: e.categories,
    checkinRate: e.participants > 0 ? 94 : 0, status: e.status
  }));

  const byCategory = categories.map(c => ({
    key: c.name, type: c.type, count: c.athletes, registered: c.registered,
    checkedIn: c.checkedIn, checkinRate: c.registered > 0 ? Math.round((c.checkedIn / c.registered) * 100) : 0
  }));

  const byClub = [
    { key: 'Club Étoile Tunis', ligue: 'Ligue Tunis', count: 42, events: 8, checkinRate: 96 },
    { key: 'Club Sfax TKD', ligue: 'Ligue Sud', count: 38, events: 7, checkinRate: 94 },
    { key: 'Club Espoir Bizerte', ligue: 'Ligue Nord', count: 31, events: 6, checkinRate: 92 },
    { key: 'Club Sousse Elite', ligue: 'Ligue Centre', count: 28, events: 7, checkinRate: 89 },
    { key: 'Club Nabeul Sport', ligue: 'Ligue Cap Bon', count: 24, events: 5, checkinRate: 91 },
    { key: 'Club Monastir Champ.', ligue: 'Ligue Centre', count: 20, events: 5, checkinRate: 88 },
    { key: 'Club Gabès TKD', ligue: 'Ligue Sud-Est', count: 18, events: 4, checkinRate: 85 },
    { key: 'Club Kairouan TKD', ligue: 'Ligue Centre', count: 15, events: 4, checkinRate: 87 },
  ];

  return (
    <div className="space-y-6">
      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Total Participants" value="944" sub="Toutes compétitions" icon={Users} color="text-primary-600" bg="bg-primary-50" trend={12} />
        <KpiCard label="Taux Check-in Moyen" value="92%" sub="Présence effective" icon={UserCheck} color="text-green-600" bg="bg-green-50" trend={3} />
        <KpiCard label="Clubs Participants" value="18" sub="Sur 7 ligues" icon={Target} color="text-purple-600" bg="bg-purple-50" trend={2} />
        <KpiCard label="Catégories Actives" value="22" sub="Kyorugi + Poomsae + Casse" icon={Tag} color="text-secondary-600" bg="bg-secondary-50" trend={4} />
      </div>

      {/* Group by selector */}
      <div className="bg-white rounded-xl border border-navy-100 p-4 card-shadow-sm flex flex-wrap gap-3 items-center">
        <span className="text-xs font-600 text-navy-600">Grouper par :</span>
        {[{ key: 'event', label: 'Événement' }, { key: 'category', label: 'Catégorie' }, { key: 'club', label: 'Club' }].map(g => (
          <button key={g.key} onClick={() => setGroupBy(g.key as any)}
            className={`px-3 py-1.5 rounded-lg text-xs font-600 transition-all ${groupBy === g.key ? 'gradient-orange text-white' : 'border border-navy-200 text-navy-600 hover:bg-navy-50'}`}>
            {g.label}
          </button>
        ))}
        <div className="ml-auto flex gap-2">
          <button onClick={() => {
            if (groupBy === 'event') exportCSV('participants_by_event.csv', ['Événement', 'Type', 'Participants', 'Catégories', 'Taux Check-in', 'Statut'], byEvent.map(e => [e.key, e.type, String(e.count), String(e.categories), `${e.checkinRate}%`, e.status]));
            else if (groupBy === 'category') exportCSV('participants_by_category.csv', ['Catégorie', 'Type', 'Inscrits', 'Enregistrés', 'Présents', 'Taux'], byCategory.map(c => [c.key, c.type, String(c.count), String(c.registered), String(c.checkedIn), `${c.checkinRate}%`]));
            else exportCSV('participants_by_club.csv', ['Club', 'Ligue', 'Athlètes', 'Événements', 'Taux Check-in'], byClub.map(c => [c.key, c.ligue, String(c.count), String(c.events), `${c.checkinRate}%`]));
          }} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-navy-200 text-navy-600 text-xs font-600 hover:bg-navy-50 transition-all">
            <Download size={12} /> CSV
          </button>
          <button onClick={() => {
            if (groupBy === 'event') exportPDF('Participants par Événement', ['Événement', 'Type', 'Participants', 'Taux Check-in'], byEvent.map(e => [e.key, e.type, String(e.count), `${e.checkinRate}%`]));
            else if (groupBy === 'category') exportPDF('Participants par Catégorie', ['Catégorie', 'Type', 'Inscrits', 'Présents', 'Taux'], byCategory.map(c => [c.key, c.type, String(c.registered), String(c.checkedIn), `${c.checkinRate}%`]));
            else exportPDF('Participants par Club', ['Club', 'Ligue', 'Athlètes', 'Taux Check-in'], byClub.map(c => [c.key, c.ligue, String(c.count), `${c.checkinRate}%`]));
          }} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-primary-200 bg-primary-50 text-primary-700 text-xs font-600 hover:bg-primary-100 transition-all">
            <Printer size={12} /> PDF
          </button>
        </div>
      </div>

      {/* Dynamic table */}
      <div className="bg-white rounded-xl border border-navy-100 card-shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-navy-100">
          <h3 className="text-sm font-700 text-navy-800">
            {groupBy === 'event' ? 'Participants par Événement' : groupBy === 'category' ? 'Participants par Catégorie' : 'Participants par Club'}
          </h3>
        </div>
        <div className="overflow-x-auto">
          {groupBy === 'event' && (
            <table className="w-full text-sm">
              <thead><tr className="bg-navy-50/60">
                {['Événement', 'Type', 'Participants', 'Catégories', 'Taux Check-in', 'Statut'].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                ))}
              </tr></thead>
              <tbody className="divide-y divide-navy-50">
                {byEvent.map((e, i) => (
                  <tr key={i} className="hover:bg-navy-50/40 transition-colors">
                    <td className="px-4 py-3 font-600 text-navy-800 text-xs max-w-[220px]">{e.key}</td>
                    <td className="px-4 py-3"><span className="px-2 py-0.5 rounded text-[10px] font-600 bg-navy-100 text-navy-600">{e.type}</span></td>
                    <td className="px-4 py-3 text-center font-700 text-navy-800">{e.count || '—'}</td>
                    <td className="px-4 py-3 text-center text-navy-600">{e.categories}</td>
                    <td className="px-4 py-3">
                      {e.checkinRate > 0 ? (
                        <div className="flex items-center gap-2">
                          <div className="w-16 h-1.5 bg-navy-100 rounded-full overflow-hidden">
                            <div className={`h-full rounded-full ${e.checkinRate >= 90 ? 'bg-green-500' : 'bg-secondary-500'}`} style={{ width: `${e.checkinRate}%` }} />
                          </div>
                          <span className="text-xs font-700 text-green-700">{e.checkinRate}%</span>
                        </div>
                      ) : <span className="text-navy-300 text-xs">—</span>}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-600 ${e.status === 'Terminé' ? 'bg-green-100 text-green-700' : e.status === 'En cours' ? 'bg-secondary-100 text-secondary-700' : 'bg-blue-100 text-blue-700'}`}>{e.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {groupBy === 'category' && (
            <table className="w-full text-sm">
              <thead><tr className="bg-navy-50/60">
                {['Catégorie', 'Type', 'Inscrits', 'Enregistrés', 'Présents', 'Taux Présence'].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                ))}
              </tr></thead>
              <tbody className="divide-y divide-navy-50">
                {byCategory.map((c, i) => (
                  <tr key={i} className="hover:bg-navy-50/40 transition-colors">
                    <td className="px-4 py-3 font-600 text-navy-800 text-xs">{c.key}</td>
                    <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded text-[10px] font-600 ${c.type === 'Kyorugi' ? 'bg-primary-100 text-primary-700' : c.type === 'Poomsae' ? 'bg-purple-100 text-purple-700' : 'bg-yellow-100 text-yellow-700'}`}>{c.type}</span></td>
                    <td className="px-4 py-3 text-center font-700 text-navy-800">{c.count}</td>
                    <td className="px-4 py-3 text-center text-navy-600">{c.registered}</td>
                    <td className="px-4 py-3 text-center text-navy-600">{c.checkedIn}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="w-16 h-1.5 bg-navy-100 rounded-full overflow-hidden">
                          <div className={`h-full rounded-full ${c.checkinRate >= 90 ? 'bg-green-500' : c.checkinRate >= 75 ? 'bg-secondary-500' : 'bg-red-400'}`} style={{ width: `${c.checkinRate}%` }} />
                        </div>
                        <span className={`text-xs font-700 ${c.checkinRate >= 90 ? 'text-green-700' : c.checkinRate >= 75 ? 'text-secondary-700' : 'text-red-600'}`}>{c.checkinRate}%</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {groupBy === 'club' && (
            <table className="w-full text-sm">
              <thead><tr className="bg-navy-50/60">
                {['Club', 'Ligue', 'Athlètes', 'Événements', 'Taux Check-in'].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-600 text-navy-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                ))}
              </tr></thead>
              <tbody className="divide-y divide-navy-50">
                {byClub.map((c, i) => (
                  <tr key={i} className="hover:bg-navy-50/40 transition-colors">
                    <td className="px-4 py-3 font-600 text-navy-800 text-xs">{c.key}</td>
                    <td className="px-4 py-3 text-xs text-navy-500">{c.ligue}</td>
                    <td className="px-4 py-3 text-center font-700 text-navy-800">{c.count}</td>
                    <td className="px-4 py-3 text-center text-navy-600">{c.events}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="w-20 h-1.5 bg-navy-100 rounded-full overflow-hidden">
                          <div className={`h-full rounded-full ${c.checkinRate >= 90 ? 'bg-green-500' : 'bg-secondary-500'}`} style={{ width: `${c.checkinRate}%` }} />
                        </div>
                        <span className={`text-xs font-700 ${c.checkinRate >= 90 ? 'text-green-700' : 'text-secondary-700'}`}>{c.checkinRate}%</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Bulk participant export */}
      <div className="bg-gradient-to-r from-navy-900 to-navy-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-700 text-white">Export Bulk — Tous les Participants</h3>
          <p className="text-xs text-navy-300 mt-1">Télécharger les 3 rapports participants (par événement, catégorie et club)</p>
        </div>
        <button onClick={() => {
          setTimeout(() => exportCSV('participants_by_event.csv', ['Événement', 'Type', 'Participants', 'Catégories', 'Taux Check-in', 'Statut'], byEvent.map(e => [e.key, e.type, String(e.count), String(e.categories), `${e.checkinRate}%`, e.status])), 0);
          setTimeout(() => exportCSV('participants_by_category.csv', ['Catégorie', 'Type', 'Inscrits', 'Présents', 'Taux'], byCategory.map(c => [c.key, c.type, String(c.registered), String(c.checkedIn), `${c.checkinRate}%`])), 300);
          setTimeout(() => exportCSV('participants_by_club.csv', ['Club', 'Ligue', 'Athlètes', 'Événements', 'Taux Check-in'], byClub.map(c => [c.key, c.ligue, String(c.count), String(c.events), `${c.checkinRate}%`])), 600);
        }} className="flex items-center gap-2 px-5 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all active:scale-95 shrink-0">
          <Download size={15} />
          Tout exporter (3 CSV)
        </button>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

const SECTIONS: { key: ReportSection; label: string; icon: React.ElementType; short: string }[] = [
  { key: 'competitions', label: 'Résumés Compétitions', icon: Trophy, short: 'Compét.' },
  { key: 'athletes', label: 'Statistiques Athlètes', icon: Users, short: 'Athlètes' },
  { key: 'financial', label: 'Tableau de Bord Financier', icon: DollarSign, short: 'Finance' },
  { key: 'certifications', label: 'Certifications Bulk', icon: Award, short: 'Certifs' },
  { key: 'participants', label: 'Rapports Participants', icon: ClipboardList, short: 'Participants' },
];

export default function ComprehensiveReportsPage() {
  const [activeSection, setActiveSection] = useState<ReportSection>('competitions');

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />

      {/* Header */}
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
                <span className="px-3 py-1 rounded-full bg-white/10 text-white/70 text-xs font-600 border border-white/20">
                  Rapports Complets
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-800 text-white leading-tight">
                Rapports Compréhensifs
                <span className="block text-gradient-orange">Analyses & Exports Avancés</span>
              </h1>
              <p className="mt-2 text-navy-300 text-sm max-w-xl">
                Résumés compétitions, statistiques athlètes, tableau financier, certifications bulk et rapports participants par événement et catégorie.
              </p>
            </div>
            <div className="flex items-center gap-3 self-start lg:self-auto">
              <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 border border-white/20 text-white text-sm font-600">
                <Calendar size={15} />
                <span>Avr 2026</span>
              </div>
              <button className="flex items-center gap-2 px-4 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all">
                <RefreshCw size={14} />
                Actualiser
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6 sm:py-8">
        {/* Section tabs */}
        <div className="flex gap-1 bg-white rounded-xl border border-navy-100 p-1 mb-6 overflow-x-auto card-shadow-sm">
          {SECTIONS.map(s => {
            const isActive = activeSection === s.key;
            return (
              <button key={s.key} onClick={() => setActiveSection(s.key)}
                className={`flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-lg text-xs sm:text-sm font-600 whitespace-nowrap transition-all duration-150 flex-shrink-0 sm:flex-1 justify-center ${isActive ? 'gradient-orange text-white card-shadow-sm' : 'text-navy-600 hover:bg-navy-50'}`}>
                <s.icon size={14} />
                <span className="hidden sm:inline">{s.label}</span>
                <span className="sm:hidden">{s.short}</span>
              </button>
            );
          })}
        </div>

        {/* Section content */}
        {activeSection === 'competitions' && <CompetitionSummariesSection />}
        {activeSection === 'athletes' && <AthleteStatsSection />}
        {activeSection === 'financial' && <FinancialDashboardSection />}
        {activeSection === 'certifications' && <CertificationsSection />}
        {activeSection === 'participants' && <ParticipantReportsSection />}
      </div>
    </div>
  );
}
