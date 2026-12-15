'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Users, Trophy, Calendar, BarChart2, Search, RefreshCw, Clock, CheckCircle2, XCircle, Activity, Swords, Star, Target, MapPin, ChevronDown, ChevronUp, Shield, AlertCircle, Award, Building2, TrendingUp, Filter, Eye, UserCheck, Hourglass, ArrowUpRight, ChevronRight, Layers } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useClubGuard } from '@/hooks/useClubGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import Link from '@/lib/next-compat/link';
import Icon from '@/components/ui/AppIcon';



// ─── Types ────────────────────────────────────────────────────────────────────

interface ClubAthlete {
  id: string;
  name: string;
  licenseNo: string | null;
  belt: string | null;
  age: number | null;
  gender: string | null;
  category: string | null;
  weight: string | null;
  status: string | null;
  registrations: AthleteReg[];
}

interface AthleteReg {
  id: string;
  competitionTitle: string;
  discipline: string | null;
  competitionDate: string | null;
  location: string | null;
  regStatus: string;
  paymentStatus: string | null;
  category: string | null;
}

interface UpcomingComp {
  id: string;
  title: string;
  discipline: string | null;
  dateStart: string | null;
  dateEnd: string | null;
  location: string | null;
  status: string;
  enrolledCount: number;
}

interface ClubStats {
  totalAthletes: number;
  activeRegistrations: number;
  approvedRegistrations: number;
  pendingRegistrations: number;
  rejectedRegistrations: number;
  upcomingCompetitions: number;
  totalMedals: number;
  disciplineBreakdown: { discipline: string; count: number }[];
}

type TabKey = 'athletes' | 'pipeline' | 'calendar' | 'stats';

// ─── Config ───────────────────────────────────────────────────────────────────

const ALLOWED_ROLES = ['club', 'coach', 'federation', 'ligue', 'maitre'];

const regStatusConfig: Record<string, { label: string; color: string; bg: string; icon: React.ComponentType<React.SVGProps<SVGSVGElement>> }> = {
  pending:    { label: 'En attente',    color: 'text-amber-700',  bg: 'bg-amber-50 border-amber-200',  icon: Clock },
  approved:   { label: 'Approuvée',     color: 'text-green-700',  bg: 'bg-green-50 border-green-200',  icon: CheckCircle2 },
  rejected:   { label: 'Refusée',       color: 'text-red-700',    bg: 'bg-red-50 border-red-200',      icon: XCircle },
  confirmed:  { label: 'Confirmée',     color: 'text-blue-700',   bg: 'bg-blue-50 border-blue-200',    icon: CheckCircle2 },
  waitlisted: { label: 'Liste attente', color: 'text-purple-700', bg: 'bg-purple-50 border-purple-200', icon: Hourglass },
};

const disciplineConfig: Record<string, { label: string; color: string; bg: string; icon: React.ComponentType<React.SVGProps<SVGSVGElement>> }> = {
  kyorugi: { label: 'Kyorugi', color: 'text-blue-700',   bg: 'bg-blue-50',   icon: Swords },
  poomsae: { label: 'Poomsae', color: 'text-violet-700', bg: 'bg-violet-50', icon: Star },
  casse:   { label: 'Casse',   color: 'text-orange-700', bg: 'bg-orange-50', icon: Target },
  Kyorugi: { label: 'Kyorugi', color: 'text-blue-700',   bg: 'bg-blue-50',   icon: Swords },
  Poomsae: { label: 'Poomsae', color: 'text-violet-700', bg: 'bg-violet-50', icon: Star },
  Casse:   { label: 'Casse',   color: 'text-orange-700', bg: 'bg-orange-50', icon: Target },
};

const compStatusConfig: Record<string, { label: string; color: string; bg: string }> = {
  brouillon: { label: 'Brouillon', color: 'text-gray-600',  bg: 'bg-gray-100'  },
  publié:    { label: 'Publié',    color: 'text-green-700', bg: 'bg-green-100' },
  en_cours:  { label: 'En cours',  color: 'text-blue-700',  bg: 'bg-blue-100'  },
  terminé:   { label: 'Terminé',   color: 'text-slate-600', bg: 'bg-slate-100' },
  annulé:    { label: 'Annulé',    color: 'text-red-700',   bg: 'bg-red-100'   },
  open:      { label: 'Ouvert',    color: 'text-green-700', bg: 'bg-green-100' },
  closed:    { label: 'Fermé',     color: 'text-slate-600', bg: 'bg-slate-100' },
  draft:     { label: 'Brouillon', color: 'text-gray-600',  bg: 'bg-gray-100'  },
};

