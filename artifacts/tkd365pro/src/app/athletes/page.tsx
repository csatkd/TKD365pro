'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Users, Plus, Pencil, Archive, Eye, Search, X, Shield, Trophy, Calendar, BookOpen, CheckCircle2, Clock, AlertCircle, MapPin, Phone, Hash, UserCheck, BarChart2, Award, LayoutGrid, List, BadgeCheck, Swords, Trash2, ArrowRightLeft, Star, TrendingUp, ChevronRight, SlidersHorizontal } from 'lucide-react';
import { useAuth, FederationRole } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { issueNextOfficialLicenseNumber } from '@/lib/officialLicense';
import { useRealtimeSync } from '@/hooks/useRealtimeSync';
import { alertAthleteCertified, alertRosterChange } from '@/lib/emailAlerts';
import AdvancedSearchModal, { AdvancedSearchFilters } from '@/components/AdvancedSearchModal';


// ─── Types ────────────────────────────────────────────────────────────────────

type RoleKey = 'Fédération' | 'Ligue' | 'Club' | 'Coach' | 'Arbitre' | 'Maître';
type BeltId = 'blanche' | 'jaune' | 'orange' | 'verte' | 'bleue' | 'rouge' | '1dan' | '2dan' | '3dan' | '4dan' | '5dan' | '6dan';
type AthleteStatus = 'actif' | 'inactif' | 'suspendu';
type CompResult = 'Or' | 'Argent' | 'Bronze' | 'Participé';
type DisciplineFilter = 'all' | 'Kyorugi' | 'Poomsae' | 'Casse';
type ViewMode = 'grid' | 'list';

interface CompHistory {
  id: string;
  name: string;
  type: 'Kyorugi' | 'Poomsae' | 'Casse';
  date: string;
  result: CompResult;
  category: string;
}

interface Formation {
  id: string;
  title: string;
  date: string;
  attended: boolean;
}

interface BeltHistoryEntry {
  id: string;
  belt: BeltId;
  examDate: string | null;
  certifiedBy: string | null;
  notes: string | null;
  createdAt: string;
}

interface ClubTransfer {
  id: string;
  fromClub: string | null;
  toClub: string;
  transferDate: string;
  reason: string | null;
}

interface Milestone {
  id: string;
  title: string;
  description: string | null;
  milestoneDate: string;
  category: string;
}

interface Athlete {
  id: string;
  name: string;
  licenseNo: string;
  club: string;
  ligue: string;
  belt: BeltId;
  status: AthleteStatus;
  age: number;
  gender: 'H' | 'F';
  coach: string;
  phone: string;
  joinDate: string;
  competitions: CompHistory[];
  formations: Formation[];
  weight: string;
  category: string;
}

// ─── Belt Config ──────────────────────────────────────────────────────────────

const beltConfig: Record<BeltId, { label: string; color: string; bg: string; border: string; textColor: string }> = {
  blanche: { label: 'Blanche',  color: 'text-navy-600',   bg: 'bg-white',      border: 'border-navy-300',   textColor: 'text-navy-700' },
  jaune:   { label: 'Jaune',    color: 'text-yellow-700', bg: 'bg-yellow-50',  border: 'border-yellow-300', textColor: 'text-yellow-800' },
  orange:  { label: 'Orange',   color: 'text-orange-700', bg: 'bg-orange-50',  border: 'border-orange-300', textColor: 'text-orange-800' },
  verte:   { label: 'Verte',    color: 'text-green-700',  bg: 'bg-green-50',   border: 'border-green-300',  textColor: 'text-green-800' },
  bleue:   { label: 'Bleue',    color: 'text-blue-700',   bg: 'bg-blue-50',    border: 'border-blue-300',   textColor: 'text-blue-800' },
  rouge:   { label: 'Rouge',    color: 'text-red-700',    bg: 'bg-red-50',     border: 'border-red-300',    textColor: 'text-red-800' },
  '1dan':  { label: '1er Dan',  color: 'text-white',      bg: 'bg-navy-800',   border: 'border-navy-900',   textColor: 'text-white' },
  '2dan':  { label: '2e Dan',   color: 'text-white',      bg: 'bg-navy-800',   border: 'border-navy-900',   textColor: 'text-white' },
  '3dan':  { label: '3e Dan',   color: 'text-white',      bg: 'bg-navy-800',   border: 'border-navy-900',   textColor: 'text-white' },
  '4dan':  { label: '4e Dan',   color: 'text-white',      bg: 'bg-navy-800',   border: 'border-navy-900',   textColor: 'text-white' },
  '5dan':  { label: '5e Dan',   color: 'text-yellow-300', bg: 'bg-navy-900',   border: 'border-yellow-500', textColor: 'text-yellow-300' },
  '6dan':  { label: '6e Dan',   color: 'text-yellow-300', bg: 'bg-navy-900',   border: 'border-yellow-500', textColor: 'text-yellow-300' },
};

const statusConfig: Record<AthleteStatus, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  actif:    { label: 'Actif',    color: 'text-green-700',  bg: 'bg-green-50 border border-green-200',  icon: CheckCircle2 },
  inactif:  { label: 'Inactif',  color: 'text-navy-500',   bg: 'bg-navy-50 border border-navy-200',    icon: Clock },
  suspendu: { label: 'Suspendu', color: 'text-red-700',    bg: 'bg-red-50 border border-red-200',      icon: AlertCircle },
};

const resultConfig: Record<CompResult, { color: string; bg: string; icon: string }> = {
  Or:        { color: 'text-yellow-700', bg: 'bg-yellow-50 border border-yellow-200',  icon: '🥇' },
  Argent:    { color: 'text-slate-600',  bg: 'bg-slate-50 border border-slate-200',    icon: '🥈' },
  Bronze:    { color: 'text-orange-700', bg: 'bg-orange-50 border border-orange-200',  icon: '🥉' },
  Participé: { color: 'text-navy-500',   bg: 'bg-navy-50 border border-navy-200',      icon: '🏅' },
};

const disciplineConfig: Record<'Kyorugi' | 'Poomsae' | 'Casse', { color: string; bg: string; border: string }> = {
  Kyorugi: { color: 'text-primary-700', bg: 'bg-primary-50', border: 'border-primary-200' },
  Poomsae: { color: 'text-purple-700',  bg: 'bg-purple-50',  border: 'border-purple-200' },
  Casse:   { color: 'text-secondary-700', bg: 'bg-secondary-50', border: 'border-secondary-200' },
};

const milestoneCategories: Record<string, { label: string; color: string; bg: string; icon: string }> = {
  competition: { label: 'Compétition', color: 'text-yellow-700', bg: 'bg-yellow-50 border border-yellow-200', icon: '🏆' },
  selection:   { label: 'Sélection',   color: 'text-blue-700',   bg: 'bg-blue-50 border border-blue-200',     icon: '🎯' },
  formation:   { label: 'Formation',   color: 'text-purple-700', bg: 'bg-purple-50 border border-purple-200', icon: '📚' },
  general:     { label: 'Général',     color: 'text-navy-600',   bg: 'bg-navy-50 border border-navy-200',     icon: '⭐' },
};

// ─── Role Permissions ─────────────────────────────────────────────────────────

const rolePermissions: Record<RoleKey, { canCreate: boolean; canEdit: boolean; canArchive: boolean; canDelete: boolean; canCertify: boolean; canView: boolean; scope: string }> = {
  Fédération: { canCreate: true,  canEdit: true,  canArchive: true,  canDelete: true,  canCertify: true,  canView: true, scope: 'Tous les athlètes' },
  Ligue:      { canCreate: false, canEdit: true,  canArchive: true,  canDelete: true,  canCertify: true,  canView: true, scope: 'Athlètes de la ligue' },
  Club:       { canCreate: false, canEdit: true,  canArchive: false, canDelete: false, canCertify: false, canView: true, scope: 'Athlètes du club' },
  Coach:      { canCreate: false, canEdit: true,  canArchive: false, canDelete: false, canCertify: false, canView: true, scope: 'Athlètes encadrés' },
  Arbitre:    { canCreate: false, canEdit: false, canArchive: false, canDelete: false, canCertify: false, canView: true, scope: 'Lecture seule' },
  Maître:     { canCreate: false, canEdit: true,  canArchive: false, canDelete: false, canCertify: true,  canView: true, scope: 'Athlètes du dojo' },
};

// ─── Auth Role Mapping ────────────────────────────────────────────────────────

function mapAuthRole(authRole: FederationRole | null): RoleKey {
  const map: Record<FederationRole, RoleKey> = {
    federation: 'Fédération',
    ligue:      'Ligue',
    club:       'Club',
    coach:      'Coach',
    arbitre:    'Arbitre',
    maitre:     'Maître',
    athlete:    'Arbitre',
    organisateur: 'Arbitre',
  };
  return authRole ? map[authRole] : 'Arbitre';
}

