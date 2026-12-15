'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Users, Trophy, BookOpen, Bell, Search, RefreshCw, Shield, Star, ChevronDown, ChevronUp, Send, Medal, Target, Dumbbell, Calendar, MapPin, CheckCircle2, Clock, XCircle, TrendingUp, Video, Filter, Eye, UserCheck, BarChart2, Swords } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useCoachGuard } from '@/hooks/useCoachGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

type DashTab = 'roster' | 'competitions' | 'resources' | 'notifications';

interface RosterAthlete {
  id: string;
  athleteId: string;
  name: string;
  licenseNo: string | null;
  club: string | null;
  belt: string | null;
  age: number | null;
  gender: string | null;
  category: string | null;
  weight: string | null;
  status: string | null;
  federalRank: number | null;
  discipline: string | null;
  points: number | null;
}

interface CompetitionReg {
  id: string;
  athleteName: string;
  athleteId: string;
  competitionTitle: string;
  competitionDate: string | null;
  location: string | null;
  discipline: string;
  category: string | null;
  regStatus: string;
  paymentStatus: string | null;
}

interface TrainingDrill {
  id: string;
  title: string;
  discipline: string | null;
  difficulty: string | null;
  duration: number | null;
  description: string | null;
  videoUrl: string | null;
  tags: string[] | null;
  createdAt: string;
}

interface NotifForm {
  subject: string;
  body: string;
  targetAll: boolean;
  targetAthleteIds: string[];
  priority: 'low' | 'normal' | 'high';
}

interface KPIs {
  totalAthletes: number;
  rankedAthletes: number;
  activeRegistrations: number;
  upcomingCompetitions: number;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const ALLOWED_ROLES = ['coach', 'federation', 'maitre', 'club', 'ligue'];

const beltColors: Record<string, string> = {
  blanche: 'bg-gray-100 text-gray-700 border border-gray-300',
  jaune: 'bg-yellow-100 text-yellow-800 border border-yellow-300',
  orange: 'bg-orange-100 text-orange-800 border border-orange-300',
  verte: 'bg-green-100 text-green-800 border border-green-300',
  bleue: 'bg-blue-100 text-blue-800 border border-blue-300',
  rouge: 'bg-red-100 text-red-800 border border-red-300',
  '1dan': 'bg-gray-900 text-white border border-gray-700',
  '2dan': 'bg-gray-900 text-white border border-gray-700',
  '3dan': 'bg-gray-900 text-white border border-gray-700',
  '4dan': 'bg-gray-900 text-white border border-gray-700',
};

const regStatusConfig: Record<string, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  pending: { label: 'En attente', color: 'text-amber-700', bg: 'bg-amber-50', icon: Clock },
  approved: { label: 'Approuvée', color: 'text-green-700', bg: 'bg-green-50', icon: CheckCircle2 },
  rejected: { label: 'Refusée', color: 'text-red-700', bg: 'bg-red-50', icon: XCircle },
  confirmed: { label: 'Confirmée', color: 'text-blue-700', bg: 'bg-blue-50', icon: CheckCircle2 },
  waitlisted: { label: 'Liste attente', color: 'text-purple-700', bg: 'bg-purple-50', icon: Clock },
};

const difficultyConfig: Record<string, { label: string; color: string }> = {
  débutant: { label: 'Débutant', color: 'text-green-600' },
  intermédiaire: { label: 'Intermédiaire', color: 'text-amber-600' },
  avancé: { label: 'Avancé', color: 'text-red-600' },
  élite: { label: 'Élite', color: 'text-purple-600' },
};

const disciplineIcons: Record<string, React.ElementType> = {
  Kyorugi: Swords,
  Poomsae: Star,
  Cassé: Target,
};

