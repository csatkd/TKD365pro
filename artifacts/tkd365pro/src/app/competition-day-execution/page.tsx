'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { Users, CheckCircle2, XCircle, Clock, Search, Trophy, Swords, Star, Zap, RefreshCw, UserCheck, UserX, LayoutGrid, List, CalendarDays, Loader2, Shield, X } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'kyorugi' | 'poomsae' | 'casse';
type CheckinStatus = 'checked_in' | 'absent' | 'pending' | 'withdrawn';
type MatchStatus = 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
type ActiveTab = 'roster' | 'checkin' | 'bracket';

interface Competition {
  id: string;
  name: string;
  status: string;
  date_start: string;
  comp_type?: string;
  venue?: string;
  city?: string;
}

interface Participant {
  id: string;
  name: string;
  club: string;
  belt_grade: string;
  gender: 'H' | 'F';
  age_category: string;
  category: string;
  discipline: Discipline;
  weight?: number;
  license_no?: string;
  checkin_status: CheckinStatus;
  checkin_time?: string;
  seed?: number;
}

interface BracketMatch {
  id: string;
  round_name: string;
  match_number: number;
  tatami?: number;
  red_name: string;
  red_club: string;
  red_score: number;
  red_penalties: number;
  blue_name: string;
  blue_club: string;
  blue_score: number;
  blue_penalties: number;
  winner_side: 'red' | 'blue' | null;
  win_method: string;
  match_status: MatchStatus;
  discipline: Discipline;
  category: string;
}

