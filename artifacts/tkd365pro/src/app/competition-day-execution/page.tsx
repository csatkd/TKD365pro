'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { Users, CheckCircle2, XCircle, Clock, Search, Trophy, Swords, Star, Zap, RefreshCw, UserCheck, UserX, LayoutGrid, List, CalendarDays, Loader2, Shield, X, Wifi, WifiOff, CloudUpload, AlertTriangle } from 'lucide-react';
import { getLastCompetitionForUser, readCompetitionSnapshot, setLastCompetitionForUser, writeCompetitionSnapshot } from '@/lib/competitionOfflineStore';
import {
  mapCompetitionDayParticipants,
  mapCompetitionDaySlots,
  mapKyorugiMatches,
  mapScoringBouts,
  normalizeCompetitionDiscipline,
  type CompetitionDayCheckinStatus as CheckinStatus,
  type CompetitionDayDiscipline as Discipline,
  type CompetitionDayMatch as BracketMatch,
  type CompetitionDayMatchStatus as MatchStatus,
  type CompetitionDayParticipant as Participant,
  type CompetitionDayScheduledSlot as ScheduledMatchSlot,
} from '@/lib/competitionDayExecution';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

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

type LocalAttendanceStatus = 'pending' | 'syncing' | 'synced' | 'failed' | 'conflict';
interface LocalAttendanceAction {
  id: string;
  userId: string;
  competitionId: string;
  participantId: string;
  source: Participant['registration_source'];
  discipline: Discipline;
  status: CheckinStatus;
  baseExists: boolean;
  baseStatus: string | null;
  baseMarkedAt: string | null;
  createdAt: string;
  state: LocalAttendanceStatus;
  errorMessage?: string;
}

interface CompetitionDaySnapshotData {
  competition: Competition;
  participants: Participant[];
  matches: BracketMatch[];
  scheduledSlots: ScheduledMatchSlot[];
}

const ATTENDANCE_QUEUE_PREFIX = 'tkd365-competition-day-attendance-v1:';
const attendanceQueueKey = (userId: string) => `${ATTENDANCE_QUEUE_PREFIX}${encodeURIComponent(userId)}`;
const newAttendanceActionId = () => (typeof crypto !== 'undefined' && crypto.randomUUID)
  ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, character => {
    const random = Math.floor(Math.random() * 16);
    return (character === 'x' ? random : (random & 0x3) | 0x8).toString(16);
  });

class OfflineAttendanceConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OfflineAttendanceConflictError';
  }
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
  casse:   { label: 'Casse', color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200', icon: <Zap size={14} /> },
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
          <option value="casse">Casse</option>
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
          <option value="casse">Casse</option>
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

  const categories = Array.from(new Set([
    ...matches.map(m => m.category),
    ...scheduledSlots.map(slot => slot.category_name),
  ].filter(Boolean)));

  const filtered = matches.filter(m => {
    const matchDisc = disciplineFilter === 'all' || m.discipline === disciplineFilter;
    const matchCat = categoryFilter === 'all' || m.category === categoryFilter;
    return matchDisc && matchCat;
  });
  const filteredSlots = scheduledSlots.filter(slot => {
    const matchDisc = disciplineFilter === 'all' || slot.discipline === disciplineFilter;
    const matchCat = categoryFilter === 'all' || slot.category_name === categoryFilter;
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
          <option value="casse">Casse</option>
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

      {filteredSlots.length > 0 && (
        <section className="bg-white rounded-2xl border border-navy-100 overflow-hidden">
          <div className="px-4 py-3 border-b border-navy-100 flex items-center justify-between">
            <h3 className="text-sm font-800 text-navy-700">Planification des tatamis</h3>
            <span className="text-xs font-700 text-primary-700 bg-primary-50 rounded-full px-2.5 py-1">
              {filteredSlots.length} créneau{filteredSlots.length !== 1 ? 'x' : ''}
            </span>
          </div>
          <div className="divide-y divide-navy-50 max-h-96 overflow-y-auto">
            {filteredSlots.map(slot => {
              const status = matchStatusConfig[slot.slot_status];
              const disc = slot.discipline ? disciplineConfig[slot.discipline] : null;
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
                    <div className="flex flex-wrap items-center gap-2">
                      {disc && (
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-700 ${disc.bg} ${disc.color} border ${disc.border}`}>
                          {disc.icon} {disc.label}
                        </span>
                      )}
                      <p className="text-xs font-700 text-navy-500">{slot.category_name}</p>
                    </div>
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
                                  {match.discipline === 'kyorugi' && match.red_penalties > 0 && <div className="text-xs text-red-500 font-600">-{match.red_penalties} Gam</div>}
                                </div>
                              )}
                            </div>

                            <div className="flex flex-col items-center gap-1">
                              <span className="text-xs font-800 text-navy-400">{match.discipline === 'kyorugi' ? 'VS' : 'SCORES'}</span>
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
                                  {match.discipline === 'kyorugi' && match.blue_penalties > 0 && <div className="text-xs text-blue-500 font-600">-{match.blue_penalties} Gam</div>}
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
  const [isOnline, setIsOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [snapshotInfo, setSnapshotInfo] = useState<{ savedAt: string; stale: boolean } | null>(null);
  const [dataWarning, setDataWarning] = useState('');
  const [attendanceQueue, setAttendanceQueue] = useState<LocalAttendanceAction[]>([]);
  const [attendanceSyncing, setAttendanceSyncing] = useState(false);
  const dataRequestId = useRef(0);

  useEffect(() => {
    const online = () => setIsOnline(true);
    const offline = () => setIsOnline(false);
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    return () => {
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
    };
  }, []);

  useEffect(() => {
    if (!user?.id) {
      setAttendanceQueue([]);
      return;
    }
    try {
      const raw = localStorage.getItem(attendanceQueueKey(user.id));
      const parsed = raw ? JSON.parse(raw) : [];
      setAttendanceQueue(Array.isArray(parsed) ? parsed.filter((item: LocalAttendanceAction) => item?.userId === user.id) : []);
    } catch {
      setDataWarning('La file locale de pointage est illisible; aucune action n’a été supprimée.');
      setAttendanceQueue([]);
    }
  }, [user?.id]);

  const persistAttendanceQueue = (queue: LocalAttendanceAction[]) => {
    if (!user?.id || queue.some(action => action.userId !== user.id)) {
      throw new Error('La file de pointage ne correspond pas au compte connecté.');
    }
    try {
      localStorage.setItem(attendanceQueueKey(user.id), JSON.stringify(queue));
      setAttendanceQueue(queue);
    } catch {
      throw new Error('Le navigateur n’a pas pu conserver le pointage. Libérez de l’espace et réessayez.');
    }
  };

  // Load competitions from `competitions` table
  useEffect(() => {
    const loadCompetitions = async () => {
      setCompsLoading(true);
      if (!user?.id) {
        setCompsLoading(false);
        return;
      }
      const applyList = (list: Competition[]) => {
        setCompetitions(list);
        const lastId = getLastCompetitionForUser(user.id);
        const selected = list.find(item => item.id === lastId) ?? list[0];
        if (selected) setSelectedComp(selected);
      };
      try {
        const { data, error } = await supabase
          .from('competitions')
          .select('id, name, status, date_start, comp_type, venue, city')
          .order('date_start', { ascending: false })
          .limit(20);
        if (error) throw error;
        if (data && data.length > 0) {
          const mapped: Competition[] = data.map((c: any) => ({
            id: c.id,
            name: c.name,
            status: c.status || 'à venir',
            date_start: c.date_start || '',
            comp_type: c.comp_type,
            venue: c.venue,
            city: c.city,
          }));
          applyList(mapped);
          try {
            const savedAt = writeCompetitionSnapshot(user.id, 'competition-day-list', 'all', mapped);
            setSnapshotInfo({ savedAt, stale: false });
          } catch (cacheError) {
            setDataWarning(cacheError instanceof Error ? cacheError.message : 'La liste ne sera pas disponible hors ligne.');
          }
        } else {
          applyList([]);
        }
      } catch (err) {
        console.error('Failed to load competitions:', err);
        const cached = readCompetitionSnapshot<Competition[]>(user.id, 'competition-day-list', 'all');
        if (cached?.data?.length) {
          applyList(cached.data);
          setDataWarning(cached.stale
            ? 'La liste des compétitions provient d’une copie âgée de plus de 24 h.'
            : 'Mode hors ligne : liste des compétitions chargée depuis une copie locale.');
        } else {
          setCompetitions([]);
          setDataWarning('Aucune copie locale des compétitions. Connectez-vous avant de continuer.');
        }
      } finally {
        setCompsLoading(false);
      }
    };
    loadCompetitions();
  }, [user?.id]);

  const loadCompetitionData = useCallback(async () => {
    if (!selectedComp) {
      dataRequestId.current += 1;
      setParticipants([]);
      setMatches([]);
      setScheduledSlots([]);
      setDataLoading(false);
      return false;
    }

    const requestId = ++dataRequestId.current;
    setDataLoading(true);
    setDataWarning('');
    try {
      const [
        entriesResult,
        kyorugiRegistrationsResult,
        categoriesResult,
        kyorugiMatchesResult,
        scoringBoutsResult,
        slotsResult,
        attendanceResult,
      ] = await Promise.all([
        supabase
          .from('athlete_competition_entries')
          .select('id, athlete_id, category_id, entry_status, admin_approval_status, competition_type, category, category_name, weight_category, discipline, belt_category, athlete:athletes!athlete_competition_entries_athlete_id_fkey(name, club, belt, gender, age, weight, license_no)')
          .eq('competition_id', selectedComp.id),
        supabase
          .from('kyorugi_registrations')
          .select('id, athlete_id, athlete_name, club_name, belt_grade, athlete_gender, age_category, weight_category, athlete_license, registration_status')
          .eq('competition_id', selectedComp.id),
        supabase
          .from('competition_categories')
          .select('id, name, comp_type, gender, age_group, weight_label, weight_class')
          .eq('competition_id', selectedComp.id),
        supabase
          .from('kyorugi_matches')
          .select('id, category_id, round_name, match_number, tatami, red_name, red_club, red_score, red_penalties, blue_name, blue_club, blue_score, blue_penalties, winner_side, win_method, match_status')
          .eq('competition_id', selectedComp.id)
          .order('match_number', { ascending: true }),
        supabase
          .from('referee_bouts')
          .select('id, bout_type, bout_status, category_name, round_name, tatami_number, red_athlete_name, red_athlete_id, red_club, red_score, red_gam_jeom, blue_athlete_name, blue_athlete_id, blue_club, blue_score, blue_gam_jeom, winner, created_at')
          .eq('competition_id', selectedComp.id)
          .in('bout_type', ['poomsae', 'casse'])
          .order('created_at', { ascending: true }),
        supabase
          .from('tatami_match_slots')
          .select('id, category_name, match_id, red_athlete, blue_athlete, round_name, tatami_number, scheduled_time, duration_minutes, slot_status')
          .eq('competition_id', selectedComp.id)
          .neq('slot_status', 'cancelled')
          .order('scheduled_time', { ascending: true }),
        supabase
          .from('competition_attendance')
          .select('competition_id, entry_id, kyorugi_registration_id, discipline, attendance_status, marked_at')
          .eq('competition_id', selectedComp.id),
      ]);

      if (requestId !== dataRequestId.current) return false;

      const categories = categoriesResult.data ?? [];
      const bouts = scoringBoutsResult.data ?? [];
      const boutIds = bouts.map((bout: any) => bout.id);
      let poomsaeScores: Record<string, any>[] = [];
      let casseScores: Record<string, any>[] = [];
      let scoreLoadErrors: string[] = [];
      if (boutIds.length > 0) {
        const [poomsaeResult, casseResult] = await Promise.all([
          supabase
            .from('referee_poomsae_scores')
            .select('bout_id, athlete_id, athlete_name, final_score')
            .in('bout_id', boutIds),
          supabase
            .from('referee_casse_scores')
            .select('bout_id, athlete_id, athlete_name, final_score')
            .in('bout_id', boutIds),
        ]);
        if (requestId !== dataRequestId.current) return false;
        poomsaeScores = poomsaeResult.data ?? [];
        casseScores = casseResult.data ?? [];
        scoreLoadErrors = [poomsaeResult.error?.message, casseResult.error?.message].filter(Boolean) as string[];
      }

      const participants = mapCompetitionDayParticipants({
        entries: entriesResult.data ?? [],
        kyorugiRegistrations: kyorugiRegistrationsResult.data ?? [],
        categories,
        attendanceRecords: attendanceResult.data ?? [],
        defaultDiscipline: normalizeCompetitionDiscipline(selectedComp.comp_type),
      });
      const kyorugiMatches = mapKyorugiMatches(kyorugiMatchesResult.data ?? [], categories);
      const scoringMatches = mapScoringBouts(bouts, poomsaeScores, casseScores);
      const matches = [...kyorugiMatches, ...scoringMatches];
      const slots = mapCompetitionDaySlots(slotsResult.data ?? [], categories);

      const loadIssues = [
        entriesResult.error && `inscriptions compétition (${entriesResult.error.message})`,
        kyorugiRegistrationsResult.error && `inscriptions Kyorugi (${kyorugiRegistrationsResult.error.message})`,
        categoriesResult.error && `catégories (${categoriesResult.error.message})`,
        kyorugiMatchesResult.error && `combats Kyorugi (${kyorugiMatchesResult.error.message})`,
        scoringBoutsResult.error && `scores Poomsae/Casse (${scoringBoutsResult.error.message})`,
        slotsResult.error && `planification des tatamis (${slotsResult.error.message})`,
        attendanceResult.error && `pointages (${attendanceResult.error.code === 'PGRST205' || attendanceResult.error.code === '42P01' ? 'script Supabase à appliquer' : attendanceResult.error.message})`,
        ...scoreLoadErrors.map((message) => `détails des scores (${message})`),
      ].filter(Boolean);
      if (loadIssues.length > 0) {
        const cached = readCompetitionSnapshot<CompetitionDaySnapshotData>(user?.id ?? '', 'competition-day-data', selectedComp.id);
        if (cached) {
          const data = cached.data;
          setParticipants(data.participants);
          setMatches(data.matches);
          setScheduledSlots(data.scheduledSlots);
          setSnapshotInfo({ savedAt: cached.savedAt, stale: cached.stale });
          setLastRefresh(new Date(cached.savedAt));
          setDataWarning(`Données en cache${cached.stale ? ' âgées de plus de 24 h' : ''}; actualisation serveur incomplète.`);
          return false;
        }
        setParticipants(participants);
        setMatches(matches);
        setScheduledSlots(slots);
        setSnapshotInfo(null);
        setDataWarning(`Chargement incomplet : ${loadIssues.join(' ; ')}. Ces données ne sont pas considérées comme une copie fiable.`);
        toastError(`Chargement partiel : ${loadIssues.join(' ; ')}`);
        return false;
      }
      const pendingByParticipant = new Map<string, LocalAttendanceAction>();
      attendanceQueue
        .filter(action => action.userId === user?.id && action.competitionId === selectedComp.id && action.state !== 'synced')
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .forEach(action => pendingByParticipant.set(`${action.source}:${action.participantId}:${action.discipline}`, action));
      const visibleParticipants = participants.map(participant => {
        const action = pendingByParticipant.get(`${participant.registration_source}:${participant.id}:${participant.discipline}`);
        return action ? {
          ...participant,
          checkin_status: action.status,
          checkin_time: action.status === 'checked_in'
            ? new Date(action.createdAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
            : undefined,
        } : participant;
      });
      const snapshot: CompetitionDaySnapshotData = {
        competition: selectedComp,
        participants: visibleParticipants,
        matches,
        scheduledSlots: slots,
      };
      setParticipants(visibleParticipants);
      setMatches(matches);
      setScheduledSlots(slots);
      try {
        const savedAt = writeCompetitionSnapshot(user?.id ?? '', 'competition-day-data', selectedComp.id, snapshot);
        setSnapshotInfo({ savedAt, stale: false });
        setLastRefresh(new Date(savedAt));
      } catch (cacheError) {
        setSnapshotInfo(null);
        setDataWarning(cacheError instanceof Error ? cacheError.message : 'Les données ne seront pas disponibles hors ligne.');
      }
      return true;
    } catch (err) {
      if (requestId !== dataRequestId.current) return false;
      console.error('Failed to load competition day data:', err);
      const cached = selectedComp && user?.id
        ? readCompetitionSnapshot<CompetitionDaySnapshotData>(user.id, 'competition-day-data', selectedComp.id)
        : null;
      if (cached) {
        setParticipants(cached.data.participants);
        setMatches(cached.data.matches);
        setScheduledSlots(cached.data.scheduledSlots);
        setSnapshotInfo({ savedAt: cached.savedAt, stale: cached.stale });
        setLastRefresh(new Date(cached.savedAt));
        setDataWarning(`Mode hors ligne : copie ${cached.stale ? 'ancienne' : 'locale'} chargée. Vérifiez l’heure de dernière actualisation.`);
      } else {
        setParticipants([]);
        setMatches([]);
        setScheduledSlots([]);
        setSnapshotInfo(null);
        setDataWarning('Impossible de charger les données du jour J; aucune copie locale exploitable n’est disponible.');
        toastError('Impossible de charger les données du jour J.');
      }
      return false;
    } finally {
      if (requestId === dataRequestId.current) setDataLoading(false);
    }
  }, [selectedComp, supabase, toastError, attendanceQueue, user?.id]);

  useEffect(() => {
    void loadCompetitionData();
  }, [loadCompetitionData]);

  const handleRefresh = useCallback(async () => {
    if (await loadCompetitionData()) toastSuccess('Données actualisées');
  }, [loadCompetitionData, toastSuccess]);

  const syncOneAttendanceAction = useCallback(async (action: LocalAttendanceAction) => {
    let lookup = supabase
      .from('competition_attendance')
      .select('id, attendance_status, marked_at')
      .eq('competition_id', action.competitionId)
      .eq('discipline', action.discipline);
    lookup = action.source === 'kyorugi_registrations'
      ? lookup.eq('kyorugi_registration_id', action.participantId).is('entry_id', null)
      : lookup.eq('entry_id', action.participantId).is('kyorugi_registration_id', null);
    const { data: current, error: lookupError } = await lookup.maybeSingle();
    if (lookupError) throw lookupError;
    if (current?.attendance_status === action.status) return;

    const same = (left: unknown, right: unknown) =>
      (left == null && right == null) || String(left) === String(right);
    const baseMatches = current
      ? action.baseExists
        && same(current.attendance_status, action.baseStatus)
        && same(current.marked_at, action.baseMarkedAt)
      : !action.baseExists;
    if (!baseMatches) {
      throw new OfflineAttendanceConflictError('Le pointage du participant a changé sur le serveur. La valeur locale reste conservée.');
    }

    const payload = {
      competition_id: action.competitionId,
      entry_id: action.source === 'kyorugi_registrations' ? null : action.participantId,
      kyorugi_registration_id: action.source === 'kyorugi_registrations' ? action.participantId : null,
      discipline: action.discipline,
      attendance_status: action.status,
      marked_at: action.createdAt,
      marked_by: action.userId,
    };
    if (!current) {
      const { error } = await supabase.from('competition_attendance').insert(payload);
      if (error) {
        let verify = supabase
          .from('competition_attendance')
          .select('attendance_status')
          .eq('competition_id', action.competitionId)
          .eq('discipline', action.discipline);
        verify = action.source === 'kyorugi_registrations'
          ? verify.eq('kyorugi_registration_id', action.participantId).is('entry_id', null)
          : verify.eq('entry_id', action.participantId).is('kyorugi_registration_id', null);
        const { data: afterError, error: verifyError } = await verify.maybeSingle();
        if (verifyError) throw verifyError;
        if (afterError?.attendance_status === action.status) return;
        throw new OfflineAttendanceConflictError(`Le pointage n’a pas été créé : ${error.message}`);
      }
      return;
    }

    let update = supabase.from('competition_attendance').update(payload).eq('id', current.id);
    update = current.attendance_status == null
      ? update.is('attendance_status', null)
      : update.eq('attendance_status', current.attendance_status);
    update = current.marked_at == null
      ? update.is('marked_at', null)
      : update.eq('marked_at', current.marked_at);
    const { data: updated, error } = await update.select('id').maybeSingle();
    if (error) throw error;
    if (!updated) throw new OfflineAttendanceConflictError('Le pointage a changé pendant la synchronisation. La valeur locale reste conservée.');
  }, [supabase]);

  const syncAttendanceQueue = useCallback(async () => {
    if (!isOnline || !user?.id || attendanceSyncing || attendanceQueue.every(action => action.state !== 'pending' && action.state !== 'failed')) return;
    setAttendanceSyncing(true);
    let updated = [...attendanceQueue];
    let successCount = 0;
    let conflicts = 0;
    try {
      for (const action of attendanceQueue) {
        if (action.state !== 'pending' && action.state !== 'failed') continue;
        updated = updated.map(item => item.id === action.id ? { ...item, state: 'syncing', errorMessage: undefined } : item);
        persistAttendanceQueue(updated);
        try {
          await syncOneAttendanceAction(action);
          updated = updated.map(item => item.id === action.id ? { ...item, state: 'synced', errorMessage: undefined } : item);
          successCount += 1;
        } catch (error) {
          const conflict = error instanceof OfflineAttendanceConflictError;
          updated = updated.map(item => item.id === action.id
            ? { ...item, state: conflict ? 'conflict' : 'failed', errorMessage: error instanceof Error ? error.message : 'Échec de synchronisation.' }
            : item);
          if (conflict) conflicts += 1;
          if (!navigator.onLine) break;
        }
        persistAttendanceQueue(updated);
      }
    } catch (error) {
      toastError(error instanceof Error ? error.message : 'La file de pointage ne peut pas être mise à jour.');
    } finally {
      setAttendanceSyncing(false);
    }
    if (successCount > 0) {
      toastSuccess(`${successCount} pointage(s) synchronisé(s)`);
      await loadCompetitionData();
    }
    if (conflicts > 0) toastError(`${conflicts} conflit(s) de pointage conservé(s) pour vérification.`);
  }, [isOnline, user?.id, attendanceSyncing, attendanceQueue, syncOneAttendanceAction, toastError, toastSuccess, loadCompetitionData]);

  useEffect(() => {
    if (isOnline && attendanceQueue.some(action => action.state === 'pending' || action.state === 'failed')) {
      void syncAttendanceQueue();
    }
    // Queue length catches new work but avoids retry loops for an unchanged failed action.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnline, attendanceQueue.length, user?.id]);

  const handleUpdateCheckin = useCallback(async (id: string, status: CheckinStatus) => {
    const p = participants.find(x => x.id === id);
    if (!p) return;

    const now = new Date();
    const timeStr = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    if (!selectedComp || !user) {
      toastError('Connectez-vous pour enregistrer le statut de présence.');
      return;
    }

    const action: LocalAttendanceAction = {
      id: newAttendanceActionId(),
      userId: user.id,
      competitionId: selectedComp.id,
      participantId: p.id,
      source: p.registration_source,
      discipline: p.discipline,
      status,
      baseExists: p.attendance_record_exists ?? false,
      baseStatus: p.server_checkin_status ?? null,
      baseMarkedAt: p.server_marked_at ?? null,
      createdAt: now.toISOString(),
      state: 'pending',
    };
    const applyLocal = (state: LocalAttendanceStatus, errorMessage?: string) => {
      const updatedQueue = [...attendanceQueue, { ...action, state, errorMessage }];
      try {
        persistAttendanceQueue(updatedQueue);
      } catch (error) {
        toastError(error instanceof Error ? error.message : 'Impossible de conserver le pointage hors ligne.');
        return false;
      }
      const updatedParticipants = participants.map(participant => participant.id === id
        ? { ...participant, checkin_status: status, checkin_time: status === 'checked_in' ? timeStr : undefined }
        : participant);
      setParticipants(updatedParticipants);
      try {
        const snapshot: CompetitionDaySnapshotData = {
          competition: selectedComp,
          participants: updatedParticipants,
          matches,
          scheduledSlots,
        };
        const savedAt = writeCompetitionSnapshot(user.id, 'competition-day-data', selectedComp.id, snapshot);
        setSnapshotInfo({ savedAt, stale: false });
        setLastRefresh(new Date(savedAt));
      } catch (error) {
        setDataWarning(error instanceof Error ? error.message : 'Le pointage local ne survivra pas au rechargement.');
      }
      return true;
    };

    if (!isOnline) {
      if (applyLocal('pending')) toastSuccess(`${p.name} — pointage conservé sur cet appareil.`);
      return;
    }
    try {
      await syncOneAttendanceAction(action);
      const updatedParticipants = participants.map(participant => participant.id === id
        ? {
          ...participant,
          checkin_status: status,
          checkin_time: status === 'checked_in' ? timeStr : undefined,
          attendance_record_exists: true,
          server_checkin_status: status,
          server_marked_at: now.toISOString(),
        }
        : participant);
      setParticipants(updatedParticipants);
      try {
        const snapshot: CompetitionDaySnapshotData = { competition: selectedComp, participants: updatedParticipants, matches, scheduledSlots };
        const savedAt = writeCompetitionSnapshot(user.id, 'competition-day-data', selectedComp.id, snapshot);
        setSnapshotInfo({ savedAt, stale: false });
        setLastRefresh(new Date(savedAt));
      } catch (error) {
        setDataWarning(error instanceof Error ? error.message : 'Le pointage ne sera pas disponible hors ligne après rechargement.');
      }
      if (status === 'checked_in') toastSuccess(`${p.name} pointé avec succès`);
      else if (status === 'absent') toastSuccess(`${p.name} marqué absent`);
      else if (status === 'pending') toastSuccess(`Statut de ${p.name} réinitialisé`);
    } catch (error: any) {
      const networkFailure = !navigator.onLine || /failed to fetch|networkerror|network request failed|load failed/i.test(String(error?.message ?? ''));
      if (networkFailure) {
        if (applyLocal('pending')) toastSuccess(`${p.name} — pointage en attente de synchronisation.`);
        return;
      }
      if (error instanceof OfflineAttendanceConflictError) {
        if (applyLocal('conflict', error.message)) toastError(error.message);
        return;
      }
      const schemaMissing = error?.code === 'PGRST205' || error?.code === '42P01';
      toastError(schemaMissing
        ? 'La table de présence n’est pas encore installée dans Supabase.'
        : `Impossible d’enregistrer le statut de présence : ${error?.message || 'erreur inconnue'}`);
    }
  }, [participants, selectedComp, user, isOnline, attendanceQueue, matches, scheduledSlots, syncOneAttendanceAction, toastSuccess, toastError]);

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
            <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-700 ${isOnline ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
              {isOnline ? <Wifi size={13} /> : <WifiOff size={13} />}
              {isOnline ? 'En ligne' : 'Hors ligne'}
            </span>
            <span className="text-xs text-navy-400 font-600">
              {snapshotInfo ? `Copie : ${lastRefresh.toLocaleString('fr-FR')}` : 'Aucune copie locale'}
            </span>
            <button
              onClick={handleRefresh}
              className="flex items-center gap-2 px-4 py-2 bg-white border border-navy-200 rounded-xl text-sm font-700 text-navy-600 hover:bg-navy-50 transition-colors"
            >
              <RefreshCw size={14} /> Actualiser
            </button>
          </div>
        </div>

        {(dataWarning || snapshotInfo?.stale || !isOnline || attendanceQueue.some(action => action.state !== 'synced')) && (
          <div className={`mb-5 rounded-xl border p-4 ${dataWarning || snapshotInfo?.stale || !isOnline || attendanceQueue.some(action => action.state === 'conflict' || action.state === 'failed') ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-blue-200 bg-blue-50 text-blue-900'}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2">
                {!isOnline ? <WifiOff size={16} className="mt-0.5 shrink-0" /> : dataWarning || snapshotInfo?.stale ? <AlertTriangle size={16} className="mt-0.5 shrink-0" /> : <CloudUpload size={16} className="mt-0.5 shrink-0" />}
                <div>
                  <p className="text-sm font-bold">
                    {!isOnline ? 'Mode hors ligne' : snapshotInfo?.stale ? 'Données en cache anciennes' : dataWarning ? 'Données non confirmées' : 'Pointages à synchroniser'}
                  </p>
                  {snapshotInfo && <p className="text-xs mt-0.5">Dernière copie : {new Date(snapshotInfo.savedAt).toLocaleString('fr-FR')}{snapshotInfo.stale ? ' — plus de 24 h' : ''}.</p>}
                  {dataWarning && <p className="text-xs mt-0.5">{dataWarning}</p>}
                  {attendanceQueue.some(action => action.state !== 'synced') && (
                    <p className="text-xs mt-0.5">
                      {attendanceQueue.filter(action => action.state !== 'synced').length} pointage(s) local(aux), dont {attendanceQueue.filter(action => action.state === 'conflict').length} conflit(s).
                      {' '}Les valeurs serveur ne sont jamais remplacées automatiquement en cas de conflit.
                    </p>
                  )}
                </div>
              </div>
              {isOnline && attendanceQueue.some(action => action.state === 'pending' || action.state === 'failed') && (
                <button onClick={() => void syncAttendanceQueue()} disabled={attendanceSyncing}
                  className="inline-flex items-center gap-2 rounded-lg bg-navy-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">
                  <CloudUpload size={14} /> {attendanceSyncing ? 'Synchronisation…' : 'Synchroniser'}
                </button>
              )}
            </div>
            {attendanceQueue.some(action => action.state === 'conflict' || action.state === 'failed') && (
              <div className="mt-3 space-y-1 border-t border-amber-200 pt-2">
                {attendanceQueue.filter(action => action.state === 'conflict' || action.state === 'failed').map(action => (
                  <p key={action.id} className="text-xs">
                    {action.state === 'conflict' ? 'Conflit' : 'Échec'} · {action.discipline.toUpperCase()} · {new Date(action.createdAt).toLocaleString('fr-FR')} — {action.errorMessage}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}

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
                  if (user?.id && comp) {
                    try { setLastCompetitionForUser(user.id, comp.id); }
                    catch (error) { setDataWarning(error instanceof Error ? error.message : 'La sélection ne sera pas conservée hors ligne.'); }
                  }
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
                <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-700 ${snapshotInfo ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${snapshotInfo ? 'bg-green-500' : 'bg-amber-500'}`} />
                  {snapshotInfo ? (snapshotInfo.stale ? 'Copie ancienne' : isOnline ? 'Données en cache' : 'Copie hors ligne') : 'Données non confirmées'}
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
