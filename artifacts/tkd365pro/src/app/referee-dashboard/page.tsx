'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Shield, Calendar, ClipboardList, Star, CheckCircle2, XCircle, Clock, MapPin, ChevronRight, RefreshCw, Award, Filter, Search, Eye, Check, X, BarChart2, Activity, Swords, Target,  } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useRefereeGuard } from '@/hooks/useRefereeGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import RoleGettingStarted from '@/components/RoleGettingStarted';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type AssignmentStatus = 'pending' | 'confirmed' | 'declined' | 'completed';
type RefereeRoleType = 'arbitre_central' | 'arbitre_lateral' | 'juge_poomsae' | 'superviseur';
type ActiveTab = 'overview' | 'assignments' | 'schedule' | 'ratings';

interface RefereeAssignment {
  id: string;
  refereeId: string;
  competitionId: string | null;
  roundId: string | null;
  refereeRole: RefereeRoleType;
  assignmentStatus: AssignmentStatus;
  assignedDate: string;
  matchDate: string | null;
  location: string | null;
  notes: string | null;
  assignedBy: string | null;
  confirmedAt: string | null;
  createdAt: string;
  competition?: { id: string; name: string; competition_date: string; location: string } | null;
  round?: { id: string; event_type: string; category: string; stage: string } | null;
}

interface PerformanceRating {
  id: string;
  refereeId: string;
  assignmentId: string;
  ratedBy: string | null;
  technicalScore: number;
  impartialityScore: number;
  communicationScore: number;
  overallScore: number;
  comments: string | null;
  createdAt: string;
  assignment?: { notes: string | null; match_date: string | null; location: string | null } | null;
}

interface TatamiSlot {
  id: string;
  competitionId: string;
  categoryName: string;
  matchId: string;
  redAthlete: string;
  blueAthlete: string;
  roundName: string;
  tatamiNumber: number;
  scheduledTime: string | null;
  slotStatus: string;
  notes: string | null;
  competition?: { name: string; location: string } | null;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const statusConfig: Record<AssignmentStatus, { label: string; color: string; bg: string; dot: string; icon: React.ElementType }> = {
  pending:   { label: 'En attente',  color: 'text-amber-700',  bg: 'bg-amber-100',  dot: 'bg-amber-500',  icon: Clock },
  confirmed: { label: 'Confirmé',    color: 'text-blue-700',   bg: 'bg-blue-100',   dot: 'bg-blue-500',   icon: CheckCircle2 },
  declined:  { label: 'Refusé',      color: 'text-red-700',    bg: 'bg-red-100',    dot: 'bg-red-500',    icon: XCircle },
  completed: { label: 'Terminé',     color: 'text-green-700',  bg: 'bg-green-100',  dot: 'bg-green-500',  icon: CheckCircle2 },
};

const roleConfig: Record<RefereeRoleType, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  arbitre_central:  { label: 'Arbitre Central',  color: 'text-primary-700', bg: 'bg-primary-100', icon: Shield },
  arbitre_lateral:  { label: 'Arbitre Latéral',  color: 'text-blue-700',    bg: 'bg-blue-100',    icon: Shield },
  juge_poomsae:     { label: 'Juge Poomsae',     color: 'text-purple-700',  bg: 'bg-purple-100',  icon: Star },
  superviseur:      { label: 'Superviseur',       color: 'text-navy-700',    bg: 'bg-navy-100',    icon: Eye },
};

const ALLOWED_ROLES = ['arbitre', 'federation', 'ligue', 'club'];

const tabs: { key: ActiveTab; label: string; icon: React.ElementType }[] = [
  { key: 'overview',     label: 'Vue d\'ensemble', icon: BarChart2 },
  { key: 'assignments',  label: 'Désignations',    icon: ClipboardList },
  { key: 'schedule',     label: 'Calendrier',      icon: Calendar },
  { key: 'ratings',      label: 'Performances',    icon: Star },
];

// ─── Score Badge ──────────────────────────────────────────────────────────────