function formatDate(d: string | null) {
  if (!d) return '—';
  return new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d));
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function KpiCard({ icon: Icon, label, value, sub, accent }: {
  icon: React.ElementType; label: string; value: number | string; sub?: string; accent: string;
}) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-5 flex items-start gap-4 shadow-sm hover:shadow-md transition-all duration-200">
      <div className={`w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0 ${accent}`}>
        <Icon className="w-5 h-5" />
      </div>
      <div className="min-w-0">
        <p className="text-2xl font-bold text-gray-900 leading-tight tabular-nums">{value}</p>
        <p className="text-sm font-medium text-gray-700 mt-0.5">{label}</p>
        {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

function RankBadge({ rank }: { rank: number | null }) {
  if (!rank) return <span className="text-gray-400 text-xs">—</span>;
  const color = rank === 1 ? 'text-yellow-600 bg-yellow-50' : rank <= 3 ? 'text-orange-600 bg-orange-50' : rank <= 10 ? 'text-blue-600 bg-blue-50' : 'text-gray-600 bg-gray-50';
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold ${color}`}>
      {rank <= 3 && <Medal className="w-3 h-3" />}
      #{rank}
    </span>
  );
}

// ─── Main Component ────────────────────────────────────────────────────────────

export default function CoachManagementDashboard() {
  const { user, profile, loading: authLoading, isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useCoachGuard();
  const supabase = createClient();
  const { toasts, removeToast, success: toastSuccess, error: toastError } = useToast();

  const [activeTab, setActiveTab] = useState<DashTab>('roster');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Data
  const [roster, setRoster] = useState<RosterAthlete[]>([]);
  const [registrations, setRegistrations] = useState<CompetitionReg[]>([]);
  const [drills, setDrills] = useState<TrainingDrill[]>([]);
  const [kpis, setKpis] = useState<KPIs>({ totalAthletes: 0, rankedAthletes: 0, activeRegistrations: 0, upcomingCompetitions: 0 });

  // Filters
  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterBeltFilter, setRosterBeltFilter] = useState('all');
  const [regSearch, setRegSearch] = useState('');
  const [regStatusFilter, setRegStatusFilter] = useState('all');
  const [drillSearch, setDrillSearch] = useState('');
  const [drillDisciplineFilter, setDrillDisciplineFilter] = useState('all');
  const [expandedAthleteId, setExpandedAthleteId] = useState<string | null>(null);

  // Notification form
  const [notifForm, setNotifForm] = useState<NotifForm>({
    subject: '', body: '', targetAll: true, targetAthleteIds: [], priority: 'normal',
  });
  const [sendingNotif, setSendingNotif] = useState(false);
  const [selectedAthletes, setSelectedAthletes] = useState<Set<string>>(new Set());

  const isAllowed = !authLoading && (isSuperAdmin || (profile && ALLOWED_ROLES.includes(profile.role)));

  // ─── Fetchers ────────────────────────────────────────────────────────────────

  const fetchRoster = useCallback(async () => {
    if (!user) return;
    let rosterQuery = supabase
      .from('coach_athlete_roster')
      .select(`id, athlete_id, athlete:athletes(id, name, license_no, club, belt, age, gender, category, weight, status)`)
      .eq('is_active', true);

    if (!isSuperAdmin && profile?.role === 'coach') {
      rosterQuery = rosterQuery.eq('coach_id', user.id);
    }

    const { data: rosterData } = await rosterQuery;
    const athleteIds = (rosterData || []).map((r: any) => r.athlete_id).filter(Boolean);

    // Fetch federal rankings for roster athletes
    let rankMap: Record<string, { rank: number; discipline: string; points: number }> = {};
    if (athleteIds.length > 0) {
      const { data: rankData } = await supabase
        .from('athlete_federal_rankings')
        .select('athlete_id, rank_position, total_points')
        .in('athlete_id', athleteIds)
        .order('rank_position', { ascending: true });

      (rankData || []).forEach((r: any) => {
        if (!rankMap[r.athlete_id]) {
          rankMap[r.athlete_id] = { rank: r.rank_position, discipline: r.discipline, points: r.total_points };
        }
      });
    }

    const mapped: RosterAthlete[] = (rosterData || []).map((r: any) => ({
      id: r.id,
      athleteId: r.athlete_id,
      name: r.athlete?.name ?? '—',
      licenseNo: r.athlete?.license_no ?? null,
      club: r.athlete?.club ?? null,
      belt: r.athlete?.belt ?? null,
      age: r.athlete?.age ?? null,
      gender: r.athlete?.gender ?? null,
      category: r.athlete?.category ?? null,
      weight: r.athlete?.weight ?? null,
      status: r.athlete?.status ?? null,
      federalRank: rankMap[r.athlete_id]?.rank ?? null,
      discipline: rankMap[r.athlete_id]?.discipline ?? null,
      points: rankMap[r.athlete_id]?.points ?? null,
    }));
    setRoster(mapped);
    return mapped;
  }, [user, isSuperAdmin, profile?.role]);

  const fetchRegistrations = useCallback(async () => {
    if (!user) return;
    const athleteIds = roster.map(r => r.athleteId);
    const athleteLicenses = roster.map((a: any) => a.licenseNo).filter(Boolean) as string[];
    if (athleteIds.length === 0) { setRegistrations([]); return; }

    const { data: kyoData } = await supabase
      .from('kyorugi_registrations')
      .select(`id, athlete_id, status:registration_status, payment_status, category:weight_category, competition_id,
        athlete:athletes(name),
        competition:competitions(title:name, date_start, location)`)
      .in('athlete_id', athleteIds)
      .order('created_at', { ascending: false })
      .limit(50);

    const { data: pooData } = await supabase
      .from('poomsae_registrations')
      .select(`id, status:registration_status, payment_status, competition_id,
        athlete_name, athlete_license,
        competition:competitions(title:name, date_start, location)`)
      .in('athlete_license', athleteLicenses)
      .order('created_at', { ascending: false })
      .limit(50);

    const { data: casData } = await supabase
      .from('casse_registrations')
      .select(`id, status:registration_status, payment_status, competition_id,
        athlete_name, athlete_license,
        competition:competitions(title:name, date_start, location)`)
      .in('athlete_license', athleteLicenses)
      .order('created_at', { ascending: false })
      .limit(50);

    const mapReg = (d: any[], discipline: string): CompetitionReg[] =>
      (d || []).map((r: any) => ({
        id: r.id,
        athleteName: r.athlete?.name ?? r.athlete_name ?? '—',
        athleteId: r.athlete_id,
        competitionTitle: r.competition?.title ?? '—',
        competitionDate: r.competition?.date_start ?? null,
        location: r.competition?.location ?? null,
        discipline,
        category: r.category ?? null,
        regStatus: r.status ?? 'pending',
        paymentStatus: r.payment_status ?? null,
      }));

    setRegistrations([
      ...mapReg(kyoData ?? [], 'Kyorugi'),
      ...mapReg(pooData ?? [], 'Poomsae'),
      ...mapReg(casData ?? [], 'Cassé'),
    ].sort((a, b) => (a.competitionDate ?? '').localeCompare(b.competitionDate ?? '')));
  }, [roster, user]);

  const fetchDrills = useCallback(async () => {
    const { data } = await supabase
      .from('training_drills')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(60);
    setDrills((data || []).map((d: any) => ({
      id: d.id,
      title: d.title,
      discipline: d.discipline,
      difficulty: d.difficulty,
      duration: d.duration_minutes ?? d.duration,
      description: d.description,
      videoUrl: d.video_url,
      tags: d.tags,
      createdAt: d.created_at,
    })));
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    await fetchRoster();
    await Promise.all([fetchDrills()]);
    setLoading(false);
  }, [fetchRoster, fetchDrills]);

  useEffect(() => {
    if (!user || authLoading) return;
    loadAll();
  }, [user, authLoading]);

  // Fetch registrations after roster is loaded
  useEffect(() => {
    if (roster.length > 0) fetchRegistrations();
  }, [roster]);

  // Update KPIs
  useEffect(() => {
    const today = new Date().toISOString().split('T')[0];
    setKpis({
      totalAthletes: roster.length,
      rankedAthletes: roster.filter(a => a.federalRank !== null).length,
      activeRegistrations: registrations.filter(r => ['pending', 'approved', 'confirmed'].includes(r.regStatus)).length,
      upcomingCompetitions: [...new Set(registrations.filter(r => r.competitionDate && r.competitionDate >= today).map(r => r.competitionTitle))].length,
    });
  }, [roster, registrations]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadAll();
    await fetchRegistrations();
    setRefreshing(false);
    toastSuccess('Données actualisées');
  };

  // ─── Notification Sender ──────────────────────────────────────────────────────

  const sendNotification = async () => {
    if (!notifForm.subject.trim() || !notifForm.body.trim()) {
      toastError('Sujet et message sont obligatoires');
      return;
    }
    setSendingNotif(true);
    const targets = notifForm.targetAll ? roster.map(a => a.athleteId) : Array.from(selectedAthletes);
    if (targets.length === 0) { toastError('Sélectionnez au moins un athlète'); setSendingNotif(false); return; }

    const rows = targets.map(athleteId => ({
      user_id: athleteId,
      title: notifForm.subject,
      message: notifForm.body,
      type: 'coach_message',
      priority: notifForm.priority,
      is_read: false,
    }));

    const { error } = await supabase.from('notifications').insert(rows);
    if (error) {
      toastError('Erreur envoi notifications');
    } else {
      toastSuccess(`Notification envoyée à ${targets.length} athlète(s)`);
      setNotifForm({ subject: '', body: '', targetAll: true, targetAthleteIds: [], priority: 'normal' });
      setSelectedAthletes(new Set());
    }
    setSendingNotif(false);
  };

  // ─── Filtered Data ────────────────────────────────────────────────────────────

  const filteredRoster = roster
    .filter(a =>
      a.name.toLowerCase().includes(rosterSearch.toLowerCase()) ||
      (a.club ?? '').toLowerCase().includes(rosterSearch.toLowerCase()) ||
      (a.category ?? '').toLowerCase().includes(rosterSearch.toLowerCase())
    )
    .filter(a => rosterBeltFilter === 'all' || a.belt?.toLowerCase() === rosterBeltFilter)
    .sort((a, b) => (a.federalRank ?? 9999) - (b.federalRank ?? 9999));

  const filteredRegs = registrations
    .filter(r =>
      r.athleteName.toLowerCase().includes(regSearch.toLowerCase()) ||
      r.competitionTitle.toLowerCase().includes(regSearch.toLowerCase())
    )
    .filter(r => regStatusFilter === 'all' || r.regStatus === regStatusFilter);

  const filteredDrills = drills
    .filter(d =>
      d.title.toLowerCase().includes(drillSearch.toLowerCase()) ||
      (d.description ?? '').toLowerCase().includes(drillSearch.toLowerCase())
    )
    .filter(d => drillDisciplineFilter === 'all' || d.discipline === drillDisciplineFilter);

  // ─── Guard ────────────────────────────────────────────────────────────────────

  if (authLoading || guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50">
        <TopBar />
        <div className="flex items-center justify-center h-96">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-primary-600" />
        </div>
      </div>
    );
  }

  if (!isAllowed) {
    return (
      <div className="min-h-screen bg-slate-50">
        <TopBar />
        <div className="flex flex-col items-center justify-center h-96 gap-4">
          <Shield className="w-16 h-16 text-gray-300" />
          <p className="text-lg font-semibold text-gray-600">Accès réservé aux coachs</p>
        </div>
      </div>
    );
  }

  const tabs: { id: DashTab; label: string; icon: React.ElementType; count?: number }[] = [
    { id: 'roster', label: 'Roster & Classements', icon: Users, count: kpis.totalAthletes },
    { id: 'competitions', label: 'Inscriptions Compétitions', icon: Trophy, count: kpis.activeRegistrations },
    { id: 'resources', label: 'Ressources Entraînement', icon: BookOpen, count: drills.length },
    { id: 'notifications', label: 'Notifications Athlètes', icon: Bell },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Header */}
        <div className="flex items-start justify-between mb-8 gap-4">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-primary-600 to-primary-800 flex items-center justify-center">
                <UserCheck className="w-5 h-5 text-white" />
              </div>
              <h1 className="text-2xl font-bold text-gray-900">Dashboard Coach</h1>
            </div>
            <p className="text-sm text-gray-500 ml-13">
              Gérez votre équipe, suivez les inscriptions et envoyez des notifications
            </p>
          </div>
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-200 rounded-xl text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors shadow-sm flex-shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <KpiCard icon={Users} label="Athlètes dans l'équipe" value={kpis.totalAthletes} accent="bg-blue-100 text-blue-600" />
          <KpiCard icon={TrendingUp} label="Athlètes classés" value={kpis.rankedAthletes} sub="Classement fédéral" accent="bg-amber-100 text-amber-600" />
          <KpiCard icon={Trophy} label="Inscriptions actives" value={kpis.activeRegistrations} accent="bg-green-100 text-green-600" />
          <KpiCard icon={Calendar} label="Compétitions à venir" value={kpis.upcomingCompetitions} accent="bg-purple-100 text-purple-600" />
        </div>

        {/* Tabs */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="border-b border-gray-100">
            <div className="flex overflow-x-auto">
              {tabs.map((tab) => {
                const TabIcon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center gap-2 px-5 py-4 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
                      isActive
                        ? 'border-primary-600 text-primary-700 bg-primary-50' :'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    <TabIcon className="w-4 h-4" />
                    {tab.label}
                    {tab.count !== undefined && tab.count > 0 && (
                      <span className={`ml-1 px-2 py-0.5 rounded-full text-xs font-semibold ${
                        isActive ? 'bg-primary-100 text-primary-700' : 'bg-gray-100 text-gray-600'
                      }`}>
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-6">
            {loading ? (
              <div className="flex items-center justify-center h-48">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600" />
              </div>
            ) : (
              <>
                {/* ── TAB: ROSTER & CLASSEMENTS ── */}
                {activeTab === 'roster' && (
                  <div>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
                      <div className="flex items-center gap-3 flex-wrap">
                        <div className="relative">
                          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                          <input
                            type="text"
                            placeholder="Rechercher un athlète..."
                            value={rosterSearch}
                            onChange={(e) => setRosterSearch(e.target.value)}
                            className="pl-9 pr-4 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 w-56"
                          />
                        </div>
                        <select
                          value={rosterBeltFilter}
                          onChange={(e) => setRosterBeltFilter(e.target.value)}
                          className="px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                        >
                          <option value="all">Toutes ceintures</option>
                          {['blanche', 'jaune', 'orange', 'verte', 'bleue', 'rouge', '1dan', '2dan', '3dan', '4dan'].map(b => (
                            <option key={b} value={b}>{b.charAt(0).toUpperCase() + b.slice(1)}</option>
                          ))}
                        </select>
                      </div>
                      <p className="text-sm text-gray-500">{filteredRoster.length} athlète(s) — triés par classement</p>
                    </div>

                    {filteredRoster.length === 0 ? (
                      <div className="text-center py-16 text-gray-400">
                        <Users className="w-12 h-12 mx-auto mb-3 opacity-40" />
                        <p className="font-medium">Aucun athlète dans le roster</p>
                        <p className="text-sm mt-1">Ajoutez des athlètes depuis l'Espace Coach</p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {filteredRoster.map((athlete, idx) => {
                          const isExpanded = expandedAthleteId === athlete.athleteId;
                          const beltKey = athlete.belt?.toLowerCase() ?? '';
                          return (
                            <div key={athlete.id} className="border border-gray-100 rounded-xl overflow-hidden hover:border-gray-200 transition-colors">
                              <button
                                onClick={() => setExpandedAthleteId(isExpanded ? null : athlete.athleteId)}
                                className="w-full flex items-center gap-4 px-4 py-3 text-left hover:bg-gray-50 transition-colors"
                              >
                                {/* Rank badge */}
                                <div className="w-8 text-center flex-shrink-0">
                                  {athlete.federalRank ? (
                                    <RankBadge rank={athlete.federalRank} />
                                  ) : (
                                    <span className="text-xs text-gray-300 font-mono">{idx + 1}</span>
                                  )}
                                </div>

                                {/* Avatar */}
                                <div className="w-9 h-9 rounded-full bg-gradient-to-br from-primary-100 to-primary-200 flex items-center justify-center flex-shrink-0">
                                  <span className="text-sm font-bold text-primary-700">
                                    {athlete.name.charAt(0).toUpperCase()}
                                  </span>
                                </div>

                                {/* Info */}
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-semibold text-gray-900 text-sm">{athlete.name}</span>
                                    {athlete.belt && (
                                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${beltColors[beltKey] ?? 'bg-gray-100 text-gray-600'}`}>
                                        {athlete.belt}
                                      </span>
                                    )}
                                    {athlete.status === 'actif' && (
                                      <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-green-50 text-green-700">Actif</span>
                                    )}
                                  </div>
                                  <p className="text-xs text-gray-500 mt-0.5 truncate">
                                    {[athlete.club, athlete.category, athlete.age ? `${athlete.age} ans` : null].filter(Boolean).join(' · ')}
                                  </p>
                                </div>

                                {/* Points */}
                                {athlete.points && (
                                  <div className="hidden sm:flex items-center gap-1 text-xs text-gray-500 flex-shrink-0">
                                    <BarChart2 className="w-3.5 h-3.5" />
                                    <span className="font-semibold text-gray-700">{athlete.points} pts</span>
                                  </div>
                                )}

                                {/* Discipline */}
                                {athlete.discipline && (
                                  <span className="hidden md:block text-xs text-gray-400 flex-shrink-0">{athlete.discipline}</span>
                                )}

                                {isExpanded ? <ChevronUp className="w-4 h-4 text-gray-400 flex-shrink-0" /> : <ChevronDown className="w-4 h-4 text-gray-400 flex-shrink-0" />}
                              </button>

                              {isExpanded && (
                                <div className="px-4 pb-4 pt-1 bg-gray-50 border-t border-gray-100">
                                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                    {[
                                      { label: 'Licence', value: athlete.licenseNo ?? '—' },
                                      { label: 'Genre', value: athlete.gender ?? '—' },
                                      { label: 'Poids', value: athlete.weight ?? '—' },
                                      { label: 'Classement fédéral', value: athlete.federalRank ? `#${athlete.federalRank}` : 'Non classé' },
                                    ].map(({ label, value }) => (
                                      <div key={label} className="bg-white rounded-lg p-3 border border-gray-100">
                                        <p className="text-xs text-gray-400 mb-0.5">{label}</p>
                                        <p className="text-sm font-semibold text-gray-800">{value}</p>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* ── TAB: INSCRIPTIONS COMPÉTITIONS ── */}
                {activeTab === 'competitions' && (
                  <div>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
                      <div className="flex items-center gap-3 flex-wrap">
                        <div className="relative">
                          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                          <input
                            type="text"
                            placeholder="Athlète ou compétition..."
                            value={regSearch}
                            onChange={(e) => setRegSearch(e.target.value)}
                            className="pl-9 pr-4 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 w-56"
                          />
                        </div>
                        <select
                          value={regStatusFilter}
                          onChange={(e) => setRegStatusFilter(e.target.value)}
                          className="px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                        >
                          <option value="all">Tous statuts</option>
                          <option value="pending">En attente</option>
                          <option value="approved">Approuvée</option>
                          <option value="confirmed">Confirmée</option>
                          <option value="rejected">Refusée</option>
                          <option value="waitlisted">Liste attente</option>
                        </select>
                      </div>
                      <p className="text-sm text-gray-500">{filteredRegs.length} inscription(s)</p>
                    </div>

                    {filteredRegs.length === 0 ? (
                      <div className="text-center py-16 text-gray-400">
                        <Trophy className="w-12 h-12 mx-auto mb-3 opacity-40" />
                        <p className="font-medium">Aucune inscription trouvée</p>
                        <p className="text-sm mt-1">Les inscriptions de vos athlètes apparaîtront ici</p>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-gray-100">
                              <th className="text-left py-3 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Athlète</th>
                              <th className="text-left py-3 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Compétition</th>
                              <th className="text-left py-3 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wider hidden sm:table-cell">Discipline</th>
                              <th className="text-left py-3 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wider hidden md:table-cell">Date</th>
                              <th className="text-left py-3 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Statut</th>
                              <th className="text-left py-3 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wider hidden lg:table-cell">Paiement</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-50">
                            {filteredRegs.map((reg) => {
                              const statusCfg = regStatusConfig[reg.regStatus] ?? regStatusConfig['pending'];
                              const StatusIcon = statusCfg.icon;
                              const DisciplineIcon = disciplineIcons[reg.discipline] ?? Trophy;
                              return (
                                <tr key={`${reg.discipline}-${reg.id}`} className="hover:bg-gray-50 transition-colors">
                                  <td className="py-3 px-3">
                                    <div className="flex items-center gap-2">
                                      <div className="w-7 h-7 rounded-full bg-primary-100 flex items-center justify-center flex-shrink-0">
                                        <span className="text-xs font-bold text-primary-700">{reg.athleteName.charAt(0)}</span>
                                      </div>
                                      <span className="font-medium text-gray-900 truncate max-w-[120px]">{reg.athleteName}</span>
                                    </div>
                                  </td>
                                  <td className="py-3 px-3">
                                    <p className="font-medium text-gray-800 truncate max-w-[180px]">{reg.competitionTitle}</p>
                                    {reg.location && (
                                      <p className="text-xs text-gray-400 flex items-center gap-1 mt-0.5">
                                        <MapPin className="w-3 h-3" />{reg.location}
                                      </p>
                                    )}
                                  </td>
                                  <td className="py-3 px-3 hidden sm:table-cell">
                                    <div className="flex items-center gap-1.5">
                                      <DisciplineIcon className="w-3.5 h-3.5 text-gray-400" />
                                      <span className="text-gray-600">{reg.discipline}</span>
                                    </div>
                                    {reg.category && <p className="text-xs text-gray-400 mt-0.5">{reg.category}</p>}
                                  </td>
                                  <td className="py-3 px-3 hidden md:table-cell text-gray-600">{formatDate(reg.competitionDate)}</td>
                                  <td className="py-3 px-3">
                                    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium ${statusCfg.bg} ${statusCfg.color}`}>
                                      <StatusIcon className="w-3 h-3" />
                                      {statusCfg.label}
                                    </span>
                                  </td>
                                  <td className="py-3 px-3 hidden lg:table-cell">
                                    {reg.paymentStatus ? (
                                      <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                                        reg.paymentStatus === 'paid' ? 'bg-green-50 text-green-700' :
                                        reg.paymentStatus === 'pending'? 'bg-amber-50 text-amber-700' : 'bg-gray-50 text-gray-600'
                                      }`}>
                                        {reg.paymentStatus === 'paid' ? 'Payé' : reg.paymentStatus === 'pending' ? 'En attente' : reg.paymentStatus}
                                      </span>
                                    ) : <span className="text-gray-300">—</span>}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {/* ── TAB: RESSOURCES ENTRAÎNEMENT ── */}
                {activeTab === 'resources' && (
                  <div>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
                      <div className="flex items-center gap-3 flex-wrap">
                        <div className="relative">
                          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                          <input
                            type="text"
                            placeholder="Rechercher un exercice..."
                            value={drillSearch}
                            onChange={(e) => setDrillSearch(e.target.value)}
                            className="pl-9 pr-4 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 w-56"
                          />
                        </div>
                        <select
                          value={drillDisciplineFilter}
                          onChange={(e) => setDrillDisciplineFilter(e.target.value)}
                          className="px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                        >
                          <option value="all">Toutes disciplines</option>
                          <option value="Kyorugi">Kyorugi</option>
                          <option value="Poomsae">Poomsae</option>
                          <option value="Cassé">Casse</option>
                          <option value="Physique">Physique</option>
                          <option value="Tactique">Tactique</option>
                        </select>
                      </div>
                      <p className="text-sm text-gray-500">{filteredDrills.length} ressource(s)</p>
                    </div>

                    {filteredDrills.length === 0 ? (
                      <div className="text-center py-16 text-gray-400">
                        <BookOpen className="w-12 h-12 mx-auto mb-3 opacity-40" />
                        <p className="font-medium">Aucune ressource disponible</p>
                        <p className="text-sm mt-1">Les exercices et ressources d'entraînement apparaîtront ici</p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                        {filteredDrills.map((drill) => {
                          const diffCfg = difficultyConfig[drill.difficulty?.toLowerCase() ?? ''];
                          const DrillIcon = disciplineIcons[drill.discipline ?? ''] ?? Dumbbell;
                          return (
                            <div key={drill.id} className="border border-gray-100 rounded-xl p-4 hover:border-primary-200 hover:shadow-sm transition-all duration-200 bg-white">
                              <div className="flex items-start justify-between gap-2 mb-3">
                                <div className="flex items-center gap-2">
                                  <div className="w-8 h-8 rounded-lg bg-primary-50 flex items-center justify-center flex-shrink-0">
                                    <DrillIcon className="w-4 h-4 text-primary-600" />
                                  </div>
                                  <div>
                                    <p className="font-semibold text-gray-900 text-sm leading-tight">{drill.title}</p>
                                    {drill.discipline && (
                                      <p className="text-xs text-gray-400 mt-0.5">{drill.discipline}</p>
                                    )}
                                  </div>
                                </div>
                                {drill.videoUrl && (
                                  <a
                                    href={drill.videoUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="flex-shrink-0 p-1.5 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100 transition-colors"
                                    title="Voir la vidéo"
                                  >
                                    <Video className="w-3.5 h-3.5" />
                                  </a>
                                )}
                              </div>

                              {drill.description && (
                                <p className="text-xs text-gray-500 mb-3 line-clamp-2">{drill.description}</p>
                              )}

                              <div className="flex items-center gap-2 flex-wrap">
                                {diffCfg && (
                                  <span className={`text-xs font-medium ${diffCfg.color}`}>{diffCfg.label}</span>
                                )}
                                {drill.duration && (
                                  <span className="flex items-center gap-1 text-xs text-gray-400">
                                    <Clock className="w-3 h-3" />{drill.duration} min
                                  </span>
                                )}
                                {(drill.tags ?? []).slice(0, 2).map(tag => (
                                  <span key={tag} className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-500 text-xs">{tag}</span>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* ── TAB: NOTIFICATIONS ATHLÈTES ── */}
                {activeTab === 'notifications' && (
                  <div className="max-w-2xl">
                    <div className="mb-6">
                      <h3 className="text-base font-semibold text-gray-900 mb-1">Envoyer une notification</h3>
                      <p className="text-sm text-gray-500">Envoyez un message à tout ou partie de vos athlètes</p>
                    </div>

                    {/* Target selection */}
                    <div className="mb-5">
                      <label className="block text-sm font-medium text-gray-700 mb-2">Destinataires</label>
                      <div className="flex gap-3 mb-3">
                        <button
                          onClick={() => setNotifForm(f => ({ ...f, targetAll: true }))}
                          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium border transition-colors ${
                            notifForm.targetAll ? 'bg-primary-50 border-primary-300 text-primary-700' : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
                          }`}
                        >
                          <Users className="w-4 h-4" />
                          Tous les athlètes ({roster.length})
                        </button>
                        <button
                          onClick={() => setNotifForm(f => ({ ...f, targetAll: false }))}
                          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium border transition-colors ${
                            !notifForm.targetAll ? 'bg-primary-50 border-primary-300 text-primary-700' : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
                          }`}
                        >
                          <Filter className="w-4 h-4" />
                          Sélection manuelle
                        </button>
                      </div>

                      {!notifForm.targetAll && (
                        <div className="border border-gray-200 rounded-xl p-3 max-h-48 overflow-y-auto space-y-1">
                          {roster.length === 0 ? (
                            <p className="text-sm text-gray-400 text-center py-4">Aucun athlète dans le roster</p>
                          ) : roster.map(a => (
                            <label key={a.athleteId} className="flex items-center gap-3 px-2 py-1.5 rounded-lg hover:bg-gray-50 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={selectedAthletes.has(a.athleteId)}
                                onChange={(e) => {
                                  const next = new Set(selectedAthletes);
                                  e.target.checked ? next.add(a.athleteId) : next.delete(a.athleteId);
                                  setSelectedAthletes(next);
                                }}
                                className="rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                              />
                              <div className="w-6 h-6 rounded-full bg-primary-100 flex items-center justify-center flex-shrink-0">
                                <span className="text-xs font-bold text-primary-700">{a.name.charAt(0)}</span>
                              </div>
                              <span className="text-sm text-gray-700">{a.name}</span>
                              {a.belt && <span className="text-xs text-gray-400">{a.belt}</span>}
                            </label>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Priority */}
                    <div className="mb-4">
                      <label className="block text-sm font-medium text-gray-700 mb-2">Priorité</label>
                      <div className="flex gap-2">
                        {(['low', 'normal', 'high'] as const).map(p => (
                          <button
                            key={p}
                            onClick={() => setNotifForm(f => ({ ...f, priority: p }))}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                              notifForm.priority === p
                                ? p === 'high' ? 'bg-red-50 border-red-300 text-red-700'
                                  : p === 'normal'? 'bg-blue-50 border-blue-300 text-blue-700' :'bg-gray-100 border-gray-300 text-gray-700' :'bg-white border-gray-200 text-gray-500 hover:bg-gray-50'
                            }`}
                          >
                            {p === 'low' ? 'Basse' : p === 'normal' ? 'Normale' : 'Haute'}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Subject */}
                    <div className="mb-4">
                      <label className="block text-sm font-medium text-gray-700 mb-1.5">Sujet *</label>
                      <input
                        type="text"
                        placeholder="Ex: Entraînement annulé — Vendredi 15h"
                        value={notifForm.subject}
                        onChange={(e) => setNotifForm(f => ({ ...f, subject: e.target.value }))}
                        className="w-full px-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                      />
                    </div>

                    {/* Body */}
                    <div className="mb-5">
                      <label className="block text-sm font-medium text-gray-700 mb-1.5">Message *</label>
                      <textarea
                        rows={5}
                        placeholder="Rédigez votre message ici..."
                        value={notifForm.body}
                        onChange={(e) => setNotifForm(f => ({ ...f, body: e.target.value }))}
                        className="w-full px-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none"
                      />
                      <p className="text-xs text-gray-400 mt-1">{notifForm.body.length} caractères</p>
                    </div>

                    {/* Preview */}
                    {(notifForm.subject || notifForm.body) && (
                      <div className="mb-5 p-4 bg-gray-50 rounded-xl border border-gray-200">
                        <div className="flex items-center gap-2 mb-2">
                          <Eye className="w-4 h-4 text-gray-400" />
                          <span className="text-xs font-medium text-gray-500 uppercase tracking-wider">Aperçu</span>
                        </div>
                        <p className="font-semibold text-gray-800 text-sm">{notifForm.subject || '—'}</p>
                        <p className="text-sm text-gray-600 mt-1 whitespace-pre-wrap">{notifForm.body || '—'}</p>
                        <p className="text-xs text-gray-400 mt-2">
                          Envoi à : {notifForm.targetAll ? `tous les athlètes (${roster.length})` : `${selectedAthletes.size} athlète(s) sélectionné(s)`}
                        </p>
                      </div>
                    )}

                    <button
                      onClick={sendNotification}
                      disabled={sendingNotif || !notifForm.subject.trim() || !notifForm.body.trim()}
                      className="flex items-center gap-2 px-6 py-3 bg-primary-600 text-white rounded-xl text-sm font-semibold hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm"
                    >
                      {sendingNotif ? (
                        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                      {sendingNotif ? 'Envoi en cours...' : 'Envoyer la notification'}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
