'use client';
import Link from '@/lib/next-compat/link';
import React, { useState } from 'react';
import TopBar from '@/components/TopBar';
import RoleGettingStarted from '@/components/RoleGettingStarted';
import HeroStats from './components/HeroStats';
import EventsSection from './components/EventsSection';
import ChartsRow from './components/ChartsRow';
import RankingsSection from './components/RankingsSection';
import ActivityAndFormations from './components/ActivityAndFormations';
import DashboardFooter from './components/DashboardFooter';
import RoleKPIs from './components/RoleKPIs';
import FederationReportingPanels from './components/FederationReportingPanels';
import CoachDashboardView from './components/CoachDashboardView';
import ClubManagerDashboardView from './components/ClubManagerDashboardView';
import NotificationCenter from './components/NotificationCenter';
import LiveMatchAlerts from './components/LiveMatchAlerts';
import { useAuth } from '@/contexts/AuthContext';
import { Radio, Swords, Trophy, Bell, ChevronRight, X, Dumbbell, Building2, Globe, UserPlus, MessageSquare } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';
import { useCurrentSeasonYear } from '@/lib/annualSeason';
import { getPermissions } from '@/lib/rolePermissions';
import { useRealtimeDashboard } from '@/hooks/useRealtimeDashboard';
import LiveCompetitionProgress from '@/app/home-dashboard/components/LiveCompetitionProgress';



// ── Live Competition Banner ────────────────────────────────────────────────────
function LiveCompetitionBanner({ broadcastCount, broadcastTitle }: {broadcastCount: number;broadcastTitle: string | null;}) {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;

  const hasActiveBroadcast = broadcastCount > 0;

  return (
    <div className={`sticky top-0 z-40 text-white shadow-lg ${hasActiveBroadcast ? 'bg-gradient-to-r from-red-600 to-rose-600' : 'bg-gradient-to-r from-green-600 to-emerald-600'}`}>
      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className="flex items-center gap-1.5 shrink-0">
            <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
            <Radio className="w-4 h-4" />
          </span>
          <span className="text-sm font-600 truncate">
            {hasActiveBroadcast ?
            <>
                <span className="hidden sm:inline">Diffusion en direct — </span>
                <span className="font-700">{broadcastCount} broadcast{broadcastCount > 1 ? 's' : ''} actif{broadcastCount > 1 ? 's' : ''}</span>
                {broadcastTitle &&
              <span className="hidden sm:inline text-red-100"> · {broadcastTitle}</span>
              }
              </> :

            <>
                <span className="hidden sm:inline">Diffusion en direct — </span>
                <span className="font-700">Aucune diffusion active</span>
                <span className="hidden sm:inline text-green-100"> · Consultez le calendrier pour les prochains événements</span>
              </>
            }
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Link
            href={hasActiveBroadcast ? '/federation-broadcast-center' : '/competitions-publiques'}
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/20 hover:bg-white/30 text-white text-xs font-600 transition-colors border border-white/30 min-h-[32px]">
            <Swords className="w-3.5 h-3.5" />
            <span className="hidden xs:inline">{hasActiveBroadcast ? 'Broadcasts' : 'Calendrier'}</span>
            <ChevronRight className="w-3 h-3" />
          </Link>
          <button
            onClick={() => setDismissed(true)}
            className="p-1.5 rounded-lg hover:bg-white/20 transition-colors"
            aria-label="Fermer">
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>);

}

// ── Realtime Live Counters Pill Row ───────────────────────────────────────────
function RealtimeLivePills({
  registrations,
  recentRegistrations,
  unreadMessages




}: {registrations: number;recentRegistrations: number;unreadMessages: number;}) {
  if (registrations === 0 && unreadMessages === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {registrations > 0 &&
      <Link
        href="/registration-management"
        className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-600 hover:bg-emerald-100 transition-colors">

          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
          <UserPlus size={11} />
          <span>{registrations.toLocaleString('fr-FR')} inscriptions</span>
          {recentRegistrations > 0 &&
        <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-emerald-200 text-emerald-800 text-[10px] font-700">
              +{recentRegistrations} aujourd&apos;hui
            </span>
        }
        </Link>
      }
      {unreadMessages > 0 &&
      <Link
        href="/federation-direct-messaging"
        className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 border border-blue-200 text-blue-700 text-xs font-600 hover:bg-blue-100 transition-colors">

          <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" />
          <MessageSquare size={11} />
          <span>{unreadMessages} message{unreadMessages > 1 ? 's' : ''} non lu{unreadMessages > 1 ? 's' : ''}</span>
        </Link>
      }
    </div>);

}

