'use client';
import React, { useState } from 'react';
import TopBar from '@/components/TopBar';
import { BarChart, Bar, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell, PieChart, Pie,  } from 'recharts';
import {
  Trophy, Users, TrendingUp, TrendingDown, Minus, BookOpen,
  Award, Building2, ChevronUp, ChevronDown, Star, Target, Calendar, Medal,
} from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Data ────────────────────────────────────────────────────────────────────

const eventParticipationData = [
  { event: 'Champ. National Kyorugi', date: 'Jan 2026', registered: 312, present: 287, rate: 92.0, type: 'Kyorugi' },
  { event: 'Open Poomsae Tunis', date: 'Fév 2026', registered: 198, present: 176, rate: 88.9, type: 'Poomsae' },
  { event: 'Coupe Régionale Nord', date: 'Fév 2026', registered: 145, present: 121, rate: 83.4, type: 'Kyorugi' },
  { event: 'Tournoi U18 Sfax', date: 'Mar 2026', registered: 224, present: 208, rate: 92.9, type: 'Kyorugi' },
  { event: 'Séminaire Arbitres', date: 'Mar 2026', registered: 67, present: 58, rate: 86.6, type: 'Formation' },
  { event: 'Champ. Poomsae Équipe', date: 'Avr 2026', registered: 88, present: 79, rate: 89.8, type: 'Poomsae' },
  { event: 'Grand Prix Monastir', date: 'Avr 2026', registered: 276, present: 251, rate: 90.9, type: 'Kyorugi' },
];

const monthlyParticipation = [
  { mois: 'Oct', taux: 84.2, inscrits: 420 },
  { mois: 'Nov', taux: 87.1, inscrits: 510 },
  { mois: 'Déc', taux: 81.3, inscrits: 290 },
  { mois: 'Jan', taux: 92.0, inscrits: 312 },
  { mois: 'Fév', taux: 86.2, inscrits: 343 },
  { mois: 'Mar', taux: 89.8, inscrits: 291 },
  { mois: 'Avr', taux: 90.4, inscrits: 364 },
];

const beltProgressionData = [
  { belt: 'Blanche', color: '#94a3b8', bg: '#f1f5f9', border: '#94a3b8', total: 1840, promoted: 1654, pending: 186, rate: 89.9, avgMonths: 3.2 },
  { belt: 'Jaune', color: '#eab308', bg: '#fef9c3', border: '#eab308', total: 1420, promoted: 1236, pending: 184, rate: 87.0, avgMonths: 4.1 },
  { belt: 'Orange', color: '#f97316', bg: '#ffedd5', border: '#f97316', total: 1180, promoted: 987, pending: 193, rate: 83.6, avgMonths: 5.0 },
  { belt: 'Verte', color: '#16a34a', bg: '#dcfce7', border: '#16a34a', total: 980, promoted: 791, pending: 189, rate: 80.7, avgMonths: 6.3 },
  { belt: 'Bleue', color: '#3b82f6', bg: '#dbeafe', border: '#3b82f6', total: 760, promoted: 584, pending: 176, rate: 76.8, avgMonths: 8.1 },
  { belt: 'Rouge', color: '#ef4444', bg: '#fee2e2', border: '#ef4444', total: 540, promoted: 389, pending: 151, rate: 72.0, avgMonths: 10.4 },
  { belt: 'Noire', color: '#1e293b', bg: '#f8fafc', border: '#1e293b', total: 320, promoted: 214, pending: 106, rate: 66.9, avgMonths: 18.7 },
];