const BELT_IDS: BeltId[] = ['blanche', 'jaune', 'orange', 'verte', 'bleue', 'rouge', '1dan', '2dan', '3dan', '4dan', '5dan', '6dan'];
const STATUSES: AthleteStatus[] = ['actif', 'inactif', 'suspendu'];
const DISCIPLINES: Array<{ value: DisciplineFilter; label: string }> = [
  { value: 'all', label: 'Toutes disciplines' },
  { value: 'Kyorugi', label: 'Kyorugi' },
  { value: 'Poomsae', label: 'Poomsae' },
  { value: 'Casse', label: 'Casse' },
];

// ─── Belt Badge ───────────────────────────────────────────────────────────────

function BeltBadge({ belt }: { belt: BeltId }) {
  const cfg = beltConfig[belt];
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-600 border ${cfg.bg} ${cfg.border} ${cfg.textColor}`}>
      <span className={`w-2 h-2 rounded-full ${belt.includes('dan') ? 'bg-current' : ''}`}
        style={!belt.includes('dan') ? { backgroundColor: belt === 'blanche' ? '#94a3b8' : belt === 'jaune' ? '#ca8a04' : belt === 'orange' ? '#ea580c' : belt === 'verte' ? '#16a34a' : belt === 'bleue' ? '#2563eb' : '#dc2626' } : {}}
      />
      {cfg.label}
    </span>
  );
}

// ─── Certify Modal ────────────────────────────────────────────────────────────

function CertifyModal({ athlete, onClose, onSaved }: { athlete: Athlete; onClose: () => void; onSaved: () => void }) {
  const [selectedBelt, setSelectedBelt] = useState<BeltId>(athlete.belt);
  const [note, setNote] = useState('');
  const [examDate, setExamDate] = useState('');
  const [certifiedBy, setCertifiedBy] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCertify() {
    setSaving(true);
    setError(null);
    const supabase = createClient();
    const { error: err } = await supabase
      .from('athletes')
      .update({ belt: selectedBelt })
      .eq('id', athlete.id);

    if (!err) {
      // Record in belt history
      await supabase.from('athlete_belt_history').insert({
        athlete_id: athlete.id,
        belt: selectedBelt,
        exam_date: examDate || null,
        certified_by: certifiedBy || null,
        notes: note || null,
      });
      // Send email alert to federation coordinators
      alertAthleteCertified({
        athleteName:   athlete.name,
        licenseNo:     athlete.licenseNo,
        club:          athlete.club,
        previousBelt:  beltConfig[athlete.belt].label,
        newBelt:       beltConfig[selectedBelt].label,
        examDate:      examDate,
        certifiedBy:   certifiedBy,
      });
    }

    setSaving(false);
    if (err) {
      setError(err.message);
    } else {
      onSaved();
      onClose();
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-900/60 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-2xl card-shadow-lg w-full max-w-md overflow-hidden">
        <div className="px-6 py-4 border-b border-navy-100 bg-gradient-to-r from-green-50 to-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-green-100">
              <BadgeCheck size={18} className="text-green-600" />
            </div>
            <h2 className="text-base font-700 text-navy-800">Certifier l'athlète</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors">
            <X size={18} />
          </button>
        </div>
        <div className="px-6 py-5 space-y-4">
          <div className="flex items-center gap-3 p-3 rounded-xl bg-navy-50">
            <div className="w-10 h-10 rounded-xl gradient-orange flex items-center justify-center text-white font-700 text-sm shrink-0">
              {athlete.name.split(' ').map(n => n[0]).join('').slice(0, 2)}
            </div>
            <div>
              <p className="text-sm font-700 text-navy-800">{athlete.name}</p>
              <p className="text-xs text-navy-400 mt-0.5">{athlete.licenseNo} · {athlete.club}</p>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2">
              <AlertCircle size={14} className="text-red-500 mt-0.5 shrink-0" />
              <p className="text-xs text-red-700">{error}</p>
            </div>
          )}

          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Ceinture actuelle</label>
            <div className="px-3 py-2.5 rounded-xl border border-navy-100 text-sm text-navy-800 flex items-center gap-2">
              <BeltBadge belt={athlete.belt} />
            </div>
          </div>

          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Certifier pour la ceinture</label>
            <select
              value={selectedBelt}
              onChange={e => setSelectedBelt(e.target.value as BeltId)}
              className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:border-green-400 focus:ring-2 focus:ring-green-100 transition-all bg-white"
            >
              {BELT_IDS.map(b => (
                <option key={b} value={b}>{beltConfig[b].label}</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Date d'examen</label>
              <input
                type="date"
                value={examDate}
                onChange={e => setExamDate(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:border-green-400 focus:ring-2 focus:ring-green-100 transition-all"
              />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Certifié par</label>
              <input
                type="text"
                value={certifiedBy}
                onChange={e => setCertifiedBy(e.target.value)}
                placeholder="Nom du maître"
                className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-400 focus:outline-none focus:border-green-400 focus:ring-2 focus:ring-green-100 transition-all"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-600 text-navy-600 mb-1.5">Note de certification (optionnel)</label>
            <textarea
              value={note}
              onChange={e => setNote(e.target.value)}
              rows={3}
              placeholder="Observations, conditions de passage..."
              className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-400 focus:outline-none focus:border-green-400 focus:ring-2 focus:ring-green-100 transition-all resize-none"
            />
          </div>

          <div className="p-3 rounded-xl bg-green-50 border border-green-200 flex items-start gap-3">
            <CheckCircle2 size={16} className="text-green-600 mt-0.5 shrink-0" />
            <p className="text-xs text-green-700">La certification sera enregistrée dans l'historique des ceintures de l'athlète.</p>
          </div>
        </div>
        <div className="px-6 py-4 border-t border-navy-100 flex items-center justify-end gap-3">
          <button onClick={onClose} disabled={saving} className="px-4 py-2 rounded-lg border border-navy-200 text-navy-600 text-sm font-500 hover:bg-navy-50 transition-all disabled:opacity-50">
            Annuler
          </button>
          <button onClick={handleCertify} disabled={saving} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-green-600 text-white text-sm font-600 hover:bg-green-700 transition-all active:scale-95 disabled:opacity-60">
            {saving && <Clock size={13} className="animate-spin" />}
            <BadgeCheck size={14} />
            Certifier
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Athlete Detail Modal ─────────────────────────────────────────────────────

interface DetailModalProps {
  athlete: Athlete;
  role: RoleKey;
  onClose: () => void;
  onEdit: () => void;
  onArchive: () => void;
  onDelete: () => void;
  onCertify: () => void;
}

type DetailTab = 'info' | 'competitions' | 'formations' | 'belts' | 'transfers' | 'milestones';

function AthleteDetailModal({ athlete, role, onClose, onEdit, onArchive, onDelete, onCertify }: DetailModalProps) {
  const [tab, setTab] = useState<DetailTab>('info');
  const [beltHistory, setBeltHistory] = useState<BeltHistoryEntry[]>([]);
  const [transfers, setTransfers] = useState<ClubTransfer[]>([]);
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const { isSuperAdmin } = useAuth();
  const perms = isSuperAdmin
    ? { canCreate: true, canEdit: true, canArchive: true, canDelete: true, canCertify: true, canView: true, scope: 'Tous les athlètes' }
    : rolePermissions[role];

  const statusCfg = statusConfig[athlete.status];
  const StatusIcon = statusCfg.icon;

  const attendedCount = athlete.formations.filter(f => f.attended).length;
  const medalCount = athlete.competitions.filter(c => c.result === 'Or' || c.result === 'Argent' || c.result === 'Bronze').length;

  useEffect(() => {
    async function loadHistory() {
      setHistoryLoading(true);
      const supabase = createClient();
      const [beltsRes, transfersRes, milestonesRes] = await Promise.all([
        supabase.from('athlete_belt_history').select('*').eq('athlete_id', athlete.id).order('exam_date', { ascending: true }),
        supabase.from('athlete_club_transfers').select('*').eq('athlete_id', athlete.id).order('transfer_date', { ascending: true }),
        supabase.from('athlete_milestones').select('*').eq('athlete_id', athlete.id).order('milestone_date', { ascending: false }),
      ]);

      if (beltsRes.data) {
        setBeltHistory(beltsRes.data.map((r: any) => ({
          id: r.id,
          belt: r.belt as BeltId,
          examDate: r.exam_date,
          certifiedBy: r.certified_by,
          notes: r.notes,
          createdAt: r.created_at,
        })));
      }
      if (transfersRes.data) {
        setTransfers(transfersRes.data.map((r: any) => ({
          id: r.id,
          fromClub: r.from_club,
          toClub: r.to_club,
          transferDate: r.transfer_date,
          reason: r.reason,
        })));
      }
      if (milestonesRes.data) {
        setMilestones(milestonesRes.data.map((r: any) => ({
          id: r.id,
          title: r.title,
          description: r.description,
          milestoneDate: r.milestone_date,
          category: r.category,
        })));
      }
      setHistoryLoading(false);
    }
    loadHistory();
  }, [athlete.id]);

  const tabs: Array<{ key: DetailTab; label: string; icon: React.ElementType }> = [
    { key: 'info',        label: 'Infos',        icon: Users },
    { key: 'belts',       label: 'Ceintures',    icon: BadgeCheck },
    { key: 'transfers',   label: 'Transferts',   icon: ArrowRightLeft },
    { key: 'milestones',  label: 'Palmarès',     icon: Star },
    { key: 'competitions',label: 'Compétitions', icon: Trophy },
    { key: 'formations',  label: 'Formations',   icon: BookOpen },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-navy-900/60 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl card-shadow-lg w-full sm:max-w-2xl overflow-hidden max-h-[95vh] sm:max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-navy-100 bg-gradient-to-r from-navy-50 to-white flex items-start justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl gradient-orange flex items-center justify-center text-white font-700 text-base sm:text-lg shrink-0">
              {athlete.name.split(' ').map(n => n[0]).join('').slice(0, 2)}
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-700 text-navy-800 truncate">{athlete.name}</h2>
              <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                <span className="text-xs text-navy-500 font-500">{athlete.licenseNo}</span>
                <span className="text-navy-300 hidden sm:inline">·</span>
                <BeltBadge belt={athlete.belt} />
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 ${statusCfg.bg} ${statusCfg.color}`}>
                  <StatusIcon size={10} />
                  {statusCfg.label}
                </span>
              </div>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors shrink-0 ml-2">
            <X size={18} />
          </button>
        </div>

        {/* Quick stats */}
        <div className="grid grid-cols-4 divide-x divide-navy-100 border-t border-navy-100 shrink-0">
          {[
            { label: 'Compétitions', value: athlete.competitions.length, icon: Trophy },
            { label: 'Médailles',    value: medalCount,                  icon: Award },
            { label: 'Formations',   value: `${attendedCount}/${athlete.formations.length}`, icon: BookOpen },
            { label: 'Palmarès',     value: milestones.length,           icon: Star },
          ].map((stat) => (
            <div key={stat.label} className="px-2 sm:px-3 py-3 text-center">
              <stat.icon size={13} className="text-primary-500 mx-auto mb-1" />
              <p className="text-base sm:text-lg font-700 text-navy-800 tabular-nums">{stat.value}</p>
              <p className="text-[10px] sm:text-xs text-navy-400 leading-tight">{stat.label}</p>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex border-b border-navy-100 shrink-0 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`px-3 sm:px-4 py-3 text-xs font-500 transition-all border-b-2 -mb-px whitespace-nowrap flex items-center gap-1.5 ${tab === t.key ? 'border-primary-500 text-primary-600 font-600' : 'border-transparent text-navy-500 hover:text-navy-700'}`}
            >
              <t.icon size={12} />
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab content */}
        <div className="overflow-y-auto flex-1 px-4 sm:px-6 py-4 sm:py-5">

          {/* ── Info Tab ── */}
          {tab === 'info' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { label: 'Club', value: athlete.club, icon: Shield },
                { label: 'Ligue', value: athlete.ligue, icon: MapPin },
                { label: 'Coach', value: athlete.coach, icon: UserCheck },
                { label: 'Catégorie', value: athlete.category, icon: BarChart2 },
                { label: 'Âge', value: `${athlete.age} ans`, icon: Calendar },
                { label: 'Poids', value: athlete.weight, icon: Hash },
                { label: 'Téléphone', value: athlete.phone, icon: Phone },
                { label: 'Membre depuis', value: athlete.joinDate, icon: Clock },
              ].map((item) => (
                <div key={item.label} className="flex items-start gap-3 p-3 rounded-xl bg-navy-50">
                  <item.icon size={14} className="text-primary-500 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs text-navy-400 font-500">{item.label}</p>
                    <p className="text-sm font-600 text-navy-800 mt-0.5 break-words">{item.value || '—'}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* ── Belt History Tab ── */}
          {tab === 'belts' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between mb-1">
                <p className="text-xs text-navy-500 font-500">Historique des passages de grade</p>
                <span className="text-xs font-600 text-primary-600 bg-primary-50 px-2 py-0.5 rounded-full">{beltHistory.length} passage{beltHistory.length !== 1 ? 's' : ''}</span>
              </div>

              {historyLoading ? (
                <div className="text-center py-8">
                  <Clock size={24} className="text-navy-200 mx-auto mb-2 animate-spin" />
                  <p className="text-xs text-navy-400">Chargement...</p>
                </div>
              ) : beltHistory.length === 0 ? (
                <div className="text-center py-10">
                  <BadgeCheck size={32} className="text-navy-200 mx-auto mb-2" />
                  <p className="text-sm text-navy-400">Aucun historique de ceinture</p>
                </div>
              ) : (
                <div className="relative">
                  {/* Timeline line */}
                  <div className="absolute left-5 top-0 bottom-0 w-0.5 bg-navy-100" />
                  <div className="space-y-3">
                    {beltHistory.map((entry, idx) => {
                      const cfg = beltConfig[entry.belt] ?? beltConfig['blanche'];
                      const isLast = idx === beltHistory.length - 1;
                      return (
                        <div key={entry.id} className="relative flex items-start gap-3 pl-10">
                          {/* Timeline dot */}
                          <div className={`absolute left-3.5 top-3 w-3 h-3 rounded-full border-2 border-white shadow-sm ${isLast ? 'bg-green-500' : 'bg-navy-300'}`} />
                          <div className={`flex-1 p-3 rounded-xl border ${isLast ? 'border-green-200 bg-green-50/50' : 'border-navy-100 bg-white'}`}>
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <BeltBadge belt={entry.belt} />
                              {entry.examDate && (
                                <span className="flex items-center gap-1 text-xs text-navy-500">
                                  <Calendar size={11} />
                                  {new Date(entry.examDate).toLocaleDateString('fr-FR')}
                                </span>
                              )}
                            </div>
                            {entry.certifiedBy && (
                              <p className="text-xs text-navy-500 mt-1.5 flex items-center gap-1">
                                <UserCheck size={11} className="text-navy-400" />
                                Certifié par <span className="font-600 text-navy-700 ml-0.5">{entry.certifiedBy}</span>
                              </p>
                            )}
                            {entry.notes && (
                              <p className="text-xs text-navy-500 mt-1 italic">"{entry.notes}"</p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ── Club Transfers Tab ── */}
          {tab === 'transfers' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between mb-1">
                <p className="text-xs text-navy-500 font-500">Historique des transferts de club</p>
                <span className="text-xs font-600 text-primary-600 bg-primary-50 px-2 py-0.5 rounded-full">{transfers.length} transfert{transfers.length !== 1 ? 's' : ''}</span>
              </div>

              {historyLoading ? (
                <div className="text-center py-8">
                  <Clock size={24} className="text-navy-200 mx-auto mb-2 animate-spin" />
                  <p className="text-xs text-navy-400">Chargement...</p>
                </div>
              ) : transfers.length === 0 ? (
                <div className="text-center py-10">
                  <ArrowRightLeft size={32} className="text-navy-200 mx-auto mb-2" />
                  <p className="text-sm text-navy-400">Aucun transfert enregistré</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {transfers.map((t) => (
                    <div key={t.id} className="p-3 rounded-xl border border-navy-100 bg-white hover:border-navy-200 transition-colors">
                      <div className="flex items-center gap-2 flex-wrap">
                        <div className="flex items-center gap-2 flex-1 min-w-0">
                          {t.fromClub ? (
                            <>
                              <span className="flex items-center gap-1.5 text-xs font-500 text-navy-600 bg-navy-50 px-2 py-1 rounded-lg truncate">
                                <Shield size={11} className="text-navy-400 shrink-0" />
                                {t.fromClub}
                              </span>
                              <ChevronRight size={14} className="text-navy-300 shrink-0" />
                            </>
                          ) : (
                            <span className="text-xs text-navy-400 italic">Inscription initiale</span>
                          )}
                          <span className="flex items-center gap-1.5 text-xs font-600 text-primary-700 bg-primary-50 px-2 py-1 rounded-lg truncate">
                            <Shield size={11} className="text-primary-500 shrink-0" />
                            {t.toClub}
                          </span>
                        </div>
                        <span className="flex items-center gap-1 text-xs text-navy-500 shrink-0">
                          <Calendar size={11} />
                          {new Date(t.transferDate).toLocaleDateString('fr-FR')}
                        </span>
                      </div>
                      {t.reason && (
                        <p className="text-xs text-navy-500 mt-2 flex items-start gap-1.5">
                          <AlertCircle size={11} className="text-navy-400 mt-0.5 shrink-0" />
                          {t.reason}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ── Milestones Tab ── */}
          {tab === 'milestones' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between mb-1">
                <p className="text-xs text-navy-500 font-500">Palmarès et jalons de performance</p>
                <span className="text-xs font-600 text-primary-600 bg-primary-50 px-2 py-0.5 rounded-full">{milestones.length} jalon{milestones.length !== 1 ? 's' : ''}</span>
              </div>

              {historyLoading ? (
                <div className="text-center py-8">
                  <Clock size={24} className="text-navy-200 mx-auto mb-2 animate-spin" />
                  <p className="text-xs text-navy-400">Chargement...</p>
                </div>
              ) : milestones.length === 0 ? (
                <div className="text-center py-10">
                  <TrendingUp size={32} className="text-navy-200 mx-auto mb-2" />
                  <p className="text-sm text-navy-400">Aucun jalon enregistré</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {milestones.map((m) => {
                    const catCfg = milestoneCategories[m.category] ?? milestoneCategories['general'];
                    return (
                      <div key={m.id} className="p-3 rounded-xl border border-navy-100 bg-white hover:border-navy-200 transition-colors">
                        <div className="flex items-start gap-3">
                          <span className="text-xl shrink-0 mt-0.5">{catCfg.icon}</span>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-2 flex-wrap">
                              <p className="text-sm font-700 text-navy-800 leading-snug">{m.title}</p>
                              <span className="flex items-center gap-1 text-xs text-navy-500 shrink-0">
                                <Calendar size={11} />
                                {new Date(m.milestoneDate).toLocaleDateString('fr-FR')}
                              </span>
                            </div>
                            {m.description && (
                              <p className="text-xs text-navy-500 mt-1 leading-relaxed">{m.description}</p>
                            )}
                            <span className={`inline-flex items-center mt-2 text-xs font-600 px-2 py-0.5 rounded-full ${catCfg.bg} ${catCfg.color}`}>
                              {catCfg.label}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ── Competitions Tab ── */}
          {tab === 'competitions' && (
            <div className="space-y-3">
              {athlete.competitions.length === 0 ? (
                <div className="text-center py-10">
                  <Trophy size={32} className="text-navy-200 mx-auto mb-2" />
                  <p className="text-sm text-navy-400">Aucune compétition enregistrée</p>
                </div>
              ) : athlete.competitions.map((comp) => {
                const resCfg = resultConfig[comp.result];
                const discCfg = disciplineConfig[comp.type];
                return (
                  <div key={comp.id} className="flex items-start gap-3 p-3 rounded-xl border border-navy-100 hover:border-navy-200 transition-colors">
                    <span className="text-xl shrink-0">{resCfg.icon}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-600 text-navy-800 leading-snug">{comp.name}</p>
                      <p className="text-xs text-navy-400 mt-0.5">{comp.category} · {comp.date}</p>
                      <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                        <span className={`text-xs font-600 px-2 py-0.5 rounded-full ${resCfg.bg} ${resCfg.color}`}>{comp.result}</span>
                        <span className={`text-xs px-2 py-0.5 rounded-full font-500 border ${discCfg.bg} ${discCfg.color} ${discCfg.border}`}>{comp.type}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* ── Formations Tab ── */}
          {tab === 'formations' && (
            <div className="space-y-3">
              {athlete.formations.length === 0 ? (
                <div className="text-center py-10">
                  <BookOpen size={32} className="text-navy-200 mx-auto mb-2" />
                  <p className="text-sm text-navy-400">Aucune formation enregistrée</p>
                </div>
              ) : athlete.formations.map((form) => (
                <div key={form.id} className="flex items-center gap-3 p-3 rounded-xl border border-navy-100 hover:border-navy-200 transition-colors">
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${form.attended ? 'bg-green-100' : 'bg-navy-100'}`}>
                    {form.attended
                      ? <CheckCircle2 size={16} className="text-green-600" />
                      : <X size={16} className="text-navy-400" />
                    }
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-600 text-navy-800 leading-snug">{form.title}</p>
                    <p className="text-xs text-navy-400 mt-0.5">{form.date}</p>
                  </div>
                  <span className={`text-xs font-600 px-2 py-0.5 rounded-full shrink-0 ${form.attended ? 'bg-green-50 border border-green-200 text-green-700' : 'bg-navy-50 border border-navy-200 text-navy-500'}`}>
                    {form.attended ? 'Présent' : 'Absent'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer actions */}
        {(perms.canEdit || perms.canArchive || perms.canDelete || perms.canCertify) && (
          <div className="px-4 sm:px-6 py-4 border-t border-navy-100 flex items-center justify-end gap-2 sm:gap-3 shrink-0 flex-wrap">
            {perms.canDelete && (
              <button
                onClick={onDelete}
                className="flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg border border-red-200 text-red-600 text-xs sm:text-sm font-500 hover:bg-red-50 transition-all"
              >
                <Trash2 size={13} />
                Supprimer
              </button>
            )}
            {perms.canArchive && (
              <button
                onClick={onArchive}
                className="flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg border border-navy-200 text-navy-600 text-xs sm:text-sm font-500 hover:bg-navy-50 transition-all"
              >
                <Archive size={13} />
                Archiver
              </button>
            )}
            {perms.canCertify && (
              <button
                onClick={onCertify}
                className="flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg bg-green-600 text-white text-xs sm:text-sm font-600 hover:bg-green-700 transition-all active:scale-95"
              >
                <BadgeCheck size={13} />
                Certifier
              </button>
            )}
            {perms.canEdit && (
              <button
                onClick={onEdit}
                className="flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg gradient-orange text-white text-xs sm:text-sm font-600 hover:opacity-90 transition-all active:scale-95"
              >
                <Pencil size={13} />
                Modifier
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Edit Modal ───────────────────────────────────────────────────────────────

interface EditModalProps {
  athlete?: Athlete;
  mode: 'create' | 'edit';
  onClose: () => void;
  onSaved: () => void;
}

function AthleteEditModal({ athlete, mode, onClose, onSaved }: EditModalProps) {
  const { role: authRole, isSuperAdmin } = useAuth();
  const { success: toastSuccess } = useToast();
  const canIssueOfficialLicense = isSuperAdmin || authRole === 'federation';
  const [form, setForm] = useState({
    name: athlete?.name ?? '',
    club: athlete?.club ?? '',
    ligue: athlete?.ligue ?? '',
    belt: (athlete?.belt ?? 'blanche') as BeltId,
    status: (athlete?.status ?? 'actif') as AthleteStatus,
    age: athlete?.age?.toString() ?? '',
    gender: athlete?.gender ?? 'H',
    coach: athlete?.coach ?? '',
    phone: athlete?.phone ?? '',
    weight: athlete?.weight ?? '',
    category: athlete?.category ?? '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  function validate(): boolean {
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = 'Le nom complet est requis.';
    if (!form.club.trim()) errs.club = 'Le club est requis.';
    if (form.age && (isNaN(Number(form.age)) || Number(form.age) < 5 || Number(form.age) > 100)) {
      errs.age = 'Âge invalide (5–100).';
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function handleSave() {
    if (!validate()) return;
    setSaving(true);
    setError(null);
    const supabase = createClient();
    const payload = {
      name: form.name.trim(),
      club: form.club.trim(),
      ligue: form.ligue.trim(),
      belt: form.belt,
      status: form.status,
      age: parseInt(form.age) || 0,
      gender: form.gender,
      coach: form.coach.trim(),
      phone: form.phone.trim(),
      weight: form.weight.trim(),
      category: form.category.trim(),
    };

    let err;
    let issuedLicenseNumber: string | null = null;
    if (mode === 'create') {
      if (canIssueOfficialLicense) {
        try {
          issuedLicenseNumber = await issueNextOfficialLicenseNumber();
        } catch (issueError) {
          setSaving(false);
          setError(issueError instanceof Error ? issueError.message : 'Attribution automatique de la licence impossible.');
          return;
        }
      }
      const { error: insertErr } = await supabase
        .from('athletes')
        .insert({
          ...payload,
          license_no: issuedLicenseNumber,
          license_status: issuedLicenseNumber ? 'active' : 'pending',
        });
      err = insertErr;
    } else if (athlete) {
      // If belt changed, record in history
      if (form.belt !== athlete.belt) {
        await supabase.from('athlete_belt_history').insert({
          athlete_id: athlete.id,
          belt: form.belt,
          notes: 'Mise à jour via modification du profil',
        });
        // Notify federation of belt update
        alertRosterChange({
          athleteName:   form.name.trim(),
          licenseNo:     athlete.licenseNo,
          changeType:    'belt_update',
          previousValue: athlete.belt,
          newValue:      form.belt,
          effectiveDate: new Date().toLocaleDateString('fr-FR'),
          updatedBy:     'Gestionnaire',
        });
      }
      // If club changed, record transfer
      if (form.club.trim() !== athlete.club) {
        await supabase.from('athlete_club_transfers').insert({
          athlete_id: athlete.id,
          from_club: athlete.club,
          to_club: form.club.trim(),
          transfer_date: new Date().toISOString().split('T')[0],
          reason: 'Mise à jour via modification du profil',
        });
        // Notify federation of club transfer
        alertRosterChange({
          athleteName:   form.name.trim(),
          licenseNo:     athlete.licenseNo,
          changeType:    'transfer',
          previousValue: athlete.club,
          newValue:      form.club.trim(),
          effectiveDate: new Date().toLocaleDateString('fr-FR'),
          updatedBy:     'Gestionnaire',
        });
      }
      // If status changed, notify federation
      if (form.status !== athlete.status) {
        alertRosterChange({
          athleteName:   form.name.trim(),
          licenseNo:     athlete.licenseNo,
          changeType:    'status_change',
          previousValue: athlete.status,
          newValue:      form.status,
          effectiveDate: new Date().toLocaleDateString('fr-FR'),
          updatedBy:     'Gestionnaire',
        });
      }
      const { error: updateErr } = await supabase
        .from('athletes')
        .update(payload)
        .eq('id', athlete.id);
      err = updateErr;
    }

    setSaving(false);
    if (err) {
      setError(err.message);
    } else {
      toastSuccess(
        mode === 'create'
          ? issuedLicenseNumber
            ? `Licence ${issuedLicenseNumber} attribuée automatiquement.`
            : 'Athlète enregistré sans numéro officiel, en attente de validation fédérale.'
          : 'Profil athlète mis à jour.'
      );
      onSaved();
      onClose();
    }
  }

  const inputClass = (field: string) =>
    `w-full px-3 py-2.5 rounded-xl border text-sm text-navy-800 focus:outline-none focus:ring-2 transition-all ${
      fieldErrors[field]
        ? 'border-red-400 focus:border-red-400 focus:ring-red-100' :'border-navy-200 focus:border-primary-400 focus:ring-primary-100'
    }`;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-navy-900/60 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl card-shadow-lg w-full sm:max-w-lg overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-navy-100 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-primary-100">
              <Users size={18} className="text-primary-600" />
            </div>
            <h2 className="text-sm sm:text-base font-700 text-navy-800">
              {mode === 'create' ? 'Nouvel athlète' : 'Modifier l\'athlète'}
            </h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 transition-colors">
            <X size={18} />
          </button>
        </div>

        <div className="px-4 sm:px-6 py-5 space-y-4 max-h-[70vh] overflow-y-auto">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2">
              <AlertCircle size={14} className="text-red-500 mt-0.5 shrink-0" />
              <p className="text-xs text-red-700">{error}</p>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="col-span-1 sm:col-span-2">
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Nom complet *</label>
              <input
                value={form.name}
                onChange={e => { setForm(f => ({ ...f, name: e.target.value })); setFieldErrors(fe => ({ ...fe, name: '' })); }}
                className={inputClass('name')}
                placeholder="Prénom Nom"
              />
              {fieldErrors.name && <p className="text-xs text-red-600 mt-1">{fieldErrors.name}</p>}
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Club *</label>
              <input
                value={form.club}
                onChange={e => { setForm(f => ({ ...f, club: e.target.value })); setFieldErrors(fe => ({ ...fe, club: '' })); }}
                className={inputClass('club')}
                placeholder="Nom du club"
              />
              {fieldErrors.club && <p className="text-xs text-red-600 mt-1">{fieldErrors.club}</p>}
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Ligue</label>
              <input
                value={form.ligue}
                onChange={e => setForm(f => ({ ...f, ligue: e.target.value }))}
                className={inputClass('ligue')}
                placeholder="Ligue régionale"
              />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Ceinture</label>
              <select
                value={form.belt}
                onChange={e => setForm(f => ({ ...f, belt: e.target.value as BeltId }))}
                className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-100 transition-all bg-white"
              >
                {BELT_IDS.map(b => (
                  <option key={b} value={b}>{beltConfig[b].label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Statut</label>
              <select
                value={form.status}
                onChange={e => setForm(f => ({ ...f, status: e.target.value as AthleteStatus }))}
                className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-100 transition-all bg-white"
              >
                {STATUSES.map(s => (
                  <option key={s} value={s}>{statusConfig[s].label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Âge</label>
              <input
                type="number"
                value={form.age}
                onChange={e => { setForm(f => ({ ...f, age: e.target.value })); setFieldErrors(fe => ({ ...fe, age: '' })); }}
                className={inputClass('age')}
                placeholder="Âge"
              />
              {fieldErrors.age && <p className="text-xs text-red-600 mt-1">{fieldErrors.age}</p>}
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Genre</label>
              <select
                value={form.gender}
                onChange={e => setForm(f => ({ ...f, gender: e.target.value as 'H' | 'F' }))}
                className="w-full px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-100 transition-all bg-white"
              >
                <option value="H">Homme</option>
                <option value="F">Femme</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Coach</label>
              <input
                value={form.coach}
                onChange={e => setForm(f => ({ ...f, coach: e.target.value }))}
                className={inputClass('coach')}
                placeholder="Nom du coach"
              />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Catégorie</label>
              <input
                value={form.category}
                onChange={e => setForm(f => ({ ...f, category: e.target.value }))}
                className={inputClass('category')}
                placeholder="ex: Senior -68kg"
              />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Poids</label>
              <input
                value={form.weight}
                onChange={e => setForm(f => ({ ...f, weight: e.target.value }))}
                className={inputClass('weight')}
                placeholder="ex: 68 kg"
              />
            </div>
            <div>
              <label className="block text-xs font-600 text-navy-600 mb-1.5">Téléphone</label>
              <input
                value={form.phone}
                onChange={e => setForm(f => ({ ...f, phone: e.target.value }))}
                className={inputClass('phone')}
                placeholder="+225 XX XX XX XX XX"
              />
            </div>
          </div>
        </div>

        <div className="px-4 sm:px-6 py-4 border-t border-navy-100 flex items-center justify-end gap-2">
          <button onClick={onClose} disabled={saving} className="px-4 py-2 rounded-lg border border-navy-200 text-navy-600 text-sm font-500 hover:bg-navy-50 transition-all disabled:opacity-50">
            Annuler
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-2 px-4 py-2 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all active:scale-95 disabled:opacity-60"
          >
            {saving && <Clock size={13} className="animate-spin" />}
            {mode === 'create' ? 'Créer l\'athlète' : 'Enregistrer'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Archive Confirm Modal ────────────────────────────────────────────────────

function ArchiveModal({ athlete, onClose, onConfirm }: { athlete: Athlete; onClose: () => void; onConfirm: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-900/60 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-2xl card-shadow-lg w-full max-w-md overflow-hidden">
        <div className="px-6 py-4 border-b border-navy-100 bg-amber-50 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-amber-100">
              <Archive size={18} className="text-amber-600" />
            </div>
            <h2 className="text-base font-700 text-navy-800">Archiver l'athlète</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-amber-100 text-navy-400 transition-colors">
            <X size={18} />
          </button>
        </div>
        <div className="px-6 py-5 space-y-4">
          <p className="text-sm text-navy-600">
            Êtes-vous sûr de vouloir archiver <span className="font-700 text-navy-800">{athlete.name}</span> ? L'athlète sera retiré du roster actif mais ses données seront conservées.
          </p>
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3">
            <AlertCircle size={16} className="text-amber-600 mt-0.5 shrink-0" />
            <p className="text-xs text-amber-700">L'athlète pourra être réactivé ultérieurement depuis les archives.</p>
          </div>
        </div>
        <div className="px-6 py-4 border-t border-navy-100 flex items-center justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 rounded-lg border border-navy-200 text-navy-600 text-sm font-500 hover:bg-navy-50 transition-all">
            Annuler
          </button>
          <button onClick={onConfirm} className="px-4 py-2 rounded-lg bg-amber-500 text-white text-sm font-600 hover:bg-amber-600 transition-all active:scale-95">
            Archiver
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Delete Confirm Modal ─────────────────────────────────────────────────────

function DeleteModal({ athlete, onClose, onConfirm }: { athlete: Athlete; onClose: () => void; onConfirm: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-900/60 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-2xl card-shadow-lg w-full max-w-md overflow-hidden">
        <div className="px-6 py-4 border-b border-navy-100 bg-red-50 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-red-100">
              <Trash2 size={18} className="text-red-600" />
            </div>
            <h2 className="text-base font-700 text-navy-800">Supprimer l'athlète</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-red-100 text-navy-400 transition-colors">
            <X size={18} />
          </button>
        </div>
        <div className="px-6 py-5 space-y-4">
          <p className="text-sm text-navy-600">
            Êtes-vous sûr de vouloir supprimer définitivement <span className="font-700 text-navy-800">{athlete.name}</span> ? Cette action est irréversible.
          </p>
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-start gap-3">
            <AlertCircle size={16} className="text-red-600 mt-0.5 shrink-0" />
            <p className="text-xs text-red-700">Toutes les données de cet athlète seront définitivement supprimées.</p>
          </div>
        </div>
        <div className="px-6 py-4 border-t border-navy-100 flex items-center justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 rounded-lg border border-navy-200 text-navy-600 text-sm font-500 hover:bg-navy-50 transition-all">
            Annuler
          </button>
          <button onClick={onConfirm} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-600 hover:bg-red-700 transition-all active:scale-95">
            <Trash2 size={14} />
            Supprimer
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Athlete Card (Grid View) ─────────────────────────────────────────────────

interface AthleteCardProps {
  athlete: Athlete;
  role: RoleKey;
  onView: () => void;
  onEdit: () => void;
  onArchive: () => void;
  onDelete: () => void;
  onCertify: () => void;
}

function AthleteCard({ athlete, role, onView, onEdit, onArchive, onDelete, onCertify }: AthleteCardProps) {
  const { isSuperAdmin } = useAuth();
  const perms = isSuperAdmin
    ? { canCreate: true, canEdit: true, canArchive: true, canDelete: true, canCertify: true, canView: true, scope: 'Tous les athlètes' }
    : rolePermissions[role];
  const statusCfg = statusConfig[athlete.status];
  const StatusIcon = statusCfg.icon;
  const medalCount = athlete.competitions.filter(c => ['Or', 'Argent', 'Bronze'].includes(c.result)).length;
  const attendedCount = athlete.formations.filter(f => f.attended).length;
  const disciplines = Array.from(new Set(athlete.competitions.map(c => c.type)));

  return (
    <div className="bg-white rounded-2xl border border-navy-100 hover:border-primary-200 hover:card-shadow-md transition-all duration-200 overflow-hidden group">
      {/* Card header */}
      <div className="p-4 pb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl gradient-orange flex items-center justify-center text-white font-700 text-sm shrink-0">
              {athlete.name.split(' ').map(n => n[0]).join('').slice(0, 2)}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-700 text-navy-800 truncate">{athlete.name}</p>
              <p className="text-xs text-navy-400 font-500 mt-0.5 truncate">{athlete.licenseNo}</p>
            </div>
          </div>
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 shrink-0 ${statusCfg.bg} ${statusCfg.color}`}>
            <StatusIcon size={10} />
            {statusCfg.label}
          </span>
        </div>

        {/* Belt */}
        <div className="mt-3">
          <BeltBadge belt={athlete.belt} />
        </div>

        {/* Discipline tags */}
        {disciplines.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {disciplines.map(d => {
              const cfg = disciplineConfig[d];
              return (
                <span key={d} className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-500 border ${cfg.bg} ${cfg.color} ${cfg.border}`}>
                  <Swords size={9} />
                  {d}
                </span>
              );
            })}
          </div>
        )}

        {/* Club & Ligue */}
        <div className="mt-3 space-y-1.5">
          <div className="flex items-center gap-2 text-xs text-navy-500">
            <Shield size={12} className="text-primary-400 shrink-0" />
            <span className="truncate font-500">{athlete.club}</span>
          </div>
          <div className="flex items-center gap-2 text-xs text-navy-500">
            <MapPin size={12} className="text-secondary-400 shrink-0" />
            <span className="truncate">{athlete.ligue}</span>
          </div>
          <div className="flex items-center gap-2 text-xs text-navy-500">
            <UserCheck size={12} className="text-navy-300 shrink-0" />
            <span className="truncate">{athlete.coach}</span>
          </div>
        </div>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-3 divide-x divide-navy-100 border-t border-navy-100 bg-navy-50/50">
        <div className="px-3 py-2.5 text-center">
          <p className="text-sm font-700 text-navy-800 tabular-nums">{athlete.competitions.length}</p>
          <p className="text-xs text-navy-400">Compét.</p>
        </div>
        <div className="px-3 py-2.5 text-center">
          <p className="text-sm font-700 text-navy-800 tabular-nums">{medalCount}</p>
          <p className="text-xs text-navy-400">Médailles</p>
        </div>
        <div className="px-3 py-2.5 text-center">
          <p className="text-sm font-700 text-navy-800 tabular-nums">{attendedCount}/{athlete.formations.length}</p>
          <p className="text-xs text-navy-400">Formations</p>
        </div>
      </div>

      {/* Actions */}
      <div className="px-4 py-3 border-t border-navy-100 flex items-center gap-2 flex-wrap">
        <button
          onClick={onView}
          className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-navy-50 text-navy-600 text-xs font-600 hover:bg-navy-100 transition-all"
        >
          <Eye size={13} />
          Voir
        </button>
        {perms.canCertify && (
          <button
            onClick={onCertify}
            className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-green-50 text-green-700 text-xs font-600 hover:bg-green-100 transition-all"
          >
            <BadgeCheck size={13} />
          </button>
        )}
        {perms.canEdit && (
          <button
            onClick={onEdit}
            className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-primary-50 text-primary-700 text-xs font-600 hover:bg-primary-100 transition-all"
          >
            <Pencil size={13} />
            Modifier
          </button>
        )}
        {perms.canArchive && (
          <button
            onClick={onArchive}
            className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-amber-50 text-amber-700 text-xs font-600 hover:bg-amber-100 transition-all"
          >
            <Archive size={13} />
          </button>
        )}
        {perms.canDelete && (
          <button
            onClick={onDelete}
            className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-red-50 text-red-600 text-xs font-600 hover:bg-red-100 transition-all"
          >
            <Trash2 size={13} />
          </button>
        )}
      </div>
    </div>
  );
}

// ─── Athlete Row (List View) ──────────────────────────────────────────────────

function AthleteRow({ athlete, role, onView, onEdit, onArchive, onDelete, onCertify }: AthleteCardProps) {
  const { isSuperAdmin } = useAuth();
  const perms = isSuperAdmin
    ? { canCreate: true, canEdit: true, canArchive: true, canDelete: true, canCertify: true, canView: true, scope: 'Tous les athlètes' }
    : rolePermissions[role];
  const statusCfg = statusConfig[athlete.status];
  const StatusIcon = statusCfg.icon;
  const medalCount = athlete.competitions.filter(c => ['Or', 'Argent', 'Bronze'].includes(c.result)).length;
  const disciplines = Array.from(new Set(athlete.competitions.map(c => c.type)));

  return (
    <div className="bg-white border border-navy-100 hover:border-primary-200 hover:card-shadow-sm transition-all duration-200 rounded-xl px-4 py-3 flex items-center gap-4">
      {/* Avatar + Name */}
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <div className="w-9 h-9 rounded-xl gradient-orange flex items-center justify-center text-white font-700 text-xs shrink-0">
          {athlete.name.split(' ').map(n => n[0]).join('').slice(0, 2)}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-700 text-navy-800 truncate">{athlete.name}</p>
          <p className="text-xs text-navy-400 font-500 truncate">{athlete.licenseNo}</p>
        </div>
      </div>

      {/* Belt */}
      <div className="hidden sm:block shrink-0">
        <BeltBadge belt={athlete.belt} />
      </div>

      {/* Disciplines */}
      <div className="hidden md:flex items-center gap-1 shrink-0">
        {disciplines.length === 0 ? (
          <span className="text-xs text-navy-300">—</span>
        ) : disciplines.map(d => {
          const cfg = disciplineConfig[d];
          return (
            <span key={d} className={`text-xs px-2 py-0.5 rounded-full font-500 border ${cfg.bg} ${cfg.color} ${cfg.border}`}>{d}</span>
          );
        })}
      </div>

      {/* Club */}
      <div className="hidden lg:flex items-center gap-1.5 text-xs text-navy-500 min-w-0 w-36 shrink-0">
        <Shield size={11} className="text-primary-400 shrink-0" />
        <span className="truncate font-500">{athlete.club}</span>
      </div>

      {/* Ligue */}
      <div className="hidden xl:flex items-center gap-1.5 text-xs text-navy-500 min-w-0 w-28 shrink-0">
        <MapPin size={11} className="text-secondary-400 shrink-0" />
        <span className="truncate">{athlete.ligue}</span>
      </div>

      {/* Stats */}
      <div className="hidden md:flex items-center gap-4 shrink-0">
        <div className="text-center">
          <p className="text-sm font-700 text-navy-800 tabular-nums">{athlete.competitions.length}</p>
          <p className="text-xs text-navy-400">Compét.</p>
        </div>
        <div className="text-center">
          <p className="text-sm font-700 text-navy-800 tabular-nums">{medalCount}</p>
          <p className="text-xs text-navy-400">Médailles</p>
        </div>
      </div>

      {/* Status */}
      <span className={`hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 shrink-0 ${statusCfg.bg} ${statusCfg.color}`}>
        <StatusIcon size={10} />
        {statusCfg.label}
      </span>

      {/* Actions */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button onClick={onView} className="p-2 rounded-lg bg-navy-50 text-navy-600 hover:bg-navy-100 transition-all" title="Voir">
          <Eye size={14} />
        </button>
        {perms.canCertify && (
          <button onClick={onCertify} className="p-2 rounded-lg bg-green-50 text-green-700 hover:bg-green-100 transition-all" title="Certifier">
            <BadgeCheck size={14} />
          </button>
        )}
        {perms.canEdit && (
          <button onClick={onEdit} className="p-2 rounded-lg bg-primary-50 text-primary-700 hover:bg-primary-100 transition-all" title="Modifier">
            <Pencil size={14} />
          </button>
        )}
        {perms.canArchive && (
          <button onClick={onArchive} className="p-2 rounded-lg bg-amber-50 text-amber-700 hover:bg-amber-100 transition-all" title="Archiver">
            <Archive size={14} />
          </button>
        )}
        {perms.canDelete && (
          <button onClick={onDelete} className="p-2 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 transition-all" title="Supprimer">
            <Trash2 size={14} />
          </button>
        )}
      </div>
    </div>
  );
}

// ─── Export Utilities ─────────────────────────────────────────────────────────

function exportAthletesCSV(athletes: Athlete[]) {
  const headers = ['Nom', 'Licence', 'Club', 'Ligue', 'Ceinture', 'Statut', 'Âge', 'Genre', 'Coach', 'Catégorie', 'Poids', 'Inscrit'];
  const rows = athletes.map(a => [
    a.name, a.licenseNo, a.club, a.ligue,
    beltConfig[a.belt].label, a.status,
    a.age, a.gender, a.coach, a.category, a.weight, a.joinDate,
  ]);
  const csv = [headers, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'athletes.csv'; a.click();
  URL.revokeObjectURL(url);
}

function exportAthletesPDF(athletes: Athlete[]) {
  const rows = athletes.map(a =>
    `<tr><td>${a.name}</td><td>${a.licenseNo}</td><td>${a.club}</td><td>${a.ligue}</td><td>${beltConfig[a.belt].label}</td><td>${a.status}</td><td>${a.age}</td><td>${a.category}</td></tr>`
  ).join('');
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Athlètes</title>
  <style>body{font-family:Arial,sans-serif;font-size:11px;margin:20px}.brand{color:#64748b;font-size:10px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;margin-bottom:4px;text-align:center}h1{font-size:16px;margin-bottom:12px}
  table{width:100%;border-collapse:collapse}th,td{border:1px solid #ccc;padding:5px 8px;text-align:left}
  th{background:#1e3a5f;color:#fff}tr:nth-child(even){background:#f5f7fa}
  @media print{body{margin:0}}</style></head>
  <body><div class="brand">TKD365 pro — Document officiel</div><h1>Liste des Athlètes — ${new Date().toLocaleDateString('fr-FR')}</h1>
  <table><thead><tr><th>Nom</th><th>Licence</th><th>Club</th><th>Ligue</th><th>Ceinture</th><th>Statut</th><th>Âge</th><th>Catégorie</th></tr></thead>
  <tbody>${rows}</tbody></table></body></html>`;
  const win = window.open('', '_blank');
  if (win) { win.document.write(html); win.document.close(); win.print(); }
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AthletesPage() {
  const { role: authRole, isSuperAdmin } = useAuth();
  const activeRole = mapAuthRole(authRole);
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [beltFilter, setBeltFilter] = useState<BeltId | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<AthleteStatus | 'all'>('all');
  const [disciplineFilter, setDisciplineFilter] = useState<DisciplineFilter>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [selectedAthlete, setSelectedAthlete] = useState<Athlete | null>(null);
  const [editAthlete, setEditAthlete] = useState<Athlete | null>(null);
  const [archiveAthlete, setArchiveAthlete] = useState<Athlete | null>(null);
  const [deleteAthlete, setDeleteAthlete] = useState<Athlete | null>(null);
  const [certifyAthlete, setCertifyAthlete] = useState<Athlete | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [showAdvancedSearch, setShowAdvancedSearch] = useState(false);
  const [advancedFilters, setAdvancedFilters] = useState<AdvancedSearchFilters | null>(null);
  const { toasts, removeToast, success: toastSuccess, error: toastError } = useToast();

  const perms = isSuperAdmin
    ? { canCreate: true, canEdit: true, canArchive: true, canDelete: true, canCertify: true, canView: true, scope: 'Tous les athlètes' }
    : rolePermissions[activeRole];

  const loadAthletes = useCallback(async () => {
    const supabase = createClient();
    const { data, error } = await supabase
      .from('athletes')
      .select('*')
      .order('created_at', { ascending: false });
    if (!error && data) {
      const mapped: Athlete[] = data.map((r: any) => ({
        id: r.id,
        name: r.name,
        licenseNo: r.license_no,
        club: r.club,
        ligue: r.ligue,
        belt: r.belt as BeltId,
        status: r.status as AthleteStatus,
        age: r.age,
        gender: r.gender as 'H' | 'F',
        coach: r.coach,
        phone: r.phone,
        joinDate: r.join_date,
        weight: r.weight,
        category: r.category,
        competitions: [],
        formations: [],
      }));
      setAthletes(mapped);
    } else if (error) {
      toastError('Erreur de chargement : ' + error.message);
    }
    setLoading(false);
  }, []);

  useEffect(() => { loadAthletes(); }, [loadAthletes]);

  // Real-time subscription: auto-refresh when any athlete row changes
  useRealtimeSync('athletes', loadAthletes);

  const filtered = athletes.filter((a) => {
    if (advancedFilters) {
      const matchName = !advancedFilters.name || a.name.toLowerCase().includes(advancedFilters.name.toLowerCase());
      const matchTkd = !advancedFilters.tkdCode || a.licenseNo.toLowerCase().includes(advancedFilters.tkdCode.toLowerCase());
      const matchBelt = !advancedFilters.belt || a.belt === advancedFilters.belt;
      const matchClub = !advancedFilters.club || a.club.toLowerCase().includes(advancedFilters.club.toLowerCase());
      const matchStatus = !advancedFilters.status || a.status === advancedFilters.status;
      const matchGender = !advancedFilters.gender || a.gender === advancedFilters.gender;
      const matchLigue = !advancedFilters.ligue || a.ligue.toLowerCase().includes(advancedFilters.ligue.toLowerCase());
      return matchName && matchTkd && matchBelt && matchClub && matchStatus && matchGender && matchLigue;
    }
    const matchSearch = search === '' ||
      a.name.toLowerCase().includes(search.toLowerCase()) ||
      a.licenseNo.toLowerCase().includes(search.toLowerCase()) ||
      a.club.toLowerCase().includes(search.toLowerCase());
    const matchBelt = beltFilter === 'all' || a.belt === beltFilter;
    const matchStatus = statusFilter === 'all' || a.status === statusFilter;
    const matchDiscipline = disciplineFilter === 'all' || a.competitions.some(c => c.type === disciplineFilter);
    return matchSearch && matchBelt && matchStatus && matchDiscipline;
  });

  const totalActive = athletes.filter(a => a.status === 'actif').length;
  const totalMedals = athletes.reduce((s, a) => s + a.competitions.filter(c => ['Or', 'Argent', 'Bronze'].includes(c.result)).length, 0);
  const totalCompetitions = athletes.reduce((s, a) => s + a.competitions.length, 0);

  async function handleArchiveConfirm() {
    if (!archiveAthlete) return;
    const supabase = createClient();
    const { error: err } = await supabase
      .from('athletes')
      .update({ status: 'inactif' })
      .eq('id', archiveAthlete.id);
    if (err) {
      toastError('Erreur lors de l\'archivage : ' + err.message);
    } else {
      toastSuccess(`${archiveAthlete.name} a été archivé avec succès.`);
      // Notify federation of status change to inactive
      alertRosterChange({
        athleteName:   archiveAthlete.name,
        licenseNo:     archiveAthlete.licenseNo,
        changeType:    'status_change',
        previousValue: archiveAthlete.status,
        newValue:      'inactif',
        effectiveDate: new Date().toLocaleDateString('fr-FR'),
        updatedBy:     'Gestionnaire',
      });
      loadAthletes();
    }
    setArchiveAthlete(null);
  }

  async function handleDeleteConfirm() {
    if (!deleteAthlete) return;
    const supabase = createClient();
    const { error: err } = await supabase
      .from('athletes')
      .delete()
      .eq('id', deleteAthlete.id);
    if (err) {
      toastError('Erreur lors de la suppression : ' + err.message);
    } else {
      toastSuccess(`${deleteAthlete.name} a été supprimé définitivement.`);
      loadAthletes();
    }
    setDeleteAthlete(null);
  }

  return (
    <div className="min-h-screen bg-navy-25" style={{ background: 'linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%)' }}>
      <TopBar />
      <ToastContainer toasts={toasts} onRemove={removeToast} />

      <main className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8 space-y-6">

        {/* ── Page Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-800 text-navy-900 tracking-tight">Athlètes</h1>
            <p className="text-sm text-navy-500 mt-0.5">Gestion du roster fédéral · {athletes.length} athlète{athletes.length !== 1 ? 's' : ''}</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {/* Role badge */}
            <div className="flex items-center gap-1.5 bg-white border border-navy-200 rounded-xl px-3 py-1.5">
              <Shield size={13} className="text-primary-500" />
              <span className="text-xs font-600 text-navy-700">{activeRole}</span>
            </div>
            {/* Advanced Search */}
            <button
              onClick={() => setShowAdvancedSearch(true)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-navy-200 text-navy-600 text-sm font-500 hover:bg-navy-50 transition-all"
            >
              <SlidersHorizontal size={13} />
              Recherche avancée
              {advancedFilters && Object.values(advancedFilters).some(v => v !== '') && (
                <span className="w-2 h-2 rounded-full bg-primary-500" />
              )}
            </button>
            {/* Export buttons */}
            <button
              onClick={() => exportAthletesCSV(filtered)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-navy-200 text-navy-600 text-sm font-500 hover:bg-navy-50 transition-all"
            >
              CSV
            </button>
            {perms.canCreate && (
              <button
                onClick={() => setShowCreate(true)}
                className="flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all active:scale-95"
              >
                <Plus size={15} /> <span className="hidden xs:inline">Nouvel </span>Athlète
              </button>
            )}
          </div>
        </div>

        {/* ── KPI Cards ── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Total athlètes', value: athletes.length, icon: Users, color: 'text-primary-600', bg: 'bg-primary-50' },
            { label: 'Actifs', value: totalActive, icon: CheckCircle2, color: 'text-green-600', bg: 'bg-green-50' },
            { label: 'Compétitions', value: totalCompetitions, icon: Trophy, color: 'text-amber-600', bg: 'bg-amber-50' },
            { label: 'Médailles', value: totalMedals, icon: Award, color: 'text-yellow-600', bg: 'bg-yellow-50' },
          ].map((kpi, i) => (
            <div key={`kpi-${i}`} className="bg-white rounded-xl border border-navy-100 p-4 flex items-center gap-3 card-shadow-sm">
              <div className={`w-10 h-10 rounded-lg ${kpi.bg} flex items-center justify-center shrink-0`}>
                <kpi.icon size={18} className={kpi.color} />
              </div>
              <div>
                <p className="text-xl font-800 text-navy-800">{kpi.value}</p>
                <p className="text-xs text-navy-500">{kpi.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* ── Filters ── */}
        <div className="bg-white rounded-xl border border-navy-100 card-shadow-sm p-4">
          {advancedFilters && Object.values(advancedFilters).some(v => v !== '') ? (
            <div className="flex items-center gap-3 flex-wrap">
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-primary-50 border border-primary-200 text-primary-700 text-sm">
                <SlidersHorizontal size={13} />
                <span className="font-600">Filtres avancés actifs</span>
                <span className="px-1.5 py-0.5 rounded-full bg-primary-200 text-primary-800 text-xs font-700">
                  {Object.values(advancedFilters).filter(v => v !== '').length}
                </span>
              </div>
              <button onClick={() => setAdvancedFilters(null)} className="flex items-center gap-1 px-3 py-2 rounded-xl border border-navy-200 text-xs text-navy-500 hover:bg-navy-50 transition-all">
                <X size={11} /> Effacer
              </button>
              <button onClick={() => setShowAdvancedSearch(true)} className="flex items-center gap-1 px-3 py-2 rounded-xl border border-primary-200 text-xs text-primary-600 hover:bg-primary-50 transition-all">
                Modifier les filtres
              </button>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                <input
                  type="text"
                  placeholder="Rechercher un athlète..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-9 pr-3 py-2 text-sm border border-navy-200 rounded-lg bg-navy-50 text-navy-700 placeholder-navy-400 focus:outline-none focus:border-primary-400 w-full"
                />
              </div>
              <div className="grid grid-cols-2 sm:flex gap-2">
                <select
                  value={beltFilter}
                  onChange={(e) => setBeltFilter(e.target.value as BeltId | 'all')}
                  className="px-3 py-2 text-sm border border-navy-200 rounded-lg bg-navy-50 text-navy-700 focus:outline-none focus:border-primary-400"
                >
                  <option value="all">Toutes ceintures</option>
                  {BELT_IDS.map(b => <option key={b} value={b}>{beltConfig[b].label}</option>)}
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as AthleteStatus | 'all')}
                  className="px-3 py-2 text-sm border border-navy-200 rounded-lg bg-navy-50 text-navy-700 focus:outline-none focus:border-primary-400"
                >
                  <option value="all">Tous statuts</option>
                  {STATUSES.map(s => <option key={s} value={s}>{statusConfig[s].label}</option>)}
                </select>
                <div className="flex gap-1 bg-navy-50 rounded-lg p-1 col-span-2 sm:col-span-1 w-fit">
                  <button onClick={() => setViewMode('grid')} className={`p-1.5 rounded ${viewMode === 'grid' ? 'bg-white shadow-sm text-navy-700' : 'text-navy-400'}`}><LayoutGrid size={14} /></button>
                  <button onClick={() => setViewMode('list')} className={`p-1.5 rounded ${viewMode === 'list' ? 'bg-white shadow-sm text-navy-700' : 'text-navy-400'}`}><List size={14} /></button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ── Athletes Grid/List ── */}
        {loading ? (
          <div className="text-center py-16 text-navy-400">
            <Clock size={32} className="mx-auto mb-3 opacity-30 animate-spin" />
            <p className="text-sm">Chargement des athlètes...</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16 text-navy-400">
            <Users size={40} className="mx-auto mb-3 opacity-30" />
            <p className="font-500">Aucun athlète trouvé</p>
            {perms.canCreate && athletes.length === 0 && (
              <button
                onClick={() => setShowCreate(true)}
                className="mt-4 flex items-center gap-2 px-4 py-2 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all mx-auto"
              >
                <Plus size={15} />
                Ajouter le premier athlète
              </button>
            )}
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filtered.map((athlete) => (
              <AthleteCard
                key={athlete.id}
                athlete={athlete}
                role={activeRole}
                onView={() => setSelectedAthlete(athlete)}
                onEdit={() => { setEditAthlete(athlete); setSelectedAthlete(null); }}
                onArchive={() => { setArchiveAthlete(athlete); setSelectedAthlete(null); }}
                onDelete={() => { setDeleteAthlete(athlete); setSelectedAthlete(null); }}
                onCertify={() => { setCertifyAthlete(athlete); setSelectedAthlete(null); }}
              />
            ))}
          </div>
        ) : (
          <div className="space-y-2">
            {filtered.map((athlete) => (
              <AthleteRow
                key={athlete.id}
                athlete={athlete}
                role={activeRole}
                onView={() => setSelectedAthlete(athlete)}
                onEdit={() => { setEditAthlete(athlete); setSelectedAthlete(null); }}
                onArchive={() => { setArchiveAthlete(athlete); setSelectedAthlete(null); }}
                onDelete={() => { setDeleteAthlete(athlete); setSelectedAthlete(null); }}
                onCertify={() => { setCertifyAthlete(athlete); setSelectedAthlete(null); }}
              />
            ))}
          </div>
        )}
      </main>

      {/* ── Modals ── */}
      {selectedAthlete && (
        <AthleteDetailModal
          athlete={selectedAthlete}
          role={activeRole}
          onClose={() => setSelectedAthlete(null)}
          onEdit={() => { setEditAthlete(selectedAthlete); setSelectedAthlete(null); }}
          onArchive={() => { setArchiveAthlete(selectedAthlete); setSelectedAthlete(null); }}
          onDelete={() => { setDeleteAthlete(selectedAthlete); setSelectedAthlete(null); }}
          onCertify={() => { setCertifyAthlete(selectedAthlete); setSelectedAthlete(null); }}
        />
      )}
      {showCreate && (
        <AthleteEditModal
          mode="create"
          onClose={() => setShowCreate(false)}
          onSaved={() => { toastSuccess('Athlète créé avec succès.'); loadAthletes(); setShowCreate(false); }}
        />
      )}
      {editAthlete && (
        <AthleteEditModal
          athlete={editAthlete}
          mode="edit"
          onClose={() => setEditAthlete(null)}
          onSaved={() => { toastSuccess('Athlète modifié avec succès.'); loadAthletes(); setEditAthlete(null); }}
        />
      )}
      {archiveAthlete && (
        <ArchiveModal
          athlete={archiveAthlete}
          onClose={() => setArchiveAthlete(null)}
          onConfirm={handleArchiveConfirm}
        />
      )}
      {deleteAthlete && (
        <DeleteModal
          athlete={deleteAthlete}
          onClose={() => setDeleteAthlete(null)}
          onConfirm={handleDeleteConfirm}
        />
      )}
      {certifyAthlete && (
        <CertifyModal
          athlete={certifyAthlete}
          onClose={() => setCertifyAthlete(null)}
          onSaved={() => { toastSuccess(`Ceinture de ${certifyAthlete.name} mise à jour.`); loadAthletes(); }}
        />
      )}

      {/* Advanced Search Modal */}
      <AdvancedSearchModal
        isOpen={showAdvancedSearch}
        onClose={() => setShowAdvancedSearch(false)}
        onApplyFilters={(f) => { setAdvancedFilters(f); setShowAdvancedSearch(false); }}
        initialFilters={advancedFilters || undefined}
      />
    </div>
  );
}