// ── Mobile Quick-Action Bar ────────────────────────────────────────────────────
function MobileQuickBar({ unreadMessages }: { unreadMessages: number }) {
  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 lg:hidden bg-white border-t border-navy-200 shadow-lg safe-area-pb">
      <div className="grid grid-cols-4 divide-x divide-navy-100">
        <Link href="/event-orchestration" className="flex flex-col items-center gap-1 py-3 px-2 text-center hover:bg-navy-50 active:bg-navy-100 transition-colors">
          <Radio className="w-5 h-5 text-green-600" />
          <span className="text-[10px] font-600 text-navy-700 leading-tight">En direct</span>
        </Link>
        <Link href="/live-bracket-management" className="flex flex-col items-center gap-1 py-3 px-2 text-center hover:bg-navy-50 active:bg-navy-100 transition-colors">
          <Swords className="w-5 h-5 text-primary-500" />
          <span className="text-[10px] font-600 text-navy-700 leading-tight">Combats</span>
        </Link>
        <Link href="/athlete-portal" className="flex flex-col items-center gap-1 py-3 px-2 text-center hover:bg-navy-50 active:bg-navy-100 transition-colors">
          <Trophy className="w-5 h-5 text-amber-500" />
          <span className="text-[10px] font-600 text-navy-700 leading-tight">Mon espace</span>
        </Link>
        <Link href="/notification-inbox" className="flex flex-col items-center gap-1 py-3 px-2 text-center hover:bg-navy-50 active:bg-navy-100 transition-colors relative">
          <Bell className="w-5 h-5 text-navy-600" />
          {unreadMessages > 0 && <span className="absolute top-2 right-4 w-2 h-2 rounded-full bg-red-500" />}
          <span className="text-[10px] font-600 text-navy-700 leading-tight">Alertes</span>
        </Link>
      </div>
    </div>);

}