function formatDate(d: string | null) {
  if (!d) return '—';
  return new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d));
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function KpiCard({ icon: IconComp, label, value, sub, colorClass, accentClass }: {
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  label: string; value: number | string; sub?: string;
  colorClass: string; accentClass?: string;
}) {
  return (
    <div className={`bg-white rounded-2xl border border-gray-100 p-5 flex items-start gap-4 shadow-sm hover:shadow-md transition-all duration-200 ${accentClass ? `border-l-4 ${accentClass}` : ''}`}>
      <div className={`w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0 ${colorClass}`}>
        <IconComp className="w-6 h-6" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-2xl font-bold text-gray-900 leading-tight">{value}</p>
        <p className="text-sm font-semibold text-gray-700 mt-0.5">{label}</p>
        {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

function RegStatusBadge({ status }: { status: string }) {
  const cfg = regStatusConfig[status] ?? { label: status, color: 'text-gray-600', bg: 'bg-gray-50 border-gray-200', icon: AlertCircle };
  const IconComp = cfg.icon as React.ComponentType<React.SVGProps<SVGSVGElement>>;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${cfg.bg} ${cfg.color}`}>
      <IconComp className="w-3 h-3" />
      {cfg.label}
    </span>
  );
}

function DisciplineBadge({ discipline }: { discipline: string | null }) {
  if (!discipline) return <span className="text-gray-400 text-xs">—</span>;
  const cfg = disciplineConfig[discipline] ?? { label: discipline, color: 'text-gray-600', bg: 'bg-gray-50', icon: Activity };
  const IconComp = cfg.icon as React.ComponentType<React.SVGProps<SVGSVGElement>>;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${cfg.bg} ${cfg.color}`}>
      <IconComp className="w-3 h-3" />
      {cfg.label}
    </span>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function ClubManagerPersonalDashboardPage() {
  const { user, profile, loading: authLoading, isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useClubGuard();
  const supabase = createClient();
  const { toasts, removeToast } = useToast();

  const [activeTab, setActiveTab] = useState<TabKey>('athletes');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [athletes, setAthletes] = useState<ClubAthlete[]>([]);
  const [competitions, setCompetitions] = useState<UpcomingComp[]>([]);
  const [stats, setStats] = useState<ClubStats>({
    totalAthletes: 0, activeRegistrations: 0, approvedRegistrations: 0,
    pendingRegistrations: 0, rejectedRegistrations: 0, upcomingCompetitions: 0,
    totalMedals: 0, disciplineBreakdown: [],
  });

  const [athleteSearch, setAthleteSearch] = useState('');
  const [regStatusFilter, setRegStatusFilter] = useState<string>('all');
  const [compSearch, setCompSearch] = useState('');
  const [expandedAthleteId, setExpandedAthleteId] = useState<string | null>(null);

  const isAllowed = !authLoading && (isSuperAdmin || (profile && ALLOWED_ROLES.includes(profile.role)));

  // ─── Fetch ────────────────────────────────────────────────────────────────

  const fetchData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      // Fetch athletes for this club
      let athleteQuery = supabase
        .from('athletes')
        .select('id, name, license_no, belt, age, gender, category, weight, status, club_id')
        .order('name', { ascending: true });

      if (!isSuperAdmin && profile?.clubId) {
        athleteQuery = athleteQuery.eq('club_id', profile.clubId);
      }

      const { data: athleteData } = await athleteQuery;
      const athleteIds: string[] = (athleteData ?? []).map((a: any) => a.id).filter(Boolean);

      // Fetch registrations for these athletes
      let regsData: any[] = [];
      if (athleteIds.length > 0) {
        const { data: rd } = await supabase
          .from('athlete_competition_entries')
          .select(`id, athlete_id, registration_status:entry_status, payment_status, category,
            competition:competitions(id, title:name, comp_type, date_start, date_end, location, status)`)
          .in('athlete_id', athleteIds)
          .order('created_at', { ascending: false });
        regsData = rd ?? [];
      }

      // Build club athletes with their registrations
      const clubAthletes: ClubAthlete[] = (athleteData ?? []).map((a: any) => {
        const athRegs = regsData
          .filter((reg: any) => reg.athlete_id === a.id)
          .map((reg: any) => {
            const comp = Array.isArray(reg.competition) ? reg.competition[0] : reg.competition;
            return {
              id: reg.id,
              competitionTitle: comp?.title ?? '—',
              discipline: comp?.comp_type ?? null,
              competitionDate: comp?.date_start ?? null,
              location: comp?.location ?? null,
              regStatus: reg.registration_status ?? 'pending',
              paymentStatus: reg.payment_status ?? null,
              category: reg.category ?? null,
            } as AthleteReg;
          });

        return {
          id: a.id,
          name: a.name ?? 'Athlète inconnu',
          licenseNo: a.license_no ?? null,
          belt: a.belt ?? null,
          age: a.age ?? null,
          gender: a.gender ?? null,
          category: a.category ?? null,
          weight: a.weight ?? null,
          status: a.status ?? null,
          registrations: athRegs,
        };
      });

      setAthletes(clubAthletes);

      // Fetch upcoming competitions
      const today = new Date().toISOString().split('T')[0];
      const { data: compData } = await supabase
        .from('competitions')
        .select('id, title:name, comp_type, date_start, date_end, location, status')
        .gte('date_start', today)
        .in('status', ['à venir', 'en cours'])
        .order('date_start', { ascending: true })
        .limit(20);

      const upcomingComps: UpcomingComp[] = (compData ?? []).map((c: any) => {
        const enrolled = regsData.filter((r: any) => {
          const comp = Array.isArray(r.competition) ? r.competition[0] : r.competition;
          return comp?.id === c.id;
        }).length;
        return {
          id: c.id,
          title: c.title,
          discipline: c.comp_type ?? null,
          dateStart: c.date_start ?? null,
          dateEnd: c.date_end ?? null,
          location: c.location ?? null,
          status: c.status ?? 'brouillon',
          enrolledCount: enrolled,
        };
      });

      setCompetitions(upcomingComps);

      // Compute stats
      const allRegs = clubAthletes.flatMap(a => a.registrations);
      const approved = allRegs.filter(r => r.regStatus === 'approved' || r.regStatus === 'confirmed').length;
      const pending = allRegs.filter(r => r.regStatus === 'pending').length;
      const rejected = allRegs.filter(r => r.regStatus === 'rejected').length;

      const discMap: Record<string, number> = {};
      allRegs.forEach(r => {
        if (r.discipline) discMap[r.discipline] = (discMap[r.discipline] ?? 0) + 1;
      });

      setStats({
        totalAthletes: clubAthletes.length,
        activeRegistrations: allRegs.length,
        approvedRegistrations: approved,
        pendingRegistrations: pending,
        rejectedRegistrations: rejected,
        upcomingCompetitions: upcomingComps.length,
        totalMedals: 0,
        disciplineBreakdown: Object.entries(discMap).map(([discipline, count]) => ({ discipline, count })),
      });
    } catch {
      // silent
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user, profile, isSuperAdmin, supabase]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleRefresh = () => { setRefreshing(true); fetchData(); };

  // ─── Derived ──────────────────────────────────────────────────────────────

  const filteredAthletes = athletes.filter(a =>
    a.name.toLowerCase().includes(athleteSearch.toLowerCase()) ||
    (a.licenseNo ?? '').toLowerCase().includes(athleteSearch.toLowerCase())
  );

  const allRegs = athletes.flatMap(a =>
    a.registrations.map(r => ({ ...r, athleteName: a.name, athleteId: a.id }))
  );

  const filteredRegs = allRegs.filter(r => {
    const matchStatus = regStatusFilter === 'all' || r.regStatus === regStatusFilter;
    const matchSearch = r.athleteName.toLowerCase().includes(athleteSearch.toLowerCase()) ||
      r.competitionTitle.toLowerCase().includes(athleteSearch.toLowerCase());
    return matchStatus && matchSearch;
  });

  const filteredComps = competitions.filter(c =>
    c.title.toLowerCase().includes(compSearch.toLowerCase()) ||
    (c.location ?? '').toLowerCase().includes(compSearch.toLowerCase())
  );

  // ─── Loading / Auth ───────────────────────────────────────────────────────

  if (authLoading || guardLoading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <TopBar />
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="w-10 h-10 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  if (!isAllowed) {
    return (
      <div className="min-h-screen bg-gray-50">
        <TopBar />
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
          <Shield className="w-12 h-12 text-gray-300" />
          <p className="text-gray-500 font-medium">Accès réservé aux gestionnaires de club</p>
          <Link href="/home-dashboard" className="text-primary-600 text-sm hover:underline">Retour au tableau de bord</Link>
        </div>
      </div>
    );
  }

  const tabs: { key: TabKey; label: string; icon: React.ComponentType<React.SVGProps<SVGSVGElement>>; count?: number }[] = [
    { key: 'athletes',  label: 'Athlètes Inscrits', icon: Users,       count: stats.totalAthletes },
    { key: 'pipeline',  label: 'Pipeline Inscriptions', icon: Layers,  count: stats.activeRegistrations },
    { key: 'calendar',  label: 'Calendrier Équipe',  icon: Calendar,   count: stats.upcomingCompetitions },
    { key: 'stats',     label: 'Statistiques Club',  icon: BarChart2 },
  ];

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <div className="w-10 h-10 rounded-xl bg-primary-600 flex items-center justify-center">
                <Building2 className="w-5 h-5 text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-gray-900">Tableau de Bord Gestionnaire</h1>
                <p className="text-sm text-gray-500">
                  {profile?.clubId ? `Club · Saison en cours` : 'Vue globale'}
                </p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={handleRefresh}
              disabled={refreshing}
              className="flex items-center gap-2 px-4 py-2 rounded-xl border border-gray-200 bg-white text-gray-600 text-sm font-medium hover:bg-gray-50 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              Actualiser
            </button>
            <Link
              href="/club-competition-registration"
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-600 text-white text-sm font-semibold hover:bg-primary-700 transition-colors"
            >
              <Trophy className="w-4 h-4" />
              Inscrire à une compétition
            </Link>
          </div>
        </div>

        {/* KPI Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <KpiCard icon={Users}       label="Athlètes du club"      value={stats.totalAthletes}          sub="Effectif total"            colorClass="bg-blue-100 text-blue-600"    accentClass="border-blue-500" />
          <KpiCard icon={CheckCircle2} label="Inscriptions approuvées" value={stats.approvedRegistrations} sub="Validées par la fédération" colorClass="bg-green-100 text-green-600"   accentClass="border-green-500" />
          <KpiCard icon={Clock}       label="En attente"             value={stats.pendingRegistrations}   sub="À traiter"                 colorClass="bg-amber-100 text-amber-600"   accentClass="border-amber-500" />
          <KpiCard icon={Calendar}    label="Compétitions à venir"   value={stats.upcomingCompetitions}   sub="Prochainement"             colorClass="bg-purple-100 text-purple-600" accentClass="border-purple-500" />
        </div>

        {/* Registration Pipeline Summary */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 mb-8">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-gray-700 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-primary-500" />
              Pipeline d'inscription — Vue synthétique
            </h2>
            <span className="text-xs text-gray-400">{stats.activeRegistrations} inscription{stats.activeRegistrations !== 1 ? 's' : ''} au total</span>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            {[
              { label: 'Approuvées',    value: stats.approvedRegistrations,  color: 'bg-green-500',  pct: stats.activeRegistrations ? Math.round(stats.approvedRegistrations / stats.activeRegistrations * 100) : 0 },
              { label: 'En attente',    value: stats.pendingRegistrations,   color: 'bg-amber-400',  pct: stats.activeRegistrations ? Math.round(stats.pendingRegistrations / stats.activeRegistrations * 100) : 0 },
              { label: 'Refusées',      value: stats.rejectedRegistrations,  color: 'bg-red-400',    pct: stats.activeRegistrations ? Math.round(stats.rejectedRegistrations / stats.activeRegistrations * 100) : 0 },
            ].map(item => (
              <div key={item.label} className="flex-1 bg-gray-50 rounded-xl p-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-medium text-gray-600">{item.label}</span>
                  <span className="text-lg font-bold text-gray-900">{item.value}</span>
                </div>
                <div className="h-2 bg-gray-200 rounded-full overflow-hidden">
                  <div className={`h-full rounded-full ${item.color} transition-all duration-500`} style={{ width: `${item.pct}%` }} />
                </div>
                <p className="text-xs text-gray-400 mt-1">{item.pct}% du total</p>
              </div>
            ))}
          </div>
        </div>

        {/* Tabs */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="border-b border-gray-100">
            <div className="flex overflow-x-auto">
              {tabs.map(tab => {
                const TabIcon = tab.icon;
                return (
                  <button
                    key={tab.key}
                    onClick={() => setActiveTab(tab.key)}
                    className={`flex items-center gap-2 px-5 py-4 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
                      activeTab === tab.key
                        ? 'border-primary-500 text-primary-600 bg-primary-50/40' :'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    <TabIcon className="w-4 h-4" />
                    {tab.label}
                    {tab.count !== undefined && (
                      <span className={`px-1.5 py-0.5 rounded-full text-xs font-semibold ${
                        activeTab === tab.key ? 'bg-primary-100 text-primary-700' : 'bg-gray-100 text-gray-600'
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

            {/* ── Tab: Athlètes Inscrits ── */}
            {activeTab === 'athletes' && (
              <div>
                <div className="flex flex-col sm:flex-row gap-3 mb-5">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                      type="text"
                      placeholder="Rechercher un athlète ou numéro de licence…"
                      value={athleteSearch}
                      onChange={e => setAthleteSearch(e.target.value)}
                      className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                    />
                  </div>
                  <Link
                    href="/athlete-registration"
                    className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary-50 border border-primary-200 text-primary-700 text-sm font-medium hover:bg-primary-100 transition-colors"
                  >
                    <UserCheck className="w-4 h-4" />
                    Inscrire un athlète
                  </Link>
                </div>

                {loading ? (
                  <div className="flex items-center justify-center py-16">
                    <div className="w-8 h-8 border-2 border-primary-400 border-t-transparent rounded-full animate-spin" />
                  </div>
                ) : filteredAthletes.length === 0 ? (
                  <div className="text-center py-16">
                    <Users className="w-12 h-12 text-gray-200 mx-auto mb-3" />
                    <p className="text-gray-500 font-medium">Aucun athlète trouvé</p>
                    <p className="text-gray-400 text-sm mt-1">Les athlètes affiliés à votre club apparaîtront ici</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {filteredAthletes.map(athlete => (
                      <div key={athlete.id} className="border border-gray-100 rounded-xl overflow-hidden">
                        <div
                          className="flex items-center gap-4 p-4 cursor-pointer hover:bg-gray-50 transition-colors"
                          onClick={() => setExpandedAthleteId(expandedAthleteId === athlete.id ? null : athlete.id)}
                        >
                          <div className="w-9 h-9 rounded-full bg-primary-100 flex items-center justify-center flex-shrink-0">
                            <span className="text-sm font-bold text-primary-700">{athlete.name.charAt(0).toUpperCase()}</span>
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-semibold text-gray-900 text-sm">{athlete.name}</p>
                              {athlete.belt && (
                                <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-600 border border-gray-200">
                                  {athlete.belt}
                                </span>
                              )}
                              {athlete.gender && (
                                <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-blue-50 text-blue-600">
                                  {athlete.gender}
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-gray-400">
                              {athlete.licenseNo && <span>Licence: {athlete.licenseNo}</span>}
                              {athlete.age && <span>{athlete.age} ans</span>}
                              {athlete.category && <span>{athlete.category}</span>}
                              {athlete.weight && <span>{athlete.weight} kg</span>}
                            </div>
                          </div>
                          <div className="flex items-center gap-3 flex-shrink-0">
                            <span className="text-xs text-gray-400 hidden sm:block">
                              {athlete.registrations.length} inscription{athlete.registrations.length !== 1 ? 's' : ''}
                            </span>
                            {expandedAthleteId === athlete.id
                              ? <ChevronUp className="w-4 h-4 text-gray-400" />
                              : <ChevronDown className="w-4 h-4 text-gray-400" />
                            }
                          </div>
                        </div>

                        {expandedAthleteId === athlete.id && (
                          <div className="border-t border-gray-100 bg-gray-50/60 px-4 py-3">
                            {athlete.registrations.length === 0 ? (
                              <p className="text-xs text-gray-400 py-2">Aucune inscription en compétition</p>
                            ) : (
                              <div className="space-y-2">
                                {athlete.registrations.map(reg => (
                                  <div key={reg.id} className="flex flex-wrap items-center gap-3 bg-white rounded-lg px-3 py-2.5 border border-gray-100">
                                    <div className="flex-1 min-w-0">
                                      <p className="text-sm font-medium text-gray-800 truncate">{reg.competitionTitle}</p>
                                      <div className="flex flex-wrap items-center gap-2 mt-0.5">
                                        {reg.competitionDate && (
                                          <span className="text-xs text-gray-400 flex items-center gap-1">
                                            <Calendar className="w-3 h-3" />
                                            {formatDate(reg.competitionDate)}
                                          </span>
                                        )}
                                        {reg.location && (
                                          <span className="text-xs text-gray-400 flex items-center gap-1">
                                            <MapPin className="w-3 h-3" />
                                            {reg.location}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-2 flex-shrink-0">
                                      <DisciplineBadge discipline={reg.discipline} />
                                      <RegStatusBadge status={reg.regStatus} />
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ── Tab: Pipeline Inscriptions ── */}
            {activeTab === 'pipeline' && (
              <div>
                <div className="flex flex-col sm:flex-row gap-3 mb-5">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                      type="text"
                      placeholder="Rechercher athlète ou compétition…"
                      value={athleteSearch}
                      onChange={e => setAthleteSearch(e.target.value)}
                      className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <Filter className="w-4 h-4 text-gray-400 flex-shrink-0" />
                    <select
                      value={regStatusFilter}
                      onChange={e => setRegStatusFilter(e.target.value)}
                      className="px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                    >
                      <option value="all">Tous les statuts</option>
                      <option value="pending">En attente</option>
                      <option value="approved">Approuvées</option>
                      <option value="confirmed">Confirmées</option>
                      <option value="rejected">Refusées</option>
                      <option value="waitlisted">Liste d'attente</option>
                    </select>
                  </div>
                </div>

                {loading ? (
                  <div className="flex items-center justify-center py-16">
                    <div className="w-8 h-8 border-2 border-primary-400 border-t-transparent rounded-full animate-spin" />
                  </div>
                ) : filteredRegs.length === 0 ? (
                  <div className="text-center py-16">
                    <Layers className="w-12 h-12 text-gray-200 mx-auto mb-3" />
                    <p className="text-gray-500 font-medium">Aucune inscription trouvée</p>
                    <p className="text-gray-400 text-sm mt-1">Modifiez vos filtres ou inscrivez des athlètes à des compétitions</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-gray-100">
                          <th className="text-left py-3 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Athlète</th>
                          <th className="text-left py-3 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Compétition</th>
                          <th className="text-left py-3 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wide hidden sm:table-cell">Discipline</th>
                          <th className="text-left py-3 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wide hidden md:table-cell">Date</th>
                          <th className="text-left py-3 px-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Statut</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50">
                        {filteredRegs.map(reg => (
                          <tr key={reg.id} className="hover:bg-gray-50/60 transition-colors">
                            <td className="py-3 px-3">
                              <div className="flex items-center gap-2">
                                <div className="w-7 h-7 rounded-full bg-primary-100 flex items-center justify-center flex-shrink-0">
                                  <span className="text-xs font-bold text-primary-700">{reg.athleteName.charAt(0).toUpperCase()}</span>
                                </div>
                                <span className="font-medium text-gray-800 truncate max-w-[120px]">{reg.athleteName}</span>
                              </div>
                            </td>
                            <td className="py-3 px-3">
                              <p className="font-medium text-gray-800 truncate max-w-[160px]">{reg.competitionTitle}</p>
                              {reg.location && <p className="text-xs text-gray-400 flex items-center gap-1 mt-0.5"><MapPin className="w-3 h-3" />{reg.location}</p>}
                            </td>
                            <td className="py-3 px-3 hidden sm:table-cell">
                              <DisciplineBadge discipline={reg.discipline} />
                            </td>
                            <td className="py-3 px-3 hidden md:table-cell text-gray-500 text-xs">
                              {formatDate(reg.competitionDate)}
                            </td>
                            <td className="py-3 px-3">
                              <RegStatusBadge status={reg.regStatus} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* ── Tab: Calendrier Équipe ── */}
            {activeTab === 'calendar' && (
              <div>
                <div className="flex flex-col sm:flex-row gap-3 mb-5">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                      type="text"
                      placeholder="Rechercher une compétition ou lieu…"
                      value={compSearch}
                      onChange={e => setCompSearch(e.target.value)}
                      className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300"
                    />
                  </div>
                  <Link
                    href="/competition-interactive-calendar"
                    className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-gray-200 bg-white text-gray-600 text-sm font-medium hover:bg-gray-50 transition-colors"
                  >
                    <Eye className="w-4 h-4" />
                    Calendrier complet
                  </Link>
                </div>

                {loading ? (
                  <div className="flex items-center justify-center py-16">
                    <div className="w-8 h-8 border-2 border-primary-400 border-t-transparent rounded-full animate-spin" />
                  </div>
                ) : filteredComps.length === 0 ? (
                  <div className="text-center py-16">
                    <Calendar className="w-12 h-12 text-gray-200 mx-auto mb-3" />
                    <p className="text-gray-500 font-medium">Aucune compétition à venir</p>
                    <p className="text-gray-400 text-sm mt-1">Les prochaines compétitions ouvertes apparaîtront ici</p>
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {filteredComps.map(comp => {
                      const sc = compStatusConfig[comp.status] ?? { label: comp.status, color: 'text-gray-600', bg: 'bg-gray-100' };
                      return (
                        <div key={comp.id} className="bg-white border border-gray-100 rounded-xl p-4 hover:shadow-md transition-all duration-200 group">
                          <div className="flex items-start justify-between gap-2 mb-3">
                            <div className="flex-1 min-w-0">
                              <p className="font-semibold text-gray-900 text-sm leading-tight truncate">{comp.title}</p>
                              <span className={`inline-block mt-1 px-2 py-0.5 rounded-full text-xs font-medium ${sc.bg} ${sc.color}`}>
                                {sc.label}
                              </span>
                            </div>
                            <DisciplineBadge discipline={comp.discipline} />
                          </div>

                          <div className="space-y-1.5 text-xs text-gray-500">
                            {comp.dateStart && (
                              <div className="flex items-center gap-2">
                                <Calendar className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                                <span>{formatDate(comp.dateStart)}{comp.dateEnd && comp.dateEnd !== comp.dateStart ? ` — ${formatDate(comp.dateEnd)}` : ''}</span>
                              </div>
                            )}
                            {comp.location && (
                              <div className="flex items-center gap-2">
                                <MapPin className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                                <span className="truncate">{comp.location}</span>
                              </div>
                            )}
                          </div>

                          <div className="flex items-center justify-between mt-4 pt-3 border-t border-gray-50">
                            <div className="flex items-center gap-1.5 text-xs text-gray-500">
                              <Users className="w-3.5 h-3.5" />
                              <span><span className="font-semibold text-gray-800">{comp.enrolledCount}</span> athlète{comp.enrolledCount !== 1 ? 's' : ''} inscrit{comp.enrolledCount !== 1 ? 's' : ''}</span>
                            </div>
                            <Link
                              href="/club-competition-registration"
                              className="flex items-center gap-1 text-xs text-primary-600 font-medium hover:text-primary-700 opacity-0 group-hover:opacity-100 transition-opacity"
                            >
                              Inscrire <ArrowUpRight className="w-3 h-3" />
                            </Link>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ── Tab: Statistiques Club ── */}
            {activeTab === 'stats' && (
              <div className="space-y-6">
                {/* Overview grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  {[
                    { label: 'Total athlètes',         value: stats.totalAthletes,          icon: Users,        color: 'text-blue-600',   bg: 'bg-blue-50' },
                    { label: 'Inscriptions actives',   value: stats.activeRegistrations,    icon: Activity,     color: 'text-primary-600', bg: 'bg-primary-50' },
                    { label: 'Approuvées',             value: stats.approvedRegistrations,  icon: CheckCircle2, color: 'text-green-600',  bg: 'bg-green-50' },
                    { label: 'En attente',             value: stats.pendingRegistrations,   icon: Clock,        color: 'text-amber-600',  bg: 'bg-amber-50' },
                    { label: 'Refusées',               value: stats.rejectedRegistrations,  icon: XCircle,      color: 'text-red-600',    bg: 'bg-red-50' },
                    { label: 'Compétitions à venir',   value: stats.upcomingCompetitions,   icon: Trophy,       color: 'text-purple-600', bg: 'bg-purple-50' },
                  ].map(item => {
                    const Icon = item.icon;
                    return (
                      <div key={item.label} className={`${item.bg} rounded-xl p-4 flex items-center gap-3`}>
                        <Icon className={`w-5 h-5 ${item.color} flex-shrink-0`} />
                        <div>
                          <p className="text-xl font-bold text-gray-900">{item.value}</p>
                          <p className="text-xs text-gray-600 font-medium">{item.label}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Discipline breakdown */}
                {stats.disciplineBreakdown.length > 0 && (
                  <div className="bg-gray-50 rounded-xl p-5">
                    <h3 className="text-sm font-semibold text-gray-700 mb-4 flex items-center gap-2">
                      <BarChart2 className="w-4 h-4 text-primary-500" />
                      Répartition par discipline
                    </h3>
                    <div className="space-y-3">
                      {stats.disciplineBreakdown.map(item => {
                        const pct = stats.activeRegistrations ? Math.round(item.count / stats.activeRegistrations * 100) : 0;
                        const cfg = disciplineConfig[item.discipline] ?? { label: item.discipline, color: 'text-gray-600', bg: 'bg-gray-100', icon: Activity };
                        const Icon = cfg.icon as React.ComponentType<React.SVGProps<SVGSVGElement>>;
                        return (
                          <div key={item.discipline}>
                            <div className="flex items-center justify-between mb-1.5">
                              <span className={`flex items-center gap-1.5 text-sm font-medium ${cfg.color}`}>
                                <Icon className="w-4 h-4" />
                                {cfg.label}
                              </span>
                              <span className="text-sm font-semibold text-gray-700">{item.count} <span className="text-xs text-gray-400 font-normal">({pct}%)</span></span>
                            </div>
                            <div className="h-2.5 bg-gray-200 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-700 ${
                                  item.discipline === 'Kyorugi' || item.discipline === 'kyorugi' ? 'bg-blue-500' :
                                  item.discipline === 'Poomsae' || item.discipline === 'poomsae' ? 'bg-violet-500' : 'bg-orange-500'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Quick links */}
                <div>
                  <h3 className="text-sm font-semibold text-gray-700 mb-3">Accès rapides</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {[
                      { label: 'Gestion des membres',      href: '/club-members-management',      icon: Users,    color: 'text-blue-600',    bg: 'bg-blue-50 hover:bg-blue-100 border-blue-200' },
                      { label: 'Inscriptions compétition', href: '/club-competition-registration', icon: Trophy,   color: 'text-primary-600', bg: 'bg-primary-50 hover:bg-primary-100 border-primary-200' },
                      { label: 'Athlètes inscrits',        href: '/enrolled-athletes-overview',   icon: Award,    color: 'text-green-600',   bg: 'bg-green-50 hover:bg-green-100 border-green-200' },
                      { label: 'Finance club',             href: '/club-finance',                 icon: BarChart2, color: 'text-amber-600',  bg: 'bg-amber-50 hover:bg-amber-100 border-amber-200' },
                      { label: 'Agenda du club',           href: '/club-agenda',                  icon: Calendar, color: 'text-purple-600',  bg: 'bg-purple-50 hover:bg-purple-100 border-purple-200' },
                      { label: 'Documents du club',        href: '/club-documents',               icon: Shield,   color: 'text-gray-600',    bg: 'bg-gray-50 hover:bg-gray-100 border-gray-200' },
                    ].map(action => {
                      const Icon = action.icon;
                      return (
                        <Link
                          key={action.href}
                          href={action.href}
                          className={`flex items-center gap-3 p-3.5 rounded-xl border transition-colors ${action.bg}`}
                        >
                          <Icon className={`w-4 h-4 ${action.color} flex-shrink-0`} />
                          <span className="text-sm font-medium text-gray-700 leading-tight">{action.label}</span>
                          <ChevronRight className="w-3.5 h-3.5 text-gray-400 ml-auto flex-shrink-0" />
                        </Link>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

          </div>
        </div>
      </div>
    </div>
  );
}