interface ScheduledMatchSlot {
  id: string;
  category_name: string;
  match_id: string;
  red_athlete: string;
  blue_athlete: string;
  round_name: string;
  tatami_number: number;
  scheduled_time: string;
  duration_minutes: number;
  slot_status: MatchStatus;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const checkinStatusConfig: Record<CheckinStatus, { label: string; color: string; icon: React.ReactNode; dot: string }> = {
  checked_in: { label: 'Présent', color: 'bg-green-100 text-green-700', icon: <CheckCircle2 size={13} />, dot: 'bg-green-500' },
  pending:    { label: 'En attente', color: 'bg-amber-100 text-amber-700', icon: <Clock size={13} />, dot: 'bg-amber-500 animate-pulse' },
  absent:     { label: 'Absent', color: 'bg-red-100 text-red-700', icon: <XCircle size={13} />, dot: 'bg-red-500' },
  withdrawn:  { label: 'Retiré', color: 'bg-gray-100 text-gray-500', icon: <UserX size={13} />, dot: 'bg-gray-400' },
};

const matchStatusConfig: Record<MatchStatus, { label: string; color: string; dot: string }> = {
  scheduled:   { label: 'Planifié',  color: 'bg-blue-100 text-blue-700',    dot: 'bg-blue-500' },
  in_progress: { label: 'En cours',  color: 'bg-orange-100 text-orange-700', dot: 'bg-orange-500 animate-pulse' },
  completed:   { label: 'Terminé',   color: 'bg-green-100 text-green-700',  dot: 'bg-green-500' },
  cancelled:   { label: 'Annulé',    color: 'bg-gray-100 text-gray-500',    dot: 'bg-gray-400' },
};

const disciplineConfig: Record<Discipline, { label: string; color: string; bg: string; border: string; icon: React.ReactNode }> = {
  kyorugi: { label: 'Kyorugi', color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200', icon: <Swords size={14} /> },
  poomsae: { label: 'Poomsae', color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200', icon: <Star size={14} /> },
  casse:   { label: 'Cassé', color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200', icon: <Zap size={14} /> },
};

const ROUND_ORDER = ['Poules', 'Quarts de finale', 'Demi-finales', 'Petite finale', 'Finale', 'Ronde 1'];

// ─── Checkin Status Badge ─────────────────────────────────────────────────────

function CheckinBadge({ status }: { status: CheckinStatus }) {
  const cfg = checkinStatusConfig[status];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-700 ${cfg.color}`}>
      {cfg.icon}
      {cfg.label}
    </span>
  );
}

// ─── Roster Tab ───────────────────────────────────────────────────────────────

function RosterTab({ participants, loading }: { participants: Participant[]; loading: boolean }) {
  const [search, setSearch] = useState('');
  const [disciplineFilter, setDisciplineFilter] = useState<'all' | Discipline>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');

  const categories = Array.from(new Set(participants.map(p => p.category)));

  const filtered = participants.filter(p => {
    const matchSearch = !search || p.name.toLowerCase().includes(search.toLowerCase()) || p.club.toLowerCase().includes(search.toLowerCase()) || (p.license_no || '').toLowerCase().includes(search.toLowerCase());
    const matchDisc = disciplineFilter === 'all' || p.discipline === disciplineFilter;
    const matchCat = categoryFilter === 'all' || p.category === categoryFilter;
    return matchSearch && matchDisc && matchCat;
  });

  const stats = {
    total: participants.length,
    checked_in: participants.filter(p => p.checkin_status === 'checked_in').length,
    pending: participants.filter(p => p.checkin_status === 'pending').length,
    absent: participants.filter(p => p.checkin_status === 'absent').length,
    withdrawn: participants.filter(p => p.checkin_status === 'withdrawn').length,
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Total inscrits', value: stats.total, color: 'text-navy-700', bg: 'bg-navy-50', border: 'border-navy-200' },
          { label: 'Présents', value: stats.checked_in, color: 'text-green-700', bg: 'bg-green-50', border: 'border-green-200' },
          { label: 'En attente', value: stats.pending, color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200' },
          { label: 'Absents', value: stats.absent, color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200' },
        ].map(s => (
          <div key={s.label} className={`rounded-xl border ${s.border} ${s.bg} px-4 py-3`}>
            <div className={`text-2xl font-800 ${s.color}`}>{s.value}</div>
            <div className="text-xs text-navy-500 font-600 mt-0.5">{s.label}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
          <input
            type="text"
            placeholder="Rechercher par nom, club, licence…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm border border-navy-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
          />
        </div>
        <select
          value={disciplineFilter}
          onChange={e => setDisciplineFilter(e.target.value as 'all' | Discipline)}
          className="px-3 py-2 text-sm border border-navy-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
        >
          <option value="all">Toutes disciplines</option>
          <option value="kyorugi">Kyorugi</option>
          <option value="poomsae">Poomsae</option>
          <option value="casse">Cassé</option>
        </select>
        <select
          value={categoryFilter}
          onChange={e => setCategoryFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-navy-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
        >
          <option value="all">Toutes catégories</option>
          {categories.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        <div className="flex border border-navy-200 rounded-xl overflow-hidden">
          <button onClick={() => setViewMode('table')} className={`px-3 py-2 transition-colors ${viewMode === 'table' ? 'bg-primary-600 text-white' : 'bg-white text-navy-500 hover:bg-navy-50'}`}>
            <List size={14} />
          </button>
          <button onClick={() => setViewMode('grid')} className={`px-3 py-2 transition-colors ${viewMode === 'grid' ? 'bg-primary-600 text-white' : 'bg-white text-navy-500 hover:bg-navy-50'}`}>
            <LayoutGrid size={14} />
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 size={24} className="animate-spin text-primary-500" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 text-navy-400">
          <Users size={32} className="mx-auto mb-3 opacity-40" />
          <p className="text-sm font-600">Aucun participant trouvé</p>
          {participants.length === 0 && <p className="text-xs mt-1 opacity-60">Aucune inscription enregistrée pour cette compétition</p>}
        </div>
      ) : viewMode === 'table' ? (
        <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-navy-50 border-b border-navy-100">
                  <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">#</th>
                  <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Athlète</th>
                  <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Club</th>
                  <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Discipline</th>
                  <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Catégorie</th>
                  <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Ceinture</th>
                  <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Statut</th>
                  <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Heure</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-50">
                {filtered.map((p, idx) => {
                  const disc = disciplineConfig[p.discipline];
                  return (
                    <tr key={p.id} className="hover:bg-navy-50/50 transition-colors">
                      <td className="px-4 py-3 text-navy-400 font-600 text-xs">{idx + 1}</td>
                      <td className="px-4 py-3">
                        <div className="font-700 text-navy-800">{p.name}</div>
                        {p.license_no && <div className="text-xs text-navy-400 font-500">{p.license_no}</div>}
                      </td>
                      <td className="px-4 py-3 text-navy-600 font-600 text-xs">{p.club}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-700 ${disc.bg} ${disc.color} border ${disc.border}`}>
                          {disc.icon} {disc.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-navy-600 text-xs font-600">{p.category}</td>
                      <td className="px-4 py-3 text-navy-600 text-xs font-600">{p.belt_grade}</td>
                      <td className="px-4 py-3"><CheckinBadge status={p.checkin_status} /></td>
                      <td className="px-4 py-3 text-navy-500 text-xs font-600">{p.checkin_time || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filtered.map(p => {
            const disc = disciplineConfig[p.discipline];
            return (
              <div key={p.id} className="bg-white rounded-2xl border border-navy-100 p-4 hover:shadow-md transition-shadow">
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <div className="font-700 text-navy-800">{p.name}</div>
                    <div className="text-xs text-navy-400 font-500 mt-0.5">{p.license_no}</div>
                  </div>
                  <CheckinBadge status={p.checkin_status} />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-xs text-navy-600">
                    <Shield size={11} className="text-navy-400" />
                    <span className="font-600">{p.club}</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-navy-600">
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-700 ${disc.bg} ${disc.color} border ${disc.border}`}>
                      {disc.icon} {disc.label}
                    </span>
                    <span className="text-navy-500">{p.category}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-navy-500">
                    <span>{p.belt_grade}</span>
                    {p.checkin_time && <span className="font-600 text-green-600">✓ {p.checkin_time}</span>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── Check-in Tab ─────────────────────────────────────────────────────────────

function CheckinTab({
  participants,
  loading,
  onUpdateStatus,
}: {
  participants: Participant[];
  loading: boolean;
  onUpdateStatus: (id: string, status: CheckinStatus) => void;
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | CheckinStatus>('all');
  const [disciplineFilter, setDisciplineFilter] = useState<'all' | Discipline>('all');

  const filtered = participants.filter(p => {
    const matchSearch = !search || p.name.toLowerCase().includes(search.toLowerCase()) || p.club.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === 'all' || p.checkin_status === statusFilter;
    const matchDisc = disciplineFilter === 'all' || p.discipline === disciplineFilter;
    return matchSearch && matchStatus && matchDisc;
  });

  const total = participants.length;
  const checkedIn = participants.filter(p => p.checkin_status === 'checked_in').length;
  const pct = total > 0 ? Math.round((checkedIn / total) * 100) : 0;

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-2xl border border-navy-100 p-5">
        <div className="flex items-center justify-between mb-3">
          <div>
            <div className="text-sm font-700 text-navy-700">Progression des pointages</div>
            <div className="text-xs text-navy-400 mt-0.5">{checkedIn} / {total} participants pointés</div>
          </div>
          <div className="text-2xl font-800 text-primary-600">{pct}%</div>
        </div>
        <div className="h-3 bg-navy-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-primary-500 to-green-500 rounded-full transition-all duration-500"
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="flex gap-4 mt-3">
          {Object.entries(checkinStatusConfig).map(([key, cfg]) => {
            const count = participants.filter(p => p.checkin_status === key).length;
            return (
              <div key={key} className="flex items-center gap-1.5 text-xs">
                <span className={`w-2 h-2 rounded-full ${cfg.dot.replace(' animate-pulse', '')}`} />
                <span className="text-navy-500 font-600">{cfg.label}: <span className="text-navy-700">{count}</span></span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
          <input
            type="text"
            placeholder="Rechercher un participant…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm border border-navy-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
          />
        </div>
        <select
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value as 'all' | CheckinStatus)}
          className="px-3 py-2 text-sm border border-navy-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
        >
          <option value="all">Tous les statuts</option>
          <option value="checked_in">Présents</option>
          <option value="pending">En attente</option>
          <option value="absent">Absents</option>
          <option value="withdrawn">Retirés</option>
        </select>
        <select
          value={disciplineFilter}
          onChange={e => setDisciplineFilter(e.target.value as 'all' | Discipline)}
          className="px-3 py-2 text-sm border border-navy-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
        >
          <option value="all">Toutes disciplines</option>
          <option value="kyorugi">Kyorugi</option>
          <option value="poomsae">Poomsae</option>
          <option value="casse">Cassé</option>
        </select>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 size={24} className="animate-spin text-primary-500" />
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-navy-50 border-b border-navy-100">
                  <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Participant</th>
                  <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Discipline / Catégorie</th>
                  <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Statut actuel</th>
                  <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Heure pointage</th>
                  <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-50">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-12 text-center text-navy-400 text-sm">
                      Aucun participant trouvé
                    </td>
                  </tr>
                ) : filtered.map(p => {
                  const disc = disciplineConfig[p.discipline];
                  return (
                    <tr key={p.id} className="hover:bg-navy-50/40 transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-700 text-navy-800">{p.name}</div>
                        <div className="text-xs text-navy-400">{p.club}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-700 ${disc.bg} ${disc.color} border ${disc.border}`}>
                          {disc.icon} {disc.label}
                        </span>
                        <div className="text-xs text-navy-500 mt-1">{p.category}</div>
                      </td>
                      <td className="px-4 py-3"><CheckinBadge status={p.checkin_status} /></td>
                      <td className="px-4 py-3 text-xs font-600 text-navy-500">{p.checkin_time || '—'}</td>
                      <td className="px-4 py-3">
                        <div className="flex gap-1.5">
                          {p.checkin_status !== 'checked_in' && (
                            <button
                              onClick={() => onUpdateStatus(p.id, 'checked_in')}
                              className="flex items-center gap-1 px-2.5 py-1.5 bg-green-50 text-green-700 border border-green-200 rounded-lg text-xs font-700 hover:bg-green-100 transition-colors"
                            >
                              <UserCheck size={12} /> Pointer
                            </button>
                          )}
                          {p.checkin_status !== 'absent' && p.checkin_status !== 'withdrawn' && (
                            <button
                              onClick={() => onUpdateStatus(p.id, 'absent')}
                              className="flex items-center gap-1 px-2.5 py-1.5 bg-red-50 text-red-700 border border-red-200 rounded-lg text-xs font-700 hover:bg-red-100 transition-colors"
                            >
                              <UserX size={12} /> Absent
                            </button>
                          )}
                          {p.checkin_status === 'checked_in' && (
                            <button
                              onClick={() => onUpdateStatus(p.id, 'pending')}
                              className="flex items-center gap-1 px-2.5 py-1.5 bg-amber-50 text-amber-700 border border-amber-200 rounded-lg text-xs font-700 hover:bg-amber-100 transition-colors"
                            >
                              <X size={12} /> Annuler
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Bracket Tab ──────────────────────────────────────────────────────────────

function BracketTab({ matches, scheduledSlots, loading }: { matches: BracketMatch[]; scheduledSlots: ScheduledMatchSlot[]; loading: boolean }) {
  const [disciplineFilter, setDisciplineFilter] = useState<'all' | Discipline>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');

  const categories = Array.from(new Set(matches.map(m => m.category)));

  const filtered = matches.filter(m => {
    const matchDisc = disciplineFilter === 'all' || m.discipline === disciplineFilter;
    const matchCat = categoryFilter === 'all' || m.category === categoryFilter;
    return matchDisc && matchCat;
  });

  const rounds = ROUND_ORDER.filter(r => filtered.some(m => m.round_name === r));
  const otherRounds = Array.from(new Set(filtered.map(m => m.round_name))).filter(r => !ROUND_ORDER.includes(r));
  const allRounds = [...rounds, ...otherRounds];

  const liveCount = matches.filter(m => m.match_status === 'in_progress').length;
  const completedCount = matches.filter(m => m.match_status === 'completed').length;
  const scheduledCount = matches.filter(m => m.match_status === 'scheduled').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-3 items-center">
        <div className="flex items-center gap-2 bg-orange-50 border border-orange-200 rounded-xl px-4 py-2.5">
          <span className="w-2 h-2 rounded-full bg-orange-500 animate-pulse" />
          <span className="text-sm font-700 text-orange-700">{liveCount} match{liveCount !== 1 ? 's' : ''} en cours</span>
        </div>
        <div className="flex items-center gap-2 bg-green-50 border border-green-200 rounded-xl px-4 py-2.5">
          <CheckCircle2 size={14} className="text-green-600" />
          <span className="text-sm font-700 text-green-700">{completedCount} terminé{completedCount !== 1 ? 's' : ''}</span>
        </div>
        <div className="flex items-center gap-2 bg-blue-50 border border-blue-200 rounded-xl px-4 py-2.5">
          <Clock size={14} className="text-blue-600" />
          <span className="text-sm font-700 text-blue-700">{scheduledCount} planifié{scheduledCount !== 1 ? 's' : ''}</span>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <select
          value={disciplineFilter}
          onChange={e => setDisciplineFilter(e.target.value as 'all' | Discipline)}
          className="px-3 py-2 text-sm border border-navy-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
        >
          <option value="all">Toutes disciplines</option>
          <option value="kyorugi">Kyorugi</option>
          <option value="poomsae">Poomsae</option>
          <option value="casse">Cassé</option>
        </select>
        <select
          value={categoryFilter}
          onChange={e => setCategoryFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-navy-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
        >
          <option value="all">Toutes catégories</option>
          {categories.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      {scheduledSlots.length > 0 && (
        <section className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
          <div className="px-4 py-3 border-b border-navy-100 flex items-center justify-between">
            <h3 className="text-sm font-800 text-navy-700">Planification des tatamis</h3>
            <span className="text-xs font-700 text-primary-700 bg-primary-50 rounded-full px-2.5 py-1">
              {scheduledSlots.length} créneau{scheduledSlots.length !== 1 ? 'x' : ''}
            </span>
          </div>
          <div className="divide-y divide-navy-50 max-h-96 overflow-y-auto">
            {scheduledSlots.map(slot => {
              const status = matchStatusConfig[slot.slot_status];
              return (
                <div key={slot.id} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                  <div className="sm:w-32 shrink-0">
                    <p className="text-sm font-800 text-navy-800">
                      {new Date(slot.scheduled_time).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                      <span className="ml-2 text-xs font-700 text-primary-700">Tatami {slot.tatami_number}</span>
                    </p>
                    <p className="text-xs text-navy-400">{slot.duration_minutes} min · {slot.round_name}</p>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-700 text-navy-500">{slot.category_name}</p>
                    <p className="text-sm text-navy-700 truncate">{slot.red_athlete} <span className="text-navy-300">vs</span> {slot.blue_athlete}</p>
                  </div>
                  <span className={`inline-flex items-center gap-1 self-start sm:self-center px-2 py-0.5 rounded-full text-xs font-700 ${status.color}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${status.dot}`} />
                    {status.label}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 size={24} className="animate-spin text-primary-500" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 text-navy-400">
          <Trophy size={32} className="mx-auto mb-3 opacity-40" />
          <p className="text-sm font-600">Aucun match trouvé</p>
          {matches.length === 0 && scheduledSlots.length === 0 && <p className="text-xs mt-1 opacity-60">Les matchs apparaîtront ici après la génération du tableau</p>}
        </div>
      ) : (
        <div className="space-y-6">
          {allRounds.map(round => {
            const roundMatches = filtered.filter(m => m.round_name === round);
            if (roundMatches.length === 0) return null;
            return (
              <div key={round}>
                <div className="flex items-center gap-3 mb-3">
                  <h3 className="text-sm font-800 text-navy-700 uppercase tracking-wide">{round}</h3>
                  <div className="flex-1 h-px bg-navy-100" />
                  <span className="text-xs text-navy-400 font-600">{roundMatches.length} match{roundMatches.length !== 1 ? 's' : ''}</span>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  {roundMatches.map(match => {
                    const disc = disciplineConfig[match.discipline];
                    const status = matchStatusConfig[match.match_status];
                    const isLive = match.match_status === 'in_progress';
                    const isDone = match.match_status === 'completed';
                    return (
                      <div
                        key={match.id}
                        className={`bg-white rounded-2xl border overflow-hidden transition-shadow hover:shadow-md ${isLive ? 'border-orange-300 shadow-orange-100 shadow-md' : 'border-navy-100'}`}
                      >
                        <div className={`flex items-center justify-between px-4 py-2.5 ${isLive ? 'bg-orange-50' : 'bg-navy-50'} border-b ${isLive ? 'border-orange-200' : 'border-navy-100'}`}>
                          <div className="flex items-center gap-2">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-700 ${disc.bg} ${disc.color} border ${disc.border}`}>
                              {disc.icon} {disc.label}
                            </span>
                            <span className="text-xs text-navy-500 font-600">{match.category}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            {match.tatami && <span className="text-xs text-navy-400 font-600">Tatami {match.tatami}</span>}
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-700 ${status.color}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${status.dot}`} />
                              {status.label}
                            </span>
                          </div>
                        </div>

                        <div className="p-4">
                          <div className="flex items-center gap-3">
                            <div className={`flex-1 rounded-xl p-3 border ${match.winner_side === 'red' ? 'bg-red-50 border-red-300' : 'bg-red-50/50 border-red-100'}`}>
                              <div className="flex items-center gap-2 mb-2">
                                <span className="w-3 h-3 rounded-full bg-red-500 flex-shrink-0" />
                                <span className="text-xs font-700 text-red-800 truncate">{match.red_name || 'À déterminer'}</span>
                                {match.winner_side === 'red' && <Trophy size={12} className="text-amber-500 flex-shrink-0" />}
                              </div>
                              {match.red_club && <div className="text-xs text-red-600 font-500 truncate mb-2">{match.red_club}</div>}
                              {(isDone || isLive) && (
                                <div className="text-center">
                                  <div className={`text-3xl font-800 ${match.winner_side === 'red' ? 'text-red-700' : 'text-red-400'}`}>{match.red_score}</div>
                                  {match.red_penalties > 0 && <div className="text-xs text-red-500 font-600">-{match.red_penalties} Gam</div>}
                                </div>
                              )}
                            </div>

                            <div className="flex flex-col items-center gap-1">
                              <span className="text-xs font-800 text-navy-400">VS</span>
                              {match.match_number && <span className="text-xs text-navy-300 font-600">#{match.match_number}</span>}
                            </div>

                            <div className={`flex-1 rounded-xl p-3 border ${match.winner_side === 'blue' ? 'bg-blue-50 border-blue-300' : 'bg-blue-50/50 border-blue-100'}`}>
                              <div className="flex items-center gap-2 mb-2 justify-end">
                                {match.winner_side === 'blue' && <Trophy size={12} className="text-amber-500 flex-shrink-0" />}
                                <span className="text-xs font-700 text-blue-800 truncate">{match.blue_name || 'À déterminer'}</span>
                                <span className="w-3 h-3 rounded-full bg-blue-500 flex-shrink-0" />
                              </div>
                              {match.blue_club && <div className="text-xs text-blue-600 font-500 truncate mb-2 text-right">{match.blue_club}</div>}
                              {(isDone || isLive) && (
                                <div className="text-center">
                                  <div className={`text-3xl font-800 ${match.winner_side === 'blue' ? 'text-blue-700' : 'text-blue-400'}`}>{match.blue_score}</div>
                                  {match.blue_penalties > 0 && <div className="text-xs text-blue-500 font-600">-{match.blue_penalties} Gam</div>}
                                </div>
                              )}
                            </div>
                          </div>

                          {isDone && match.win_method && (
                            <div className="mt-3 text-center">
                              <span className="text-xs bg-navy-50 text-navy-500 px-3 py-1 rounded-full font-600">
                                Victoire par {match.win_method}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function CompetitionDayExecutionPage() {
  const { user } = useAuth();
  const { toasts, removeToast, success: toastSuccess, error: toastError } = useToast();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<ActiveTab>('roster');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);
  const [compsLoading, setCompsLoading] = useState(true);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [matches, setMatches] = useState<BracketMatch[]>([]);
  const [scheduledSlots, setScheduledSlots] = useState<ScheduledMatchSlot[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date());

  // Load competitions from `competitions` table
  useEffect(() => {
    const loadCompetitions = async () => {
      setCompsLoading(true);
      try {
        const { data, error } = await supabase
          .from('competitions')
          .select('id, name, status, date_start, comp_type, venue, city')
          .order('date_start', { ascending: false })
          .limit(20);
        if (!error && data && data.length > 0) {
          const mapped: Competition[] = data.map((c: any) => ({
            id: c.id,
            name: c.name,
            status: c.status || 'à venir',
            date_start: c.date_start || '',
            comp_type: c.comp_type,
            venue: c.venue,
            city: c.city,
          }));
          setCompetitions(mapped);
          setSelectedComp(mapped[0]);
        }
      } catch (err) {
        console.error('Failed to load competitions:', err);
      } finally {
        setCompsLoading(false);
      }
    };
    loadCompetitions();
  }, []);

  // Load participants and matches when competition changes
  useEffect(() => {
    if (!selectedComp) return;
    const loadData = async () => {
      setDataLoading(true);
      try {
        // Load kyorugi registrations as participants
        const { data: regs, error: regsError } = await supabase
          .from('kyorugi_registrations')
          .select('id, athlete_name, club_name, belt_grade, athlete_gender, age_category, weight_category, athlete_license, registration_status')
          .eq('competition_id', selectedComp.id);

        if (!regsError && regs) {
          const mapped: Participant[] = regs.map((r: any) => ({
            id: r.id,
            name: r.athlete_name || 'Inconnu',
            club: r.club_name || '',
            belt_grade: r.belt_grade || '',
            gender: (r.athlete_gender === 'F' ? 'F' : 'H') as 'H' | 'F',
            age_category: r.age_category || '',
            category: r.weight_category || '',
            discipline: 'kyorugi' as Discipline,
            license_no: r.athlete_license || '',
            checkin_status: r.registration_status === 'withdrawn' ? 'withdrawn' : 'pending',
          }));
          setParticipants(mapped);
        } else {
          setParticipants([]);
        }

        // Load kyorugi matches
        const { data: matchData, error: matchError } = await supabase
          .from('kyorugi_matches')
          .select('id, round_name, match_number, tatami, red_name, red_club, red_score, red_penalties, blue_name, blue_club, blue_score, blue_penalties, winner_side, win_method, match_status')
          .eq('competition_id', selectedComp.id)
          .order('match_number', { ascending: true });

        if (!matchError && matchData) {
          const mappedMatches: BracketMatch[] = matchData.map((m: any) => ({
            id: m.id,
            round_name: m.round_name || '',
            match_number: m.match_number || 0,
            tatami: m.tatami,
            red_name: m.red_name || '',
            red_club: m.red_club || '',
            red_score: m.red_score ?? 0,
            red_penalties: m.red_penalties ?? 0,
            blue_name: m.blue_name || '',
            blue_club: m.blue_club || '',
            blue_score: m.blue_score ?? 0,
            blue_penalties: m.blue_penalties ?? 0,
            winner_side: m.winner_side as 'red' | 'blue' | null,
            win_method: m.win_method || '',
            match_status: (m.match_status || 'scheduled') as MatchStatus,
            discipline: 'kyorugi' as Discipline,
            category: '',
          }));
          setMatches(mappedMatches);
        } else {
          setMatches([]);
        }

        const { data: slotData, error: slotError } = await supabase
          .from('tatami_match_slots')
          .select('id, category_name, match_id, round_name, tatami_number, scheduled_time, duration_minutes, slot_status')
          .eq('competition_id', selectedComp.id)
          .neq('slot_status', 'cancelled')
          .order('scheduled_time', { ascending: true });
        if (slotError) {
          console.error('Failed to load tatami schedule:', slotError);
          toastError(`Impossible de charger la planification des tatamis : ${slotError.message}`);
          setScheduledSlots([]);
        } else {
          setScheduledSlots((slotData || []).map((slot: any) => ({
            ...slot,
            slot_status: (slot.slot_status || 'scheduled') as MatchStatus,
          })));
        }
      } catch (err) {
        console.error('Failed to load competition data:', err);
        setParticipants([]);
        setMatches([]);
        setScheduledSlots([]);
      } finally {
        setDataLoading(false);
      }
    };
    loadData();
  }, [selectedComp, supabase, toastError]);

  const handleRefresh = useCallback(async () => {
    setLastRefresh(new Date());
    if (!selectedComp) return;
    setDataLoading(true);
    try {
      const { data: regs } = await supabase
        .from('kyorugi_registrations')
        .select('id, athlete_name, club_name, belt_grade, athlete_gender, age_category, weight_category, athlete_license, registration_status')
        .eq('competition_id', selectedComp.id);
      if (regs) {
        setParticipants(regs.map((r: any) => ({
          id: r.id,
          name: r.athlete_name || 'Inconnu',
          club: r.club_name || '',
          belt_grade: r.belt_grade || '',
          gender: (r.athlete_gender === 'F' ? 'F' : 'H') as 'H' | 'F',
          age_category: r.age_category || '',
          category: r.weight_category || '',
          discipline: 'kyorugi' as Discipline,
          license_no: r.athlete_license || '',
          checkin_status: r.registration_status === 'withdrawn' ? 'withdrawn' : 'pending',
        })));
      }
      const { data: matchData } = await supabase
        .from('kyorugi_matches')
        .select('id, round_name, match_number, tatami, red_name, red_club, red_score, red_penalties, blue_name, blue_club, blue_score, blue_penalties, winner_side, win_method, match_status')
        .eq('competition_id', selectedComp.id)
        .order('match_number', { ascending: true });
      if (matchData) {
        setMatches(matchData.map((m: any) => ({
          id: m.id,
          round_name: m.round_name || '',
          match_number: m.match_number || 0,
          tatami: m.tatami,
          red_name: m.red_name || '',
          red_club: m.red_club || '',
          red_score: m.red_score ?? 0,
          red_penalties: m.red_penalties ?? 0,
          blue_name: m.blue_name || '',
          blue_club: m.blue_club || '',
          blue_score: m.blue_score ?? 0,
          blue_penalties: m.blue_penalties ?? 0,
          winner_side: m.winner_side as 'red' | 'blue' | null,
          win_method: m.win_method || '',
          match_status: (m.match_status || 'scheduled') as MatchStatus,
          discipline: 'kyorugi' as Discipline,
          category: '',
        })));
      }
      const { data: slotData, error: slotError } = await supabase
        .from('tatami_match_slots')
        .select('id, category_name, match_id, round_name, tatami_number, scheduled_time, duration_minutes, slot_status')
        .eq('competition_id', selectedComp.id)
        .neq('slot_status', 'cancelled')
        .order('scheduled_time', { ascending: true });
      if (slotError) {
        toastError(`Impossible de charger la planification des tatamis : ${slotError.message}`);
      } else {
        setScheduledSlots((slotData || []).map((slot: any) => ({
          ...slot,
          slot_status: (slot.slot_status || 'scheduled') as MatchStatus,
        })));
      }
    } catch (err) {
      console.error('Refresh failed:', err);
    } finally {
      setDataLoading(false);
    }
    toastSuccess('Données actualisées');
  }, [selectedComp, supabase, toastSuccess, toastError]);

  const handleUpdateCheckin = useCallback(async (id: string, status: CheckinStatus) => {
    const p = participants.find(x => x.id === id);
    if (!p) return;

    // Optimistic update
    const now = new Date();
    const timeStr = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    setParticipants(prev => prev.map(x =>
      x.id === id
        ? { ...x, checkin_status: status, checkin_time: status === 'checked_in' ? timeStr : undefined }
        : x
    ));

    // Write check-in to event_checkins table
    if (status === 'checked_in' && selectedComp && user) {
      try {
        await supabase.from('event_checkins').upsert({
          athlete_name: p.name,
          club: p.club,
          belt: p.belt_grade,
          license_no: p.license_no || '',
          checkin_method: 'manual',
          checkin_at: now.toISOString(),
          verified_by: user.id,
          session_label: selectedComp.name,
          notes: `Pointage jour J — ${selectedComp.name}`,
        }, { onConflict: 'license_no' });
      } catch (err) {
        console.error('Failed to write check-in:', err);
      }
    }

    if (status === 'checked_in') toastSuccess(`${p.name} pointé avec succès`);
    else if (status === 'absent') toastError(`${p.name} marqué absent`);
  }, [participants, selectedComp, user, supabase, toastSuccess, toastError]);

  const tabs: { key: ActiveTab; label: string; icon: React.ReactNode; count?: number }[] = [
    { key: 'roster', label: 'Roster Participants', icon: <Users size={15} />, count: participants.length },
    { key: 'checkin', label: 'Pointage Check-in', icon: <UserCheck size={15} />, count: participants.filter(p => p.checkin_status === 'checked_in').length },
    { key: 'bracket', label: 'Tableaux en Direct', icon: <Trophy size={15} />, count: matches.filter(m => m.match_status === 'in_progress').length },
  ];

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-800 text-navy-900">Exécution Jour J</h1>
            <p className="text-sm text-navy-500 mt-1">Roster, pointage et tableaux en temps réel</p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-navy-400 font-600">
              Actualisé à {lastRefresh.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
            </span>
            <button
              onClick={handleRefresh}
              className="flex items-center gap-2 px-4 py-2 bg-white border border-navy-200 rounded-xl text-sm font-700 text-navy-600 hover:bg-navy-50 transition-colors"
            >
              <RefreshCw size={14} /> Actualiser
            </button>
          </div>
        </div>

        {/* Competition Selector */}
        <div className="bg-white rounded-2xl border border-navy-100 p-4 mb-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex items-center gap-2 text-sm font-700 text-navy-600 flex-shrink-0">
              <CalendarDays size={16} className="text-primary-500" />
              Compétition :
            </div>
            {compsLoading ? (
              <div className="flex items-center gap-2 text-sm text-navy-400">
                <Loader2 size={14} className="animate-spin" /> Chargement…
              </div>
            ) : competitions.length === 0 ? (
              <div className="text-sm text-navy-400">Aucune compétition disponible. Créez d'abord une compétition.</div>
            ) : (
              <select
                value={selectedComp?.id || ''}
                onChange={e => {
                  const comp = competitions.find(c => c.id === e.target.value) || null;
                  setSelectedComp(comp);
                }}
                className="flex-1 px-3 py-2 text-sm border border-navy-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white font-600 text-navy-700"
              >
                <option value="">— Sélectionner une compétition —</option>
                {competitions.map(c => (
                  <option key={c.id} value={c.id}>{c.name}{c.city ? ` · ${c.city}` : ''}</option>
                ))}
              </select>
            )}
            {selectedComp && (
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-green-50 text-green-700 border border-green-200 rounded-full text-xs font-700">
                  <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                  En direct
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-white border border-navy-100 rounded-2xl p-1 mb-6 overflow-x-auto">
          {tabs.map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-700 transition-all whitespace-nowrap flex-1 justify-center ${
                activeTab === tab.key
                  ? 'bg-primary-600 text-white shadow-sm'
                  : 'text-navy-500 hover:text-navy-700 hover:bg-navy-50'
              }`}
            >
              {tab.icon}
              {tab.label}
              {tab.count !== undefined && (
                <span className={`px-1.5 py-0.5 rounded-full text-xs font-800 ${
                  activeTab === tab.key ? 'bg-white/20 text-white' : 'bg-navy-100 text-navy-600'
                }`}>
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Tab Content */}
        {activeTab === 'roster' && (
          <RosterTab participants={participants} loading={dataLoading} />
        )}
        {activeTab === 'checkin' && (
          <CheckinTab participants={participants} loading={dataLoading} onUpdateStatus={handleUpdateCheckin} />
        )}
        {activeTab === 'bracket' && (
          <BracketTab matches={matches} scheduledSlots={scheduledSlots} loading={dataLoading} />
        )}
      </div>
    </div>
  );
}