// ── Role Badge for Hero ────────────────────────────────────────────────────────
function RoleBadge({ role }: {role: string | null;}) {
  if (!role) return null;
  const config: Record<string, {label: string;icon: React.ElementType;color: string;}> = {
    coach: { label: 'Coach / Entraîneur', icon: Dumbbell, color: 'bg-purple-500/20 text-purple-200 border-purple-400/30' },
    club: { label: 'Gestionnaire de Club', icon: Building2, color: 'bg-secondary-500/20 text-secondary-200 border-secondary-400/30' },
    federation: { label: "TKD365 pro - Côte d'Ivoire / Taekwondo", icon: Globe, color: 'bg-primary-500/20 text-primary-200 border-primary-400/30' },
    ligue: { label: 'Ligue Régionale', icon: Globe, color: 'bg-blue-500/20 text-blue-200 border-blue-400/30' },
    arbitre: { label: 'Arbitre', icon: Trophy, color: 'bg-amber-500/20 text-amber-200 border-amber-400/30' },
    maitre: { label: 'Maître de Salle', icon: Trophy, color: 'bg-red-500/20 text-red-200 border-red-400/30' },
    athlete: { label: 'Athlète', icon: Trophy, color: 'bg-green-500/20 text-green-200 border-green-400/30' }
  };
  const c = config[role];
  if (!c) return null;
  const Icon = c.icon;
  return (
    <span className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-600 border ${c.color}`}>
      <Icon size={12} />
      {c.label}
    </span>);

}

export default function HomeDashboardPage() {
  const currentSeasonYear = useCurrentSeasonYear();
  const { profile, loading } = useAuth();
  const role = profile?.role ?? null;
  const perms = getPermissions(role, profile?.isSuperAdmin ?? false);

  // ── Realtime dashboard subscriptions ──────────────────────────────────────
  const rtDashboard = useRealtimeDashboard(profile?.id ?? null);

  // Determine which layout to show
  const isCoach = role === 'coach';
  const isClubManager = role === 'club';
  const isFederationStaff = role === 'federation' || role === 'ligue';
  const isAthlete = role === 'athlete';
  const isArbitre = role === 'arbitre';
  const isMaitre = role === 'maitre';
  // For other roles (null/unauthenticated) show full public overview

  const heroTitle = isCoach ?
  'Mon Espace Coach' :
  isClubManager ?
  'Mon Club' :
  isAthlete ?
  'Mon Espace Athlète' :
  isArbitre ?
  'Espace Arbitre' :
  isMaitre ?
  'Espace Maître' : "TKD365 pro - Côte d'Ivoire / Taekwondo";

  const heroSubtitle = isCoach ?
  'Suivi de vos athlètes, planification et résultats de compétition' :
  isClubManager ?
  'Gestion des événements, membres et inscriptions de votre club' :
  isAthlete ?
  'Vos compétitions, résultats, grades et notifications personnalisées' :
  isArbitre ?
  'Vos désignations, évaluations et compétitions à arbitrer' :
  isMaitre ?
  'Gestion de vos élèves, passages de grades et formations' :
  'Gestion des compétitions Kyorugi (Combats), Poomsae (Techniques) et Casse — Classements nationaux des athlètes (Ranking) — Passages de grades, Formations certifiées, Test Match, Training Camp, Sorties éducatives et autres activités.';

  return (
    <div className="min-h-screen bg-slate-50 pb-16 lg:pb-0">
      <TopBar />
      <LiveCompetitionBanner
        broadcastCount={rtDashboard.activeBroadcastCount}
        broadcastTitle={rtDashboard.latestBroadcastTitle} />

      <RoleGettingStarted />

      {/* Hero Banner */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 left-1/4 w-96 h-96 bg-primary-500 rounded-full blur-3xl" />
          <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-secondary-600 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 2xl:px-16 py-6 lg:py-14">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="min-w-0 lg:flex-1">
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <span className="px-3 py-1 rounded-full bg-primary-500/20 text-xs font-600 border font-medium text-orange-50 border-orange-50">
                  Saison {currentSeasonYear}
                </span>
                {profile && <RoleBadge role={role} />}
                {!isCoach && !isClubManager && !isAthlete && !isArbitre && !isMaitre &&
                <span className="px-3 py-1 rounded-full bg-secondary-600/20 text-xs font-600 border text-[rgba(254,250,235,1)] font-medium border-orange-50">
                    En direct
                  </span>
                }
              </div>
              <h1 className="text-xl sm:text-3xl lg:text-4xl font-800 text-white leading-tight text-center">
                {isCoach || isClubManager || isAthlete || isArbitre || isMaitre ?
                <>
                    {heroTitle}
                    {profile?.fullName &&
                  <span className="block text-gradient-orange">{profile.fullName}</span>
                  }
                  </> :

                <>
                    {"TKD365 pro - Côte d'Ivoire / Taekwondo"}
                    <span className="block text-neutral-50 bg-[rgba(255,255,255,0)]">(Tableau de bord)</span>
                  </>
                }
              </h1>
              <p className="mt-1.5 text-navy-300 text-xs sm:text-sm lg:text-base w-full max-w-4xl text-justify">{heroSubtitle}</p>

              {/* ── Realtime live pills ── */}
              {rtDashboard.ready &&
              <div className="mt-3">
                  <RealtimeLivePills
                  registrations={rtDashboard.totalRegistrations}
                  recentRegistrations={rtDashboard.recentRegistrations}
                  unreadMessages={rtDashboard.unreadMessageCount} />

                </div>
              }
            </div>
            {/* CTA buttons — hidden on mobile (replaced by bottom bar) */}
            <div className="hidden sm:flex flex-wrap gap-3">
              {isCoach &&
              <>
                  <Link href="/athlete-management" className="flex items-center gap-2 px-5 py-3 rounded-xl gradient-orange text-white text-sm font-700 hover:opacity-90 transition-all duration-150 active:scale-95 card-shadow-md min-h-[44px]">
                    Mes Athlètes
                  </Link>
                  <Link href="/coach-screen" className="flex items-center gap-2 px-5 py-3 rounded-xl bg-white/10 border border-white/20 text-white text-sm font-600 hover:bg-white/20 transition-all duration-150 min-h-[44px]">
                    Espace Coach
                  </Link>
                </>
              }
              {isClubManager &&
              <>
                  <Link href="/events" className="flex items-center gap-2 px-5 py-3 rounded-xl gradient-orange text-white text-sm font-700 hover:opacity-90 transition-all duration-150 active:scale-95 card-shadow-md min-h-[44px]">
                    Mes Événements
                  </Link>
                  <Link href="/club-dashboard" className="flex items-center gap-2 px-5 py-3 rounded-xl bg-white/10 border border-white/20 text-white text-sm font-600 hover:bg-white/20 transition-all duration-150 min-h-[44px]">
                    Tableau de bord Club
                  </Link>
                </>
              }
              {isAthlete &&
              <>
                  <Link href="/athlete-portal" className="flex items-center gap-2 px-5 py-3 rounded-xl gradient-orange text-white text-sm font-700 hover:opacity-90 transition-all duration-150 active:scale-95 card-shadow-md min-h-[44px]">
                    Mon Portail
                  </Link>
                  <Link href="/athlete-competition-dashboard" className="flex items-center gap-2 px-5 py-3 rounded-xl bg-white/10 border border-white/20 text-white text-sm font-600 hover:bg-white/20 transition-all duration-150 min-h-[44px]">
                    Mes Compétitions
                  </Link>
                </>
              }
              {isArbitre &&
              <>
                  <Link href="/referee-dashboard" className="flex items-center gap-2 px-5 py-3 rounded-xl gradient-orange text-white text-sm font-700 hover:opacity-90 transition-all duration-150 active:scale-95 card-shadow-md min-h-[44px]">
                    Mes Désignations
                  </Link>
                  <Link href="/referee-scoring" className="flex items-center gap-2 px-5 py-3 rounded-xl bg-white/10 border border-white/20 text-white text-sm font-600 hover:bg-white/20 transition-all duration-150 min-h-[44px]">
                    Saisie Scores
                  </Link>
                </>
              }
              {isMaitre &&
              <>
                  <Link href="/passage-grades" className="flex items-center gap-2 px-5 py-3 rounded-xl gradient-orange text-white text-sm font-700 hover:opacity-90 transition-all duration-150 active:scale-95 card-shadow-md min-h-[44px]">
                    Passages de Grade
                  </Link>
                  <Link href="/athlete-management" className="flex items-center gap-2 px-5 py-3 rounded-xl bg-white/10 border border-white/20 text-white text-sm font-600 hover:bg-white/20 transition-all duration-150 min-h-[44px]">
                    Mes Élèves
                  </Link>
                </>
              }
              {!isCoach && !isClubManager && !isAthlete && !isArbitre && !isMaitre &&
              <>
                  <a href="/sign-up-login-screen" className="flex items-center gap-2 px-5 py-3 rounded-xl gradient-orange text-white text-sm font-700 hover:opacity-90 transition-all duration-150 active:scale-95 card-shadow-md min-h-[44px]">
                    Accéder à mon espace
                  </a>
                  <Link href="/competitions-publiques" className="flex items-center gap-2 px-5 py-3 rounded-xl bg-white/10 border border-white/20 text-white text-sm font-600 hover:bg-white/20 transition-all duration-150 min-h-[44px]">
                    Voir le calendrier
                  </Link>
                  <Link href="/athlete-profiles-publiques" className="flex items-center gap-2 px-5 py-3 rounded-xl bg-white/10 border border-white/20 text-white text-sm font-600 hover:bg-white/20 transition-all duration-150 min-h-[44px]">
                    Profils Athlètes
                  </Link>
                </>
              }
            </div>
            {/* Mobile CTA */}
            <div className="flex sm:hidden gap-2">
              {isCoach ?
              <Link href="/athlete-management" className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl gradient-orange text-white text-sm font-700 active:scale-95 transition-all min-h-[44px]">
                  Mes Athlètes
                </Link> :
              isClubManager ?
              <Link href="/events" className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl gradient-orange text-white text-sm font-700 active:scale-95 transition-all min-h-[44px]">
                  Mes Événements
                </Link> :
              isAthlete ?
              <Link href="/athlete-portal" className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl gradient-orange text-white text-sm font-700 active:scale-95 transition-all min-h-[44px]">
                  Mon Portail
                </Link> :
              isArbitre ?
              <Link href="/referee-dashboard" className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl gradient-orange text-white text-sm font-700 active:scale-95 transition-all min-h-[44px]">
                  Mes Désignations
                </Link> :
              isMaitre ?
              <Link href="/passage-grades" className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl gradient-orange text-white text-sm font-700 active:scale-95 transition-all min-h-[44px]">
                  Passages de Grade
                </Link> :

              <>
                  <a href="/sign-up-login-screen" className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl gradient-orange text-white text-sm font-700 active:scale-95 transition-all min-h-[44px]">
                    Accéder à mon espace
                  </a>
                  <Link href="/competitions-publiques" className="flex items-center gap-2 px-4 py-3 rounded-xl bg-white/10 border border-white/20 text-white text-sm font-600 min-h-[44px]">
                    Calendrier
                  </Link>
                </>
              }
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 2xl:px-16 py-5 sm:py-8 space-y-5 sm:space-y-8">
        {loading ?
        // Loading skeleton
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
            {[1, 2, 3, 4].map((i) =>
          <div key={i} className="bg-white rounded-xl border border-navy-100 p-5 card-shadow animate-pulse">
                <div className="w-10 h-10 bg-navy-100 rounded-xl mb-4" />
                <div className="h-7 bg-navy-100 rounded w-1/2 mb-2" />
                <div className="h-4 bg-navy-50 rounded w-3/4" />
              </div>
          )}
          </div> :
        isCoach ?
        // ── Coach View: only their athletes ──────────────────────────────────
        <>
            <LiveMatchAlerts userId={profile?.id ?? null} userEmail={profile?.email ?? null} fullName={profile?.fullName ?? null} role={role} />
            <NotificationCenter userId={profile?.id ?? null} />
            <CoachDashboardView />
          </> :
        isClubManager ?
        // ── Club Manager View: only their events ─────────────────────────────
        <>
            <NotificationCenter userId={profile?.id ?? null} />
            <ClubManagerDashboardView />
          </> :
        isAthlete ?
        // ── Athlete View: personal stats + competitions + rankings ────────────
        <>
            <LiveMatchAlerts userId={profile?.id ?? null} userEmail={profile?.email ?? null} fullName={profile?.fullName ?? null} role={role} />
            <NotificationCenter userId={profile?.id ?? null} />
            <RoleKPIs />
            <EventsSection />
            <RankingsSection />
          </> :
        isArbitre ?
        // ── Referee View: competitions + rankings only ────────────────────────
        <>
            <NotificationCenter userId={profile?.id ?? null} />
            <RoleKPIs />
            <EventsSection />
            <RankingsSection />
          </> :
        isMaitre ?
        // ── Maître View: athletes + grades + formations ───────────────────────
        <>
            <NotificationCenter userId={profile?.id ?? null} />
            <RoleKPIs />
            <EventsSection />
            <ActivityAndFormations />
          </> :

        // ── Federation / Full Overview (federation, ligue, super_admin, spectator) ──
        <>
            {profile && (isFederationStaff || profile.isSuperAdmin) &&
            <LiveCompetitionProgress userId={profile.id} role={role} fullName={profile.fullName ?? null} isSuperAdmin={profile.isSuperAdmin ?? false} />
            }
            <HeroStats />
            {perms.canAccessStaffMetrics && <RoleKPIs />}
            <NotificationCenter userId={profile?.id ?? null} />
            {(isFederationStaff || profile?.isSuperAdmin) && <FederationReportingPanels />}
            <EventsSection />
            <ChartsRow />
            <RankingsSection />
            <ActivityAndFormations />
          </>
        }
      </div>
      <DashboardFooter />
      <MobileQuickBar unreadMessages={rtDashboard.unreadMessageCount} />
    </div>);

}