function ScoreBadge({ score }: { score: number }) {
  const color = score >= 8.5 ? 'text-green-700 bg-green-100' : score >= 7 ? 'text-blue-700 bg-blue-100' : score >= 5 ? 'text-amber-700 bg-amber-100' : 'text-red-700 bg-red-100';
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-700 ${color}`}>
      <Star size={10} className="fill-current" />
      {score?.toFixed(1)}
    </span>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function RefereeDashboardPage() {
  const { user, profile, loading: authLoading, isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useRefereeGuard();
  const supabase = createClient();
  const { toasts, removeToast, success: toastSuccess, error: toastError } = useToast();

  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [assignments, setAssignments] = useState<RefereeAssignment[]>([]);
  const [ratings, setRatings] = useState<PerformanceRating[]>([]);
  const [tatamiSlots, setTatamiSlots] = useState<TatamiSlot[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<AssignmentStatus | 'all'>('all');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const isAllowed = !authLoading && (isSuperAdmin || (profile && ALLOWED_ROLES.includes(profile.role)));

  // ─── Data Fetching ──────────────────────────────────────────────────────────

  const fetchAssignments = useCallback(async () => {
    if (!user) return;
    const { data, error } = await supabase
      .from('referee_assignments')
      .select(`
        *,
        competition:competitions(id, name, competition_date:date_start, location),
        round:match_rounds(id, event_type, category, stage)`)
      .eq('referee_id', user.id)
      .order('created_at', { ascending: false });
    if (error) { toastError('Erreur lors du chargement des désignations'); return; }
    setAssignments((data || []).map((a: any) => ({
      id: a.id,
      refereeId: a.referee_id,
      competitionId: a.competition_id,
      roundId: a.round_id,
      refereeRole: a.referee_role as RefereeRoleType,
      assignmentStatus: a.assignment_status as AssignmentStatus,
      assignedDate: a.assigned_date,
      matchDate: a.match_date,
      location: a.location,
      notes: a.notes,
      assignedBy: a.assigned_by,
      confirmedAt: a.confirmed_at,
      createdAt: a.created_at,
      competition: a.competition,
      round: a.round,
    })));
  }, [user]);

  const fetchRatings = useCallback(async () => {
    if (!user) return;
    const { data, error } = await supabase
      .from('referee_performance_ratings')
      .select(`
        *,
        assignment:referee_assignments(notes, match_date, location)`)
      .eq('referee_id', user.id)
      .order('created_at', { ascending: false });
    if (error) { toastError('Erreur lors du chargement des évaluations'); return; }
    setRatings((data || []).map((r: any) => ({
      id: r.id,
      refereeId: r.referee_id,
      assignmentId: r.assignment_id,
      ratedBy: r.rated_by,
      technicalScore: r.technical_score,
      impartialityScore: r.impartiality_score,
      communicationScore: r.communication_score,
      overallScore: r.overall_score,
      comments: r.comments,
      createdAt: r.created_at,
      assignment: r.assignment,
    })));
  }, [user]);

  const fetchTatamiSlots = useCallback(async () => {
    if (!user) return;
    // Get competition IDs where this referee has confirmed or pending assignments
    const { data: assignmentData, error: assignmentError } = await supabase
      .from('referee_assignments')
      .select('competition_id')
      .eq('referee_id', user.id)
      .in('assignment_status', ['confirmed', 'pending', 'completed'])
      .not('competition_id', 'is', null);
    if (assignmentError || !assignmentData || assignmentData.length === 0) {
      setTatamiSlots([]);
      return;
    }
    const competitionIds = [...new Set(assignmentData.map((a: any) => a.competition_id).filter(Boolean))];
    if (competitionIds.length === 0) { setTatamiSlots([]); return; }
    const { data, error } = await supabase
      .from('tatami_match_slots')
      .select(`
        *,
        competition:competitions(name, location)`)
      .in('competition_id', competitionIds)
      .order('scheduled_time', { ascending: true });
    if (error) { toastError('Erreur lors du chargement du planning tatami'); return; }
    setTatamiSlots((data || []).map((s: any) => ({
      id: s.id,
      competitionId: s.competition_id,
      categoryName: s.category_name,
      matchId: s.match_id,
      redAthlete: s.red_athlete,
      blueAthlete: s.blue_athlete,
      roundName: s.round_name,
      tatamiNumber: s.tatami_number,
      scheduledTime: s.scheduled_time,
      slotStatus: s.slot_status,
      notes: s.notes,
      competition: s.competition,
    })));
  }, [user]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    await Promise.all([fetchAssignments(), fetchRatings(), fetchTatamiSlots()]);
    setLoading(false);
  }, [fetchAssignments, fetchRatings, fetchTatamiSlots]);

  useEffect(() => {
    if (!authLoading && user) loadAll();
    else if (!authLoading && !user) setLoading(false);
  }, [authLoading, user, loadAll]);

  // ─── Actions ────────────────────────────────────────────────────────────────

  const handleUpdateStatus = async (id: string, newStatus: AssignmentStatus) => {
    setUpdatingId(id);
    const updateData: any = { assignment_status: newStatus };
    if (newStatus === 'confirmed') updateData.confirmed_at = new Date().toISOString();
    const { error } = await supabase
      .from('referee_assignments')
      .update(updateData)
      .eq('id', id);
    if (error) {
      toastError('Erreur lors de la mise à jour');
    } else {
      toastSuccess(newStatus === 'confirmed' ? 'Désignation confirmée' : 'Désignation refusée');
      await fetchAssignments();
    }
    setUpdatingId(null);
  };

  // ─── Derived Data ────────────────────────────────────────────────────────────

  const filteredAssignments = assignments.filter(a => {
    const matchesSearch = !searchQuery ||
      a.notes?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      a.location?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      a.competition?.name?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = statusFilter === 'all' || a.assignmentStatus === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const upcomingAssignments = assignments.filter(a =>
    a.matchDate && new Date(a.matchDate) >= new Date() && a.assignmentStatus !== 'declined'
  ).sort((a, b) => new Date(a.matchDate!).getTime() - new Date(b.matchDate!).getTime());

  const pendingCount = assignments.filter(a => a.assignmentStatus === 'pending').length;
  const confirmedCount = assignments.filter(a => a.assignmentStatus === 'confirmed').length;
  const completedCount = assignments.filter(a => a.assignmentStatus === 'completed').length;
  const avgOverall = ratings.length > 0 ? ratings.reduce((s, r) => s + r.overallScore, 0) / ratings.length : 0;

  const slotStatusConfig: Record<string, { label: string; color: string; bg: string }> = {
    scheduled:   { label: 'Planifié',    color: 'text-blue-700',   bg: 'bg-blue-100' },
    in_progress: { label: 'En cours',    color: 'text-amber-700',  bg: 'bg-amber-100' },
    completed:   { label: 'Terminé',     color: 'text-green-700',  bg: 'bg-green-100' },
    cancelled:   { label: 'Annulé',      color: 'text-red-700',    bg: 'bg-red-100' },
  };

  const formatDate = (d: string | null) => {
    if (!d) return '—';
    return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  const formatDateTime = (d: string | null) => {
    if (!d) return '—';
    return new Date(d).toLocaleString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  // ─── Access Guard ────────────────────────────────────────────────────────────

  if (authLoading || guardLoading || loading) {
    return (
      <div className="min-h-screen bg-navy-50">
        <TopBar />
        <div className="flex items-center justify-center h-[calc(100vh-64px)]">
          <div className="flex flex-col items-center gap-3">
            <div className="w-10 h-10 border-3 border-primary-500 border-t-transparent rounded-full animate-spin" />
            <p className="text-sm text-navy-500">Chargement...</p>
          </div>
        </div>
      </div>
    );
  }

  if (!user || !isAllowed) {
    return (
      <div className="min-h-screen bg-navy-50">
        <TopBar />
        <div className="flex items-center justify-center h-[calc(100vh-64px)]">
          <div className="text-center max-w-sm">
            <div className="w-16 h-16 rounded-2xl bg-amber-100 flex items-center justify-center mx-auto mb-4">
              <Shield size={28} className="text-amber-600" />
            </div>
            <h2 className="text-xl font-700 text-navy-800 mb-2">Accès restreint</h2>
            <p className="text-sm text-navy-500">Cette section est réservée aux arbitres et administrateurs fédéraux.</p>
          </div>
        </div>
      </div>
    );
  }

  // ─── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <RoleGettingStarted />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Header */}
      <div className="bg-white border-b border-navy-200/60">
        <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl gradient-orange flex items-center justify-center shrink-0">
                <Shield size={22} className="text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-800 text-navy-900">Espace Arbitre</h1>
                <p className="text-sm text-navy-500 mt-0.5">Gérez vos désignations, consultez le calendrier et suivez vos performances</p>
              </div>
            </div>
            <button
              onClick={loadAll}
              className="flex items-center gap-2 px-4 py-2 rounded-xl border border-navy-200 text-sm font-500 text-navy-600 hover:bg-navy-50 transition-all"
            >
              <RefreshCw size={14} />
              Actualiser
            </button>
          </div>

          {/* Tabs */}
          <div className="flex gap-1 mt-4 sm:mt-6 overflow-x-auto pb-1 scrollbar-hide -mx-1 px-1">
            {tabs.map(tab => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={`flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-600 whitespace-nowrap flex-shrink-0 transition-all min-h-[40px] ${
                    activeTab === tab.key
                      ? 'bg-primary-600 text-white shadow-sm'
                      : 'text-navy-600 hover:bg-navy-100'
                  }`}
                >
                  <Icon size={14} />
                  {tab.label}
                  {tab.key === 'assignments' && pendingCount > 0 && (
                    <span className="ml-1 px-1.5 py-0.5 rounded-full text-[10px] font-700 bg-amber-500 text-white">
                      {pendingCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">

        {/* ── Overview Tab ── */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            {/* KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              {[
                { label: 'En attente',  value: pendingCount,   icon: Clock,        color: 'text-amber-600',  bg: 'bg-amber-50',  border: 'border-amber-200' },
                { label: 'Confirmées',  value: confirmedCount, icon: CheckCircle2, color: 'text-blue-600',   bg: 'bg-blue-50',   border: 'border-blue-200' },
                { label: 'Terminées',   value: completedCount, icon: Award,        color: 'text-green-600',  bg: 'bg-green-50',  border: 'border-green-200' },
                { label: 'Note moy.',   value: avgOverall > 0 ? avgOverall.toFixed(1) : '—', icon: Star, color: 'text-primary-600', bg: 'bg-primary-50', border: 'border-primary-200' },
              ].map((kpi, i) => {
                const Icon = kpi.icon;
                return (
                  <div key={i} className={`bg-white rounded-2xl border ${kpi.border} p-4 sm:p-5`}>
                    <div className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl ${kpi.bg} flex items-center justify-center mb-2 sm:mb-3`}>
                      <Icon size={16} className={kpi.color} />
                    </div>
                    <p className="text-xl sm:text-2xl font-800 text-navy-900">{kpi.value}</p>
                    <p className="text-[10px] sm:text-xs text-navy-500 mt-0.5">{kpi.label}</p>
                  </div>
                );
              })}
            </div>

            {/* Upcoming Assignments */}
            <div className="bg-white rounded-2xl border border-navy-200/60 overflow-hidden">
              <div className="px-6 py-4 border-b border-navy-100 flex items-center justify-between">
                <h2 className="text-base font-700 text-navy-800">Prochaines désignations</h2>
                <button onClick={() => setActiveTab('schedule')} className="text-xs text-primary-600 font-600 hover:underline flex items-center gap-1">
                  Voir tout <ChevronRight size={12} />
                </button>
              </div>
              {upcomingAssignments.length === 0 ? (
                <div className="px-6 py-10 text-center">
                  <Calendar size={32} className="text-navy-300 mx-auto mb-2" />
                  <p className="text-sm text-navy-400">Aucune désignation à venir</p>
                </div>
              ) : (
                <div className="divide-y divide-navy-50">
                  {upcomingAssignments.slice(0, 5).map(a => {
                    const RoleIcon = roleConfig[a.refereeRole].icon;
                    const StatusIcon = statusConfig[a.assignmentStatus].icon;
                    return (
                      <div key={a.id} className="px-6 py-4 hover:bg-navy-50/50 transition-colors">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            <div className={`w-9 h-9 rounded-xl ${roleConfig[a.refereeRole].bg} flex items-center justify-center shrink-0 mt-0.5`}>
                              <RoleIcon size={15} className={roleConfig[a.refereeRole].color} />
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-600 text-navy-800 truncate">
                                {a.competition?.name || a.notes || 'Match assigné'}
                              </p>
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1">
                                <span className={`inline-flex items-center gap-1 text-xs font-600 px-2 py-0.5 rounded-full ${roleConfig[a.refereeRole].bg} ${roleConfig[a.refereeRole].color}`}>
                                  {roleConfig[a.refereeRole].label}
                                </span>
                                {a.location && (
                                  <span className="flex items-center gap-1 text-xs text-navy-400">
                                    <MapPin size={10} /> {a.location}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-xs font-600 text-navy-700">{formatDate(a.matchDate)}</p>
                            <span className={`inline-flex items-center gap-1 text-xs font-600 px-2 py-0.5 rounded-full mt-1 ${statusConfig[a.assignmentStatus].bg} ${statusConfig[a.assignmentStatus].color}`}>
                              <StatusIcon size={10} />
                              {statusConfig[a.assignmentStatus].label}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Recent Ratings */}
            {ratings.length > 0 && (
              <div className="bg-white rounded-2xl border border-navy-200/60 overflow-hidden">
                <div className="px-6 py-4 border-b border-navy-100 flex items-center justify-between">
                  <h2 className="text-base font-700 text-navy-800">Dernières évaluations</h2>
                  <button onClick={() => setActiveTab('ratings')} className="text-xs text-primary-600 font-600 hover:underline flex items-center gap-1">
                    Voir tout <ChevronRight size={12} />
                  </button>
                </div>
                <div className="divide-y divide-navy-50">
                  {ratings.slice(0, 3).map(r => (
                    <div key={r.id} className="px-6 py-4">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-600 text-navy-800">{r.assignment?.notes || 'Match évalué'}</p>
                          <p className="text-xs text-navy-400 mt-0.5">{formatDate(r.assignment?.match_date || null)}</p>
                        </div>
                        <ScoreBadge score={r.overallScore} />
                      </div>
                      {r.comments && <p className="text-xs text-navy-500 mt-2 italic">"{r.comments}"</p>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Assignments Tab ── */}
        {activeTab === 'assignments' && (
          <div className="space-y-4">
            {/* Filters */}
            <div className="bg-white rounded-2xl border border-navy-200/60 p-4">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input
                    type="text"
                    placeholder="Rechercher une désignation..."
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Filter size={14} className="text-navy-400 shrink-0" />
                  <select
                    value={statusFilter}
                    onChange={e => setStatusFilter(e.target.value as AssignmentStatus | 'all')}
                    className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                  >
                    <option value="all">Tous les statuts</option>
                    <option value="pending">En attente</option>
                    <option value="confirmed">Confirmé</option>
                    <option value="declined">Refusé</option>
                    <option value="completed">Terminé</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Assignment Cards */}
            {filteredAssignments.length === 0 ? (
              <div className="bg-white rounded-2xl border border-navy-200/60 px-6 py-16 text-center">
                <ClipboardList size={36} className="text-navy-300 mx-auto mb-3" />
                <p className="text-sm font-600 text-navy-600">Aucune désignation trouvée</p>
                <p className="text-xs text-navy-400 mt-1">Modifiez vos filtres ou attendez de nouvelles désignations</p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredAssignments.map(a => {
                  const RoleIcon = roleConfig[a.refereeRole].icon;
                  const StatusIcon = statusConfig[a.assignmentStatus].icon;
                  const isPending = a.assignmentStatus === 'pending';
                  return (
                    <div key={a.id} className="bg-white rounded-2xl border border-navy-200/60 p-5 hover:border-primary-200 transition-all">
                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                        <div className="flex items-start gap-4 min-w-0">
                          <div className={`w-11 h-11 rounded-xl ${roleConfig[a.refereeRole].bg} flex items-center justify-center shrink-0`}>
                            <RoleIcon size={18} className={roleConfig[a.refereeRole].color} />
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2 mb-1">
                              <h3 className="text-sm font-700 text-navy-800">
                                {a.competition?.name || a.notes || 'Désignation'}
                              </h3>
                              <span className={`inline-flex items-center gap-1 text-xs font-600 px-2 py-0.5 rounded-full ${statusConfig[a.assignmentStatus].bg} ${statusConfig[a.assignmentStatus].color}`}>
                                <StatusIcon size={10} />
                                {statusConfig[a.assignmentStatus].label}
                              </span>
                            </div>
                            <span className={`inline-flex items-center gap-1 text-xs font-600 px-2 py-0.5 rounded-full ${roleConfig[a.refereeRole].bg} ${roleConfig[a.refereeRole].color}`}>
                              {roleConfig[a.refereeRole].label}
                            </span>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2">
                              {a.matchDate && (
                                <span className="flex items-center gap-1.5 text-xs text-navy-500">
                                  <Calendar size={11} className="text-navy-400" />
                                  {formatDate(a.matchDate)}
                                </span>
                              )}
                              {a.location && (
                                <span className="flex items-center gap-1.5 text-xs text-navy-500">
                                  <MapPin size={11} className="text-navy-400" />
                                  {a.location}
                                </span>
                              )}
                              {a.round && (
                                <span className="flex items-center gap-1.5 text-xs text-navy-500">
                                  <Swords size={11} className="text-navy-400" />
                                  {a.round.event_type} — {a.round.category}
                                </span>
                              )}
                            </div>
                            {a.notes && (
                              <p className="text-xs text-navy-400 mt-2 italic">{a.notes}</p>
                            )}
                          </div>
                        </div>

                        {/* Actions for pending */}
                        {isPending && (
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              onClick={() => handleUpdateStatus(a.id, 'confirmed')}
                              disabled={updatingId === a.id}
                              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-green-600 text-white text-xs font-600 hover:bg-green-700 transition-all disabled:opacity-50"
                            >
                              <Check size={13} />
                              Confirmer
                            </button>
                            <button
                              onClick={() => handleUpdateStatus(a.id, 'declined')}
                              disabled={updatingId === a.id}
                              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-red-200 text-red-600 text-xs font-600 hover:bg-red-50 transition-all disabled:opacity-50"
                            >
                              <X size={13} />
                              Refuser
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── Schedule Tab ── */}
        {activeTab === 'schedule' && (
          <div className="space-y-4">
            {/* Tatami Match Slots */}
            {tatamiSlots.length > 0 && (
              <div className="bg-white rounded-2xl border border-navy-200/60 overflow-hidden">
                <div className="px-6 py-4 border-b border-navy-100">
                  <h2 className="text-base font-700 text-navy-800">Planning Tatami</h2>
                  <p className="text-xs text-navy-400 mt-0.5">Matchs planifiés sur vos compétitions assignées</p>
                </div>
                <div className="divide-y divide-navy-50">
                  {tatamiSlots.map(slot => {
                    const sc = slotStatusConfig[slot.slotStatus] || slotStatusConfig['scheduled'];
                    return (
                      <div key={slot.id} className="px-6 py-4 hover:bg-navy-50/50 transition-colors">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-xl bg-primary-50 flex items-center justify-center shrink-0">
                              <span className="text-xs font-800 text-primary-700">T{slot.tatamiNumber}</span>
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-600 text-navy-800 truncate">
                                {slot.redAthlete || '—'} <span className="text-navy-400 font-400">vs</span> {slot.blueAthlete || '—'}
                              </p>
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1">
                                {slot.categoryName && (
                                  <span className="text-xs text-navy-500">{slot.categoryName}</span>
                                )}
                                {slot.roundName && (
                                  <span className="text-xs text-navy-400">· {slot.roundName}</span>
                                )}
                                {slot.competition?.name && (
                                  <span className="flex items-center gap-1 text-xs text-navy-400">
                                    <MapPin size={10} /> {slot.competition.name}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-xs font-600 text-navy-700">{formatDateTime(slot.scheduledTime)}</p>
                            <span className={`inline-flex items-center text-xs font-600 px-2 py-0.5 rounded-full mt-1 ${sc.bg} ${sc.color}`}>
                              {sc.label}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="bg-white rounded-2xl border border-navy-200/60 overflow-hidden">
              <div className="px-6 py-4 border-b border-navy-100">
                <h2 className="text-base font-700 text-navy-800">Calendrier des matchs</h2>
                <p className="text-xs text-navy-400 mt-0.5">Toutes vos désignations classées par date</p>
              </div>
              {assignments.length === 0 ? (
                <div className="px-6 py-16 text-center">
                  <Calendar size={36} className="text-navy-300 mx-auto mb-3" />
                  <p className="text-sm font-600 text-navy-600">Aucune désignation planifiée</p>
                </div>
              ) : (
                <div className="divide-y divide-navy-50">
                  {[...assignments]
                    .filter(a => a.matchDate)
                    .sort((a, b) => new Date(a.matchDate!).getTime() - new Date(b.matchDate!).getTime())
                    .map(a => {
                      const RoleIcon = roleConfig[a.refereeRole].icon;
                      const isPast = a.matchDate ? new Date(a.matchDate) < new Date() : false;
                      return (
                        <div key={a.id} className={`px-6 py-4 flex items-start gap-4 ${isPast ? 'opacity-60' : ''}`}>
                          {/* Date block */}
                          <div className="w-14 shrink-0 text-center">
                            <p className="text-lg font-800 text-navy-800 leading-none">
                              {a.matchDate ? new Date(a.matchDate).getDate() : '—'}
                            </p>
                            <p className="text-xs text-navy-400 uppercase mt-0.5">
                              {a.matchDate ? new Date(a.matchDate).toLocaleDateString('fr-FR', { month: 'short' }) : ''}
                            </p>
                          </div>
                          <div className="w-px self-stretch bg-navy-100 shrink-0" />
                          <div className="flex items-start gap-3 flex-1 min-w-0">
                            <div className={`w-9 h-9 rounded-xl ${roleConfig[a.refereeRole].bg} flex items-center justify-center shrink-0 mt-0.5`}>
                              <RoleIcon size={14} className={roleConfig[a.refereeRole].color} />
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-600 text-navy-800 truncate">
                                {a.competition?.name || a.notes || 'Match'}
                              </p>
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1">
                                <span className={`text-xs font-600 ${roleConfig[a.refereeRole].color}`}>
                                  {roleConfig[a.refereeRole].label}
                                </span>
                                {a.location && (
                                  <span className="flex items-center gap-1 text-xs text-navy-400">
                                    <MapPin size={10} /> {a.location}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <span className={`shrink-0 inline-flex items-center gap-1 text-xs font-600 px-2 py-0.5 rounded-full ${statusConfig[a.assignmentStatus].bg} ${statusConfig[a.assignmentStatus].color}`}>
                            {statusConfig[a.assignmentStatus].label}
                          </span>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── Ratings Tab ── */}
        {activeTab === 'ratings' && (
          <div className="space-y-6">
            {/* Average scores */}
            {ratings.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {[
                  { label: 'Technique',      value: ratings.reduce((s, r) => s + r.technicalScore, 0) / ratings.length,      icon: Target,    color: 'text-blue-600',    bg: 'bg-blue-50' },
                  { label: 'Impartialité',   value: ratings.reduce((s, r) => s + r.impartialityScore, 0) / ratings.length,   icon: Shield,    color: 'text-green-600',   bg: 'bg-green-50' },
                  { label: 'Communication',  value: ratings.reduce((s, r) => s + r.communicationScore, 0) / ratings.length,  icon: Activity,  color: 'text-purple-600',  bg: 'bg-purple-50' },
                ].map((metric, i) => {
                  const Icon = metric.icon;
                  const pct = (metric.value / 10) * 100;
                  return (
                    <div key={i} className="bg-white rounded-2xl border border-navy-200/60 p-5">
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2">
                          <div className={`w-8 h-8 rounded-lg ${metric.bg} flex items-center justify-center`}>
                            <Icon size={14} className={metric.color} />
                          </div>
                          <p className="text-sm font-600 text-navy-700">{metric.label}</p>
                        </div>
                        <ScoreBadge score={metric.value} />
                      </div>
                      <div className="w-full h-2 bg-navy-100 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-primary-400 to-primary-600 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <p className="text-xs text-navy-400 mt-1.5">{metric.value.toFixed(1)} / 10</p>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Ratings list */}
            <div className="bg-white rounded-2xl border border-navy-200/60 overflow-hidden">
              <div className="px-6 py-4 border-b border-navy-100">
                <h2 className="text-base font-700 text-navy-800">Historique des évaluations</h2>
                <p className="text-xs text-navy-400 mt-0.5">{ratings.length} évaluation{ratings.length !== 1 ? 's' : ''} reçue{ratings.length !== 1 ? 's' : ''}</p>
              </div>
              {ratings.length === 0 ? (
                <div className="px-6 py-16 text-center">
                  <Star size={36} className="text-navy-300 mx-auto mb-3" />
                  <p className="text-sm font-600 text-navy-600">Aucune évaluation disponible</p>
                  <p className="text-xs text-navy-400 mt-1">Les évaluations apparaîtront après vos matchs arbitrés</p>
                </div>
              ) : (
                <div className="divide-y divide-navy-50">
                  {ratings.map(r => (
                    <div key={r.id} className="px-6 py-5">
                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                        <div>
                          <p className="text-sm font-600 text-navy-800">{r.assignment?.notes || 'Match évalué'}</p>
                          <div className="flex items-center gap-3 mt-1">
                            {r.assignment?.match_date && (
                              <span className="flex items-center gap-1 text-xs text-navy-400">
                                <Calendar size={10} /> {formatDate(r.assignment.match_date)}
                              </span>
                            )}
                            {r.assignment?.location && (
                              <span className="flex items-center gap-1 text-xs text-navy-400">
                                <MapPin size={10} /> {r.assignment.location}
                              </span>
                            )}
                          </div>
                        </div>
                        <ScoreBadge score={r.overallScore} />
                      </div>
                      <div className="grid grid-cols-3 gap-3 mt-4">
                        {[
                          { label: 'Technique',     value: r.technicalScore },
                          { label: 'Impartialité',  value: r.impartialityScore },
                          { label: 'Communication', value: r.communicationScore },
                        ].map((s, i) => (
                          <div key={i} className="bg-navy-50 rounded-xl p-3 text-center">
                            <p className="text-lg font-800 text-navy-800">{s.value?.toFixed(1)}</p>
                            <p className="text-xs text-navy-400 mt-0.5">{s.label}</p>
                          </div>
                        ))}
                      </div>
                      {r.comments && (
                        <div className="mt-3 px-3 py-2.5 bg-navy-50 rounded-xl">
                          <p className="text-xs text-navy-600 italic">"{r.comments}"</p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