const clubRankingsData = [
  { rank: 1, club: 'Club Étoile de Tunis', ligue: 'Ligue Tunis', athletes: 148, medals: 34, events: 12, score: 96.4, trend: 'up', delta: '+2' },
  { rank: 2, club: 'Académie Sfax TKD', ligue: 'Ligue Sfax', athletes: 132, medals: 28, events: 11, score: 91.7, trend: 'up', delta: '+1' },
  { rank: 3, club: 'Club Sousse Champions', ligue: 'Ligue Sousse', athletes: 119, medals: 24, events: 10, score: 88.2, trend: 'neutral', delta: '—' },
  { rank: 4, club: 'TKD Bizerte Elite', ligue: 'Ligue Nord', athletes: 104, medals: 19, events: 9, score: 83.5, trend: 'up', delta: '+3' },
  { rank: 5, club: 'Club Nabeul Sport', ligue: 'Ligue Cap Bon', athletes: 97, medals: 16, events: 9, score: 79.8, trend: 'down', delta: '-1' },
  { rank: 6, club: 'Monastir TKD Club', ligue: 'Ligue Centre', athletes: 88, medals: 14, events: 8, score: 76.3, trend: 'up', delta: '+2' },
  { rank: 7, club: 'Club Gafsa Martial', ligue: 'Ligue Sud-Ouest', athletes: 76, medals: 11, events: 7, score: 71.9, trend: 'down', delta: '-2' },
  { rank: 8, club: 'Ariana TKD Academy', ligue: 'Ligue Tunis', athletes: 71, medals: 9, events: 7, score: 68.4, trend: 'neutral', delta: '—' },
];

const formationTrendsData = [
  { mois: 'Oct', planifiees: 8, completees: 7, taux: 87.5, participants: 142 },
  { mois: 'Nov', planifiees: 11, completees: 10, taux: 90.9, participants: 198 },
  { mois: 'Déc', planifiees: 5, completees: 4, taux: 80.0, participants: 76 },
  { mois: 'Jan', planifiees: 12, completees: 11, taux: 91.7, participants: 224 },
  { mois: 'Fév', planifiees: 14, completees: 13, taux: 92.9, participants: 267 },
  { mois: 'Mar', planifiees: 16, completees: 15, taux: 93.8, participants: 312 },
  { mois: 'Avr', planifiees: 14, completees: 13, taux: 92.9, participants: 289 },
];

const formationByType = [
  { name: 'Arbitrage', value: 28, color: '#f97316' },
  { name: 'Coaching', value: 22, color: '#3b82f6' },
  { name: 'Poomsae', value: 18, color: '#16a34a' },
  { name: 'Médical', value: 12, color: '#8b5cf6' },
  { name: 'Gestion', value: 10, color: '#eab308' },
  { name: 'Autre', value: 10, color: '#94a3b8' },
];

// ─── Sub-components ───────────────────────────────────────────────────────────

const KPISummaryCard = ({
  icon: Icon, label, value, sub, trend, trendVal, color, iconBg,
}: {
  icon: React.ElementType; label: string; value: string; sub: string;
  trend: 'up' | 'down' | 'neutral'; trendVal: string; color: string; iconBg: string;
}) => (
  <div className="bg-white rounded-xl border border-navy-100 card-shadow p-5 flex items-start gap-4">
    <div className={`p-3 rounded-xl ${iconBg} shrink-0`}>
      <Icon size={20} className={color} />
    </div>
    <div className="flex-1 min-w-0">
      <p className="text-xs text-navy-400 font-500 mb-0.5">{label}</p>
      <p className="text-2xl font-800 text-navy-800 leading-tight">{value}</p>
      <p className="text-xs text-navy-400 mt-0.5">{sub}</p>
    </div>
    <div className={`flex items-center gap-1 text-xs font-700 px-2 py-1 rounded-lg shrink-0 ${
      trend === 'up' ? 'bg-green-50 text-green-600' :
      trend === 'down'? 'bg-red-50 text-red-500' : 'bg-navy-50 text-navy-500'
    }`}>
      {trend === 'up' ? <ChevronUp size={12} /> : trend === 'down' ? <ChevronDown size={12} /> : <Minus size={12} />}
      {trendVal}
    </div>
  </div>
);

const CustomTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white border border-navy-100 rounded-xl p-3 card-shadow-md text-xs">
      <p className="font-700 text-navy-800 mb-2">{label}</p>
      {payload.map((p: any, i: number) => (
        <div key={i} className="flex items-center gap-2 mb-1">
          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: p.color }} />
          <span className="text-navy-500">{p.name}:</span>
          <span className="font-600 text-navy-700">{p.value}{p.name?.includes('Taux') ? '%' : ''}</span>
        </div>
      ))}
    </div>
  );
};

// ─── Section 1: Event Participation ──────────────────────────────────────────

function EventParticipationSection() {
  const [filter, setFilter] = useState<'Tous' | 'Kyorugi' | 'Poomsae' | 'Formation'>('Tous');
  const filtered = filter === 'Tous' ? eventParticipationData : eventParticipationData.filter(e => e.type === filter);
  const avgRate = (filtered.reduce((s, e) => s + e.rate, 0) / filtered.length).toFixed(1);

  return (
    <section className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-800 text-navy-800 flex items-center gap-2">
            <Trophy size={18} className="text-primary-500" />
            Taux de participation aux événements
          </h2>
          <p className="text-xs text-navy-400 mt-0.5">Présence réelle vs inscriptions — saison 2025–2026</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {(['Tous', 'Kyorugi', 'Poomsae', 'Formation'] as const).map(f => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 rounded-lg text-xs font-600 border transition-all duration-150 ${
                filter === f
                  ? 'bg-primary-500 text-white border-primary-500' :'bg-white text-navy-500 border-navy-200 hover:border-navy-300'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-5">
        {/* Monthly trend chart */}
        <div className="xl:col-span-2 bg-white rounded-xl border border-navy-100 card-shadow p-5">
          <h3 className="text-sm font-700 text-navy-800 mb-1">Évolution mensuelle</h3>
          <p className="text-xs text-navy-400 mb-4">Taux de présence moyen (%)</p>
          <ResponsiveContainer width="100%" height={200}>
            <AreaChart data={monthlyParticipation} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
              <defs>
                <linearGradient id="gradPart" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#F97316" stopOpacity={0.25} />
                  <stop offset="95%" stopColor="#F97316" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="mois" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
              <YAxis domain={[75, 100]} tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
              <Tooltip content={<CustomTooltip />} />
              <Area type="monotone" dataKey="taux" name="Taux (%)" stroke="#F97316" strokeWidth={2.5}
                fill="url(#gradPart)" dot={{ r: 4, fill: '#F97316', strokeWidth: 0 }}
                activeDot={{ r: 6, fill: '#F97316', strokeWidth: 2, stroke: '#fff' }} />
            </AreaChart>
          </ResponsiveContainer>
          <div className="mt-3 pt-3 border-t border-navy-50 flex items-center justify-between text-xs">
            <span className="text-navy-400">Taux moyen global</span>
            <span className="font-800 text-xl text-primary-600">{avgRate}%</span>
          </div>
        </div>

        {/* Events table */}
        <div className="xl:col-span-3 bg-white rounded-xl border border-navy-100 card-shadow overflow-hidden">
          <div className="p-5 border-b border-navy-50">
            <h3 className="text-sm font-700 text-navy-800">Détail par événement</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-navy-50">
                  <th className="text-left px-4 py-3 text-navy-400 font-600">Événement</th>
                  <th className="text-center px-3 py-3 text-navy-400 font-600">Type</th>
                  <th className="text-center px-3 py-3 text-navy-400 font-600">Inscrits</th>
                  <th className="text-center px-3 py-3 text-navy-400 font-600">Présents</th>
                  <th className="text-right px-4 py-3 text-navy-400 font-600">Taux</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((e, i) => (
                  <tr key={i} className="border-b border-navy-50 last:border-0 hover:bg-navy-50/50 transition-colors">
                    <td className="px-4 py-3">
                      <p className="font-600 text-navy-700">{e.event}</p>
                      <p className="text-navy-400 mt-0.5">{e.date}</p>
                    </td>
                    <td className="px-3 py-3 text-center">
                      <span className={`px-2 py-0.5 rounded-md font-600 ${
                        e.type === 'Kyorugi' ? 'bg-primary-50 text-primary-600' :
                        e.type === 'Poomsae'? 'bg-blue-50 text-blue-600' : 'bg-purple-50 text-purple-600'
                      }`}>{e.type}</span>
                    </td>
                    <td className="px-3 py-3 text-center font-600 text-navy-700">{e.registered}</td>
                    <td className="px-3 py-3 text-center font-600 text-navy-700">{e.present}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <div className="w-16 h-1.5 bg-navy-100 rounded-full overflow-hidden">
                          <div className="h-full rounded-full bg-primary-500" style={{ width: `${e.rate}%` }} />
                        </div>
                        <span className={`font-700 ${e.rate >= 90 ? 'text-green-600' : e.rate >= 85 ? 'text-amber-600' : 'text-red-500'}`}>
                          {e.rate}%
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
    </section>
  );
}

// ─── Section 2: Athlete Progression by Belt ───────────────────────────────────

function BeltProgressionSection() {
  const totalAthletes = beltProgressionData.reduce((s, b) => s + b.total, 0);
  const totalPromoted = beltProgressionData.reduce((s, b) => s + b.promoted, 0);
  const globalRate = ((totalPromoted / totalAthletes) * 100).toFixed(1);

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-800 text-navy-800 flex items-center gap-2">
          <Award size={18} className="text-amber-500" />
          Progression des athlètes par ceinture
        </h2>
        <p className="text-xs text-navy-400 mt-0.5">Taux de promotion, candidats et durée moyenne par grade — saison 2025–2026</p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        {/* Belt bars */}
        <div className="xl:col-span-2 bg-white rounded-xl border border-navy-100 card-shadow p-5">
          <div className="flex items-center justify-between mb-5">
            <h3 className="text-sm font-700 text-navy-800">Taux de réussite par ceinture</h3>
            <div className="text-right">
              <span className="text-xs text-navy-400">Taux global</span>
              <p className="text-xl font-800 text-amber-500">{globalRate}%</p>
            </div>
          </div>
          <div className="space-y-4">
            {beltProgressionData.map((b) => (
              <div key={b.belt} className="flex items-center gap-4">
                <div className="w-20 shrink-0 text-right">
                  <span
                    className="px-2 py-0.5 rounded-md text-xs font-700"
                    style={{ background: b.bg, border: `1.5px solid ${b.border}`, color: b.color === '#1e293b' ? '#64748b' : b.color }}
                  >
                    {b.belt}
                  </span>
                </div>
                <div className="flex-1">
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-navy-400">{b.promoted.toLocaleString()} / {b.total.toLocaleString()} promus</span>
                    <span className="font-700 text-navy-700">{b.rate}%</span>
                  </div>
                  <div className="h-2.5 bg-navy-100 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-700"
                      style={{ width: `${b.rate}%`, backgroundColor: b.color === '#1e293b' ? '#475569' : b.color }}
                    />
                  </div>
                </div>
                <div className="w-20 shrink-0 text-right">
                  <span className="text-xs text-navy-400">{b.avgMonths} mois moy.</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Stats cards */}
        <div className="space-y-3">
          <div className="bg-white rounded-xl border border-navy-100 card-shadow p-5">
            <div className="flex items-center gap-3 mb-3">
              <div className="p-2.5 rounded-xl bg-amber-50">
                <Users size={18} className="text-amber-600" />
              </div>
              <div>
                <p className="text-xs text-navy-400">Total candidats</p>
                <p className="text-2xl font-800 text-navy-800">{totalAthletes.toLocaleString()}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-3 border-t border-navy-50">
              <div>
                <p className="text-xs text-navy-400">Promus</p>
                <p className="text-lg font-700 text-green-600">{totalPromoted.toLocaleString()}</p>
              </div>
              <div>
                <p className="text-xs text-navy-400">En attente</p>
                <p className="text-lg font-700 text-amber-500">{(totalAthletes - totalPromoted).toLocaleString()}</p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-navy-100 card-shadow p-5">
            <h3 className="text-sm font-700 text-navy-800 mb-3">Répartition par ceinture</h3>
            <ResponsiveContainer width="100%" height={180}>
              <BarChart data={beltProgressionData} margin={{ top: 0, right: 0, left: -28, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="belt" tick={{ fontSize: 9, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                <Tooltip content={<CustomTooltip />} />
                <Bar dataKey="total" name="Total" radius={[3, 3, 0, 0]}>
                  {beltProgressionData.map((b, i) => (
                    <Cell key={i} fill={b.color === '#1e293b' ? '#475569' : b.color} fillOpacity={0.7} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </section>
  );
}

// ─── Section 3: Club Performance Rankings ────────────────────────────────────

function ClubRankingsSection() {
  const [sortBy, setSortBy] = useState<'score' | 'medals' | 'athletes'>('score');
  const sorted = [...clubRankingsData].sort((a, b) => b[sortBy] - a[sortBy]);

  return (
    <section className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-800 text-navy-800 flex items-center gap-2">
            <Building2 size={18} className="text-blue-500" />
            Classement des clubs
          </h2>
          <p className="text-xs text-navy-400 mt-0.5">Performance globale basée sur médailles, participation et athlètes actifs</p>
        </div>
        <div className="flex gap-2">
          {([['score', 'Score'], ['medals', 'Médailles'], ['athletes', 'Athlètes']] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setSortBy(key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-600 border transition-all duration-150 ${
                sortBy === key
                  ? 'bg-blue-500 text-white border-blue-500' :'bg-white text-navy-500 border-navy-200 hover:border-navy-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        {/* Top 3 podium */}
        <div className="xl:col-span-1 bg-white rounded-xl border border-navy-100 card-shadow p-5">
          <h3 className="text-sm font-700 text-navy-800 mb-4">Podium</h3>
          <div className="space-y-3">
            {sorted.slice(0, 3).map((club, i) => (
              <div key={club.club} className={`flex items-center gap-3 p-3 rounded-xl border ${
                i === 0 ? 'bg-amber-50 border-amber-200' :
                i === 1 ? 'bg-slate-50 border-slate-200': 'bg-orange-50 border-orange-200'
              }`}>
                <div className={`w-9 h-9 rounded-full flex items-center justify-center font-800 text-sm shrink-0 ${
                  i === 0 ? 'bg-amber-400 text-white' :
                  i === 1 ? 'bg-slate-400 text-white': 'bg-orange-400 text-white'
                }`}>
                  {i === 0 ? '🥇' : i === 1 ? '🥈' : '🥉'}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-700 text-navy-800 truncate">{club.club}</p>
                  <p className="text-xs text-navy-400">{club.ligue}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-800 text-navy-800">{club.score}</p>
                  <p className="text-xs text-navy-400">pts</p>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 pt-4 border-t border-navy-50 grid grid-cols-3 gap-3 text-center">
            <div>
              <p className="text-lg font-800 text-navy-800">{clubRankingsData.reduce((s, c) => s + c.medals, 0)}</p>
              <p className="text-xs text-navy-400">Médailles</p>
            </div>
            <div>
              <p className="text-lg font-800 text-navy-800">{clubRankingsData.reduce((s, c) => s + c.athletes, 0)}</p>
              <p className="text-xs text-navy-400">Athlètes</p>
            </div>
            <div>
              <p className="text-lg font-800 text-navy-800">{clubRankingsData.length}</p>
              <p className="text-xs text-navy-400">Clubs</p>
            </div>
          </div>
        </div>

        {/* Full rankings table */}
        <div className="xl:col-span-2 bg-white rounded-xl border border-navy-100 card-shadow overflow-hidden">
          <div className="p-5 border-b border-navy-50">
            <h3 className="text-sm font-700 text-navy-800">Classement complet</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-navy-50">
                  <th className="text-center px-3 py-3 text-navy-400 font-600">#</th>
                  <th className="text-left px-4 py-3 text-navy-400 font-600">Club</th>
                  <th className="text-center px-3 py-3 text-navy-400 font-600">Athlètes</th>
                  <th className="text-center px-3 py-3 text-navy-400 font-600">Médailles</th>
                  <th className="text-center px-3 py-3 text-navy-400 font-600">Évén.</th>
                  <th className="text-right px-4 py-3 text-navy-400 font-600">Score</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((club, i) => (
                  <tr key={club.club} className="border-b border-navy-50 last:border-0 hover:bg-navy-50/50 transition-colors">
                    <td className="px-3 py-3 text-center">
                      <span className={`w-6 h-6 rounded-full flex items-center justify-center font-700 mx-auto ${
                        i === 0 ? 'bg-amber-100 text-amber-700' :
                        i === 1 ? 'bg-slate-100 text-slate-600' :
                        i === 2 ? 'bg-orange-100 text-orange-600': 'bg-navy-50 text-navy-500'
                      }`}>{i + 1}</span>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-600 text-navy-700">{club.club}</p>
                      <p className="text-navy-400">{club.ligue}</p>
                    </td>
                    <td className="px-3 py-3 text-center font-600 text-navy-700">{club.athletes}</td>
                    <td className="px-3 py-3 text-center">
                      <span className="flex items-center justify-center gap-1 font-600 text-amber-600">
                        <Medal size={11} />
                        {club.medals}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-center font-600 text-navy-700">{club.events}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <span className={`flex items-center gap-0.5 text-xs font-600 ${
                          club.trend === 'up' ? 'text-green-600' :
                          club.trend === 'down' ? 'text-red-500' : 'text-navy-400'
                        }`}>
                          {club.trend === 'up' ? <TrendingUp size={11} /> : club.trend === 'down' ? <TrendingDown size={11} /> : null}
                          {club.delta}
                        </span>
                        <span className="font-800 text-navy-800">{club.score}</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}

// ─── Section 4: Formation Completion Trends ───────────────────────────────────

function FormationTrendsSection() {
  const totalPlanifiees = formationTrendsData.reduce((s, f) => s + f.planifiees, 0);
  const totalCompletees = formationTrendsData.reduce((s, f) => s + f.completees, 0);
  const avgCompletion = ((totalCompletees / totalPlanifiees) * 100).toFixed(1);
  const totalParticipants = formationTrendsData.reduce((s, f) => s + f.participants, 0);

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-800 text-navy-800 flex items-center gap-2">
          <BookOpen size={18} className="text-purple-500" />
          Tendances de complétion des formations
        </h2>
        <p className="text-xs text-navy-400 mt-0.5">Formations planifiées vs complétées et participation — saison 2025–2026</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Formations planifiées', value: String(totalPlanifiees), sub: 'Cette saison', icon: Calendar, color: 'text-blue-600', iconBg: 'bg-blue-50', trend: 'up' as const, trendVal: '+8 vs S-1' },
          { label: 'Formations complétées', value: String(totalCompletees), sub: `${avgCompletion}% de complétion`, icon: Target, color: 'text-green-600', iconBg: 'bg-green-50', trend: 'up' as const, trendVal: '+6 vs S-1' },
          { label: 'Taux de complétion', value: `${avgCompletion}%`, sub: 'Moyenne saison', icon: Star, color: 'text-purple-600', iconBg: 'bg-purple-50', trend: 'up' as const, trendVal: '+4.2%' },
          { label: 'Total participants', value: totalParticipants.toLocaleString(), sub: 'Toutes formations', icon: Users, color: 'text-amber-600', iconBg: 'bg-amber-50', trend: 'up' as const, trendVal: '+312' },
        ].map((card) => (
          <KPISummaryCard key={card.label} {...card} />
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-5">
        {/* Completion trend chart */}
        <div className="xl:col-span-3 bg-white rounded-xl border border-navy-100 card-shadow p-5">
          <h3 className="text-sm font-700 text-navy-800 mb-1">Planifiées vs Complétées par mois</h3>
          <p className="text-xs text-navy-400 mb-4">Nombre de formations</p>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={formationTrendsData} margin={{ top: 4, right: 4, left: -24, bottom: 0 }} barGap={4}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="mois" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
              <Tooltip content={<CustomTooltip />} />
              <Bar dataKey="planifiees" name="Planifiées" fill="#c4b5fd" radius={[3, 3, 0, 0]} />
              <Bar dataKey="completees" name="Complétées" fill="#8b5cf6" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Pie chart by type + completion rate */}
        <div className="xl:col-span-2 space-y-4">
          <div className="bg-white rounded-xl border border-navy-100 card-shadow p-5">
            <h3 className="text-sm font-700 text-navy-800 mb-3">Répartition par type</h3>
            <div className="flex items-center gap-4">
              <ResponsiveContainer width={120} height={120}>
                <PieChart>
                  <Pie data={formationByType} cx="50%" cy="50%" innerRadius={30} outerRadius={55} dataKey="value" paddingAngle={2}>
                    {formationByType.map((entry, i) => (
                      <Cell key={i} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="flex-1 space-y-1.5">
                {formationByType.map((f) => (
                  <div key={f.name} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: f.color }} />
                      <span className="text-navy-600">{f.name}</span>
                    </div>
                    <span className="font-600 text-navy-700">{f.value}%</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-navy-100 card-shadow p-5">
            <h3 className="text-sm font-700 text-navy-800 mb-3">Taux de complétion mensuel</h3>
            <div className="space-y-2.5">
              {formationTrendsData.map((f) => (
                <div key={f.mois} className="flex items-center gap-3">
                  <span className="w-8 text-xs text-navy-400 font-500 shrink-0">{f.mois}</span>
                  <div className="flex-1 h-2 bg-navy-100 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full bg-purple-500 transition-all duration-700"
                      style={{ width: `${f.taux}%` }}
                    />
                  </div>
                  <span className="text-xs font-700 text-navy-700 w-10 text-right">{f.taux}%</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function FederationKPIsPage() {
  return (
    <div className="min-h-screen bg-navy-50/30">
      <TopBar />
      <main className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8 space-y-10">
        {/* Page header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-800 text-navy-900">KPIs Fédération</h1>
            <p className="text-sm text-navy-400 mt-1">
              Indicateurs clés de performance — saison 2025–2026
            </p>
          </div>
          <div className="flex items-center gap-2 px-4 py-2 bg-white rounded-xl border border-navy-100 card-shadow text-xs text-navy-500">
            <Calendar size={14} className="text-primary-500" />
            Mis à jour : Avr 2026
          </div>
        </div>

        {/* Summary KPIs row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <KPISummaryCard icon={Trophy} label="Taux de participation moyen" value="89.4%" sub="7 événements · saison" trend="up" trendVal="+3.2%" color="text-primary-600" iconBg="bg-primary-50" />
          <KPISummaryCard icon={Award} label="Taux de promotion global" value="82.4%" sub="7 040 candidats" trend="up" trendVal="+1.8%" color="text-amber-600" iconBg="bg-amber-50" />
          <KPISummaryCard icon={Building2} label="Score moyen des clubs" value="82.0" sub="8 clubs classés" trend="up" trendVal="+4.1 pts" color="text-blue-600" iconBg="bg-blue-50" />
          <KPISummaryCard icon={BookOpen} label="Taux de complétion formations" value="91.5%" sub="80 formations planifiées" trend="up" trendVal="+4.2%" color="text-purple-600" iconBg="bg-purple-50" />
        </div>

        {/* Section 1 */}
        <EventParticipationSection />

        {/* Section 2 */}
        <BeltProgressionSection />

        {/* Section 3 */}
        <ClubRankingsSection />

        {/* Section 4 */}
        <FormationTrendsSection />
      </main>
    </div>
  );
}
