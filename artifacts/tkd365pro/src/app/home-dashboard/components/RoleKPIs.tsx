'use client';
import React, { useState, useEffect, useCallback } from 'react';
import { Users, Trophy, Award, BookOpen, Shield, Star, ClipboardList, BarChart2, UserCheck, Calendar, FileText, CheckSquare, Zap, ChevronRight, Globe, Building2, Dumbbell, Gavel, GraduationCap, Flag } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';

type RoleKey = 'Fédération' | 'Ligue' | 'Club' | 'Coach' | 'Arbitre' | 'Maître';

interface KPI {
  id: string;
  label: string;
  value: string;
  sub: string;
  trend: 'up' | 'down' | 'neutral';
  trendLabel: string;
  icon: React.ElementType;
  color: string;
  iconBg: string;
}

interface QuickAction {
  id: string;
  label: string;
  icon: React.ElementType;
  color: string;
  bg: string;
}

interface RoleConfig {
  label: string;
  description: string;
  icon: React.ElementType;
  accent: string;
  badgeBg: string;
  badgeText: string;
  kpis: KPI[];
  actions: QuickAction[];
}

interface LiveKPIData {
  totalClubs: number;
  totalAthletes: number;
  totalCompetitions: number;
  activeCompetitions: number;
  totalLigues: number;
  totalFormations: number;
  totalGradePassages: number;
  passedGradePassages: number;
  totalTrainingSessions: number;
  totalRefereeAssignments: number;
  totalCoachAthletes: number;
}

const roleActions: Record<RoleKey, QuickAction[]> = {
  Fédération: [
    { id: 'fed-a1', label: 'Créer une compétition', icon: Trophy, color: 'text-primary-600', bg: 'bg-primary-50 hover:bg-primary-100 border-primary-200' },
    { id: 'fed-a2', label: 'Valider des grades', icon: Award, color: 'text-amber-600', bg: 'bg-amber-50 hover:bg-amber-100 border-amber-200' },
    { id: 'fed-a3', label: 'Gérer les ligues', icon: Flag, color: 'text-blue-600', bg: 'bg-blue-50 hover:bg-blue-100 border-blue-200' },
    { id: 'fed-a4', label: 'Rapport annuel', icon: BarChart2, color: 'text-purple-600', bg: 'bg-purple-50 hover:bg-purple-100 border-purple-200' },
    { id: 'fed-a5', label: 'Planifier formation', icon: BookOpen, color: 'text-secondary-600', bg: 'bg-secondary-50 hover:bg-secondary-100 border-secondary-200' },
    { id: 'fed-a6', label: 'Accréditations', icon: Shield, color: 'text-navy-600', bg: 'bg-navy-50 hover:bg-navy-100 border-navy-200' },
  ],
  Ligue: [
    { id: 'lig-a1', label: 'Organiser compétition', icon: Trophy, color: 'text-blue-600', bg: 'bg-blue-50 hover:bg-blue-100 border-blue-200' },
    { id: 'lig-a2', label: 'Affilier un club', icon: Building2, color: 'text-primary-600', bg: 'bg-primary-50 hover:bg-primary-100 border-primary-200' },
    { id: 'lig-a3', label: 'Gérer les arbitres', icon: Gavel, color: 'text-amber-600', bg: 'bg-amber-50 hover:bg-amber-100 border-amber-200' },
    { id: 'lig-a4', label: 'Rapport de ligue', icon: FileText, color: 'text-purple-600', bg: 'bg-purple-50 hover:bg-purple-100 border-purple-200' },
    { id: 'lig-a5', label: 'Calendrier régional', icon: Calendar, color: 'text-secondary-600', bg: 'bg-secondary-50 hover:bg-secondary-100 border-secondary-200' },
    { id: 'lig-a6', label: 'Convocations', icon: ClipboardList, color: 'text-navy-600', bg: 'bg-navy-50 hover:bg-navy-100 border-navy-200' },
  ],
  Club: [
    { id: 'club-a1', label: 'Inscrire un athlète', icon: UserCheck, color: 'text-secondary-600', bg: 'bg-secondary-50 hover:bg-secondary-100 border-secondary-200' },
    { id: 'club-a2', label: 'Demander passage grade', icon: Award, color: 'text-amber-600', bg: 'bg-amber-50 hover:bg-amber-100 border-amber-200' },
    { id: 'club-a3', label: 'Inscrire compétition', icon: Trophy, color: 'text-primary-600', bg: 'bg-primary-50 hover:bg-primary-100 border-primary-200' },
    { id: 'club-a4', label: 'Gérer les licences', icon: Shield, color: 'text-blue-600', bg: 'bg-blue-50 hover:bg-blue-100 border-blue-200' },
    { id: 'club-a5', label: "Planning d'entraînement", icon: Calendar, color: 'text-purple-600', bg: 'bg-purple-50 hover:bg-purple-100 border-purple-200' },
    { id: 'club-a6', label: 'Rapport du club', icon: BarChart2, color: 'text-navy-600', bg: 'bg-navy-50 hover:bg-navy-100 border-navy-200' },
  ],
  Coach: [
    { id: 'coa-a1', label: 'Planifier séance', icon: Calendar, color: 'text-purple-600', bg: 'bg-purple-50 hover:bg-purple-100 border-purple-200' },
    { id: 'coa-a2', label: 'Fiche athlète', icon: UserCheck, color: 'text-blue-600', bg: 'bg-blue-50 hover:bg-blue-100 border-blue-200' },
    { id: 'coa-a3', label: 'Inscrire à compétition', icon: Trophy, color: 'text-primary-600', bg: 'bg-primary-50 hover:bg-primary-100 border-primary-200' },
    { id: 'coa-a4', label: 'Suivi des grades', icon: Award, color: 'text-amber-600', bg: 'bg-amber-50 hover:bg-amber-100 border-amber-200' },
    { id: 'coa-a5', label: 'Rapport de performance', icon: BarChart2, color: 'text-secondary-600', bg: 'bg-secondary-50 hover:bg-secondary-100 border-secondary-200' },
    { id: 'coa-a6', label: 'Mes formations', icon: BookOpen, color: 'text-navy-600', bg: 'bg-navy-50 hover:bg-navy-100 border-navy-200' },
  ],
  Arbitre: [
    { id: 'arb-a1', label: 'Mes désignations', icon: ClipboardList, color: 'text-amber-600', bg: 'bg-amber-50 hover:bg-amber-100 border-amber-200' },
    { id: 'arb-a2', label: 'Disponibilités', icon: Calendar, color: 'text-blue-600', bg: 'bg-blue-50 hover:bg-blue-100 border-blue-200' },
    { id: 'arb-a3', label: "Rapport d'arbitrage", icon: FileText, color: 'text-primary-600', bg: 'bg-primary-50 hover:bg-primary-100 border-primary-200' },
    { id: 'arb-a4', label: 'Renouveler licence', icon: Shield, color: 'text-secondary-600', bg: 'bg-secondary-50 hover:bg-secondary-100 border-secondary-200' },
    { id: 'arb-a5', label: 'Formation arbitre', icon: BookOpen, color: 'text-purple-600', bg: 'bg-purple-50 hover:bg-purple-100 border-purple-200' },
    { id: 'arb-a6', label: 'Historique matchs', icon: BarChart2, color: 'text-navy-600', bg: 'bg-navy-50 hover:bg-navy-100 border-navy-200' },
  ],
  Maître: [
    { id: 'mai-a1', label: 'Planifier passage grade', icon: Award, color: 'text-red-600', bg: 'bg-red-50 hover:bg-red-100 border-red-200' },
    { id: 'mai-a2', label: 'Fiche élève', icon: UserCheck, color: 'text-primary-600', bg: 'bg-primary-50 hover:bg-primary-100 border-primary-200' },
    { id: 'mai-a3', label: 'Programme Poomsae', icon: Dumbbell, color: 'text-amber-600', bg: 'bg-amber-50 hover:bg-amber-100 border-amber-200' },
    { id: 'mai-a4', label: 'Certification Dan', icon: GraduationCap, color: 'text-blue-600', bg: 'bg-blue-50 hover:bg-blue-100 border-blue-200' },
    { id: 'mai-a5', label: 'Calendrier cours', icon: Calendar, color: 'text-secondary-600', bg: 'bg-secondary-50 hover:bg-secondary-100 border-secondary-200' },
    { id: 'mai-a6', label: 'Rapport pédagogique', icon: FileText, color: 'text-navy-600', bg: 'bg-navy-50 hover:bg-navy-100 border-navy-200' },
  ],
};

function buildRoleConfig(role: RoleKey, data: LiveKPIData): RoleConfig {
  const successRate = data.totalGradePassages > 0
    ? Math.round((data.passedGradePassages / data.totalGradePassages) * 100)
    : 0;

  const configs: Record<RoleKey, RoleConfig> = {
    Fédération: {
      label: 'Fédération Nationale',
      description: 'Vue globale — gestion nationale du taekwondo',
      icon: Globe,
      accent: 'border-primary-400',
      badgeBg: 'bg-primary-50',
      badgeText: 'text-primary-700',
      kpis: [
        { id: 'fed-k1', label: 'Clubs affiliés', value: data.totalClubs > 0 ? String(data.totalClubs) : '—', sub: 'Clubs actifs', trend: data.totalClubs > 0 ? 'up' : 'neutral', trendLabel: data.totalClubs > 0 ? `${data.totalClubs} clubs` : '—', icon: Building2, color: 'text-primary-600', iconBg: 'bg-primary-100' },
        { id: 'fed-k2', label: 'Athlètes licenciés', value: data.totalAthletes > 0 ? data.totalAthletes.toLocaleString('fr-FR') : '—', sub: 'Toutes ligues', trend: data.totalAthletes > 0 ? 'up' : 'neutral', trendLabel: data.totalAthletes > 0 ? `${data.totalAthletes} inscrits` : '—', icon: Users, color: 'text-blue-600', iconBg: 'bg-blue-100' },
        { id: 'fed-k3', label: 'Compétitions actives', value: data.activeCompetitions > 0 ? String(data.activeCompetitions) : data.totalCompetitions > 0 ? String(data.totalCompetitions) : '—', sub: 'Cette saison', trend: data.activeCompetitions > 0 ? 'up' : 'neutral', trendLabel: data.totalCompetitions > 0 ? `${data.totalCompetitions} au total` : '—', icon: Trophy, color: 'text-secondary-600', iconBg: 'bg-secondary-100' },
        { id: 'fed-k4', label: 'Ligues actives', value: data.totalLigues > 0 ? String(data.totalLigues) : '—', sub: 'Sur toutes régions', trend: data.totalLigues > 0 ? 'up' : 'neutral', trendLabel: data.totalLigues > 0 ? `${data.totalLigues} ligues` : '—', icon: Flag, color: 'text-purple-600', iconBg: 'bg-purple-100' },
      ],
      actions: roleActions.Fédération,
    },
    Ligue: {
      label: 'Ligue Régionale',
      description: 'Coordination régionale des clubs et compétitions',
      icon: Flag,
      accent: 'border-blue-400',
      badgeBg: 'bg-blue-50',
      badgeText: 'text-blue-700',
      kpis: [
        { id: 'lig-k1', label: 'Clubs de la ligue', value: data.totalClubs > 0 ? String(data.totalClubs) : '—', sub: 'Clubs affiliés', trend: data.totalClubs > 0 ? 'up' : 'neutral', trendLabel: data.totalClubs > 0 ? `${data.totalClubs} clubs` : '—', icon: Building2, color: 'text-blue-600', iconBg: 'bg-blue-100' },
        { id: 'lig-k2', label: 'Athlètes régionaux', value: data.totalAthletes > 0 ? data.totalAthletes.toLocaleString('fr-FR') : '—', sub: 'Licenciés actifs', trend: data.totalAthletes > 0 ? 'up' : 'neutral', trendLabel: data.totalAthletes > 0 ? `${data.totalAthletes}` : '—', icon: Users, color: 'text-primary-600', iconBg: 'bg-primary-100' },
        { id: 'lig-k3', label: 'Compétitions régionales', value: data.totalCompetitions > 0 ? String(data.totalCompetitions) : '—', sub: 'Cette saison', trend: data.totalCompetitions > 0 ? 'up' : 'neutral', trendLabel: data.activeCompetitions > 0 ? `${data.activeCompetitions} en cours` : '—', icon: Trophy, color: 'text-secondary-600', iconBg: 'bg-secondary-100' },
        { id: 'lig-k4', label: 'Formations planifiées', value: data.totalFormations > 0 ? String(data.totalFormations) : '—', sub: 'Places disponibles', trend: data.totalFormations > 0 ? 'up' : 'neutral', trendLabel: data.totalFormations > 0 ? `${data.totalFormations} formations` : '—', icon: BookOpen, color: 'text-purple-600', iconBg: 'bg-purple-100' },
      ],
      actions: roleActions.Ligue,
    },
    Club: {
      label: 'Club Sportif',
      description: 'Gestion des membres, grades et inscriptions',
      icon: Building2,
      accent: 'border-secondary-500',
      badgeBg: 'bg-secondary-50',
      badgeText: 'text-secondary-700',
      kpis: [
        { id: 'club-k1', label: 'Membres actifs', value: data.totalAthletes > 0 ? data.totalAthletes.toLocaleString('fr-FR') : '—', sub: 'Athlètes inscrits', trend: data.totalAthletes > 0 ? 'up' : 'neutral', trendLabel: data.totalAthletes > 0 ? `${data.totalAthletes} membres` : '—', icon: Users, color: 'text-secondary-600', iconBg: 'bg-secondary-100' },
        { id: 'club-k2', label: 'Passages de grade', value: data.totalGradePassages > 0 ? String(data.totalGradePassages) : '—', sub: 'Ce trimestre', trend: successRate >= 70 ? 'up' : successRate > 0 ? 'neutral' : 'neutral', trendLabel: successRate > 0 ? `${successRate}% réussite` : '—', icon: Award, color: 'text-amber-600', iconBg: 'bg-amber-100' },
        { id: 'club-k3', label: 'Compétitions inscrites', value: data.totalCompetitions > 0 ? String(data.totalCompetitions) : '—', sub: 'Cette saison', trend: data.totalCompetitions > 0 ? 'up' : 'neutral', trendLabel: data.activeCompetitions > 0 ? `${data.activeCompetitions} en cours` : '—', icon: Trophy, color: 'text-primary-600', iconBg: 'bg-primary-100' },
        { id: 'club-k4', label: 'Formations actives', value: data.totalFormations > 0 ? String(data.totalFormations) : '—', sub: 'Disponibles', trend: data.totalFormations > 0 ? 'up' : 'neutral', trendLabel: data.totalFormations > 0 ? `${data.totalFormations} formations` : '—', icon: CheckSquare, color: 'text-blue-600', iconBg: 'bg-blue-100' },
      ],
      actions: roleActions.Club,
    },
    Coach: {
      label: 'Coach / Entraîneur',
      description: 'Suivi des athlètes, planification et résultats',
      icon: Dumbbell,
      accent: 'border-purple-400',
      badgeBg: 'bg-purple-50',
      badgeText: 'text-purple-700',
      kpis: [
        { id: 'coa-k1', label: 'Athlètes encadrés', value: data.totalCoachAthletes > 0 ? String(data.totalCoachAthletes) : data.totalAthletes > 0 ? String(data.totalAthletes) : '—', sub: 'Sous votre encadrement', trend: data.totalAthletes > 0 ? 'up' : 'neutral', trendLabel: data.totalAthletes > 0 ? `${data.totalAthletes} athlètes` : '—', icon: Users, color: 'text-purple-600', iconBg: 'bg-purple-100' },
        { id: 'coa-k2', label: 'Séances planifiées', value: data.totalTrainingSessions > 0 ? String(data.totalTrainingSessions) : '—', sub: 'Ce mois-ci', trend: data.totalTrainingSessions > 0 ? 'up' : 'neutral', trendLabel: data.totalTrainingSessions > 0 ? `${data.totalTrainingSessions} séances` : '—', icon: Calendar, color: 'text-blue-600', iconBg: 'bg-blue-100' },
        { id: 'coa-k3', label: 'Compétitions actives', value: data.activeCompetitions > 0 ? String(data.activeCompetitions) : data.totalCompetitions > 0 ? String(data.totalCompetitions) : '—', sub: 'Cette saison', trend: data.activeCompetitions > 0 ? 'up' : 'neutral', trendLabel: data.totalCompetitions > 0 ? `${data.totalCompetitions} au total` : '—', icon: Star, color: 'text-amber-600', iconBg: 'bg-amber-100' },
        { id: 'coa-k4', label: 'Passages de grade', value: data.totalGradePassages > 0 ? String(data.totalGradePassages) : '—', sub: 'Taux de réussite', trend: successRate >= 70 ? 'up' : 'neutral', trendLabel: successRate > 0 ? `${successRate}%` : '—', icon: CheckSquare, color: 'text-secondary-600', iconBg: 'bg-secondary-100' },
      ],
      actions: roleActions.Coach,
    },
    Arbitre: {
      label: 'Arbitre',
      description: 'Désignations, évaluations et certifications',
      icon: Gavel,
      accent: 'border-amber-400',
      badgeBg: 'bg-amber-50',
      badgeText: 'text-amber-700',
      kpis: [
        { id: 'arb-k1', label: 'Désignations actives', value: data.totalRefereeAssignments > 0 ? String(data.totalRefereeAssignments) : '—', sub: 'Compétitions assignées', trend: data.totalRefereeAssignments > 0 ? 'up' : 'neutral', trendLabel: data.totalRefereeAssignments > 0 ? `${data.totalRefereeAssignments} désignations` : '—', icon: ClipboardList, color: 'text-amber-600', iconBg: 'bg-amber-100' },
        { id: 'arb-k2', label: 'Compétitions arbitrées', value: data.totalCompetitions > 0 ? String(data.totalCompetitions) : '—', sub: 'Cette saison', trend: data.totalCompetitions > 0 ? 'up' : 'neutral', trendLabel: data.activeCompetitions > 0 ? `${data.activeCompetitions} en cours` : '—', icon: Trophy, color: 'text-primary-600', iconBg: 'bg-primary-100' },
        { id: 'arb-k3', label: 'Athlètes en compétition', value: data.totalAthletes > 0 ? data.totalAthletes.toLocaleString('fr-FR') : '—', sub: 'Inscrits actifs', trend: data.totalAthletes > 0 ? 'up' : 'neutral', trendLabel: data.totalAthletes > 0 ? `${data.totalAthletes}` : '—', icon: Shield, color: 'text-blue-600', iconBg: 'bg-blue-100' },
        { id: 'arb-k4', label: 'Formations disponibles', value: data.totalFormations > 0 ? String(data.totalFormations) : '—', sub: 'Certifications', trend: data.totalFormations > 0 ? 'up' : 'neutral', trendLabel: data.totalFormations > 0 ? `${data.totalFormations} formations` : '—', icon: Star, color: 'text-secondary-600', iconBg: 'bg-secondary-100' },
      ],
      actions: roleActions.Arbitre,
    },
    Maître: {
      label: 'Maître de Salle',
      description: 'Enseignement, grades et transmission des arts martiaux',
      icon: GraduationCap,
      accent: 'border-red-400',
      badgeBg: 'bg-red-50',
      badgeText: 'text-red-700',
      kpis: [
        { id: 'mai-k1', label: 'Élèves sous tutelle', value: data.totalAthletes > 0 ? data.totalAthletes.toLocaleString('fr-FR') : '—', sub: 'Tous niveaux', trend: data.totalAthletes > 0 ? 'up' : 'neutral', trendLabel: data.totalAthletes > 0 ? `${data.totalAthletes} élèves` : '—', icon: Users, color: 'text-red-600', iconBg: 'bg-red-100' },
        { id: 'mai-k2', label: 'Passages de grade', value: data.totalGradePassages > 0 ? String(data.totalGradePassages) : '—', sub: 'Cette saison', trend: successRate >= 70 ? 'up' : 'neutral', trendLabel: successRate > 0 ? `${successRate}% réussite` : '—', icon: GraduationCap, color: 'text-amber-600', iconBg: 'bg-amber-100' },
        { id: 'mai-k3', label: 'Compétitions actives', value: data.activeCompetitions > 0 ? String(data.activeCompetitions) : data.totalCompetitions > 0 ? String(data.totalCompetitions) : '—', sub: 'Cette saison', trend: data.activeCompetitions > 0 ? 'up' : 'neutral', trendLabel: data.totalCompetitions > 0 ? `${data.totalCompetitions} au total` : '—', icon: Award, color: 'text-primary-600', iconBg: 'bg-primary-100' },
        { id: 'mai-k4', label: 'Taux de réussite grade', value: successRate > 0 ? `${successRate}%` : '—', sub: 'Moyenne élèves', trend: successRate >= 70 ? 'up' : successRate > 0 ? 'neutral' : 'neutral', trendLabel: data.totalGradePassages > 0 ? `${data.passedGradePassages}/${data.totalGradePassages}` : '—', icon: Star, color: 'text-secondary-600', iconBg: 'bg-secondary-100' },
      ],
      actions: roleActions.Maître,
    },
  };

  return configs[role];
}

const roleOrder: RoleKey[] = ['Fédération', 'Ligue', 'Club', 'Coach', 'Arbitre', 'Maître'];

const roleToTabKey: Record<string, RoleKey> = {
  federation: 'Fédération',
  ligue: 'Ligue',
  club: 'Club',
  coach: 'Coach',
  arbitre: 'Arbitre',
  maitre: 'Maître',
};

const roleTabColors: Record<RoleKey, string> = {
  Fédération: 'data-[active=true]:border-primary-500 data-[active=true]:text-primary-700 data-[active=true]:bg-primary-50',
  Ligue: 'data-[active=true]:border-blue-500 data-[active=true]:text-blue-700 data-[active=true]:bg-blue-50',
  Club: 'data-[active=true]:border-secondary-500 data-[active=true]:text-secondary-700 data-[active=true]:bg-secondary-50',
  Coach: 'data-[active=true]:border-purple-500 data-[active=true]:text-purple-700 data-[active=true]:bg-purple-50',
  Arbitre: 'data-[active=true]:border-amber-500 data-[active=true]:text-amber-700 data-[active=true]:bg-amber-50',
  Maître: 'data-[active=true]:border-red-500 data-[active=true]:text-red-700 data-[active=true]:bg-red-50',
};

const trendColors = {
  up: 'text-secondary-600 bg-secondary-50',
  down: 'text-red-500 bg-red-50',
  neutral: 'text-navy-500 bg-navy-50',
};

const EMPTY_KPI_DATA: LiveKPIData = {
  totalClubs: 0,
  totalAthletes: 0,
  totalCompetitions: 0,
  activeCompetitions: 0,
  totalLigues: 0,
  totalFormations: 0,
  totalGradePassages: 0,
  passedGradePassages: 0,
  totalTrainingSessions: 0,
  totalRefereeAssignments: 0,
  totalCoachAthletes: 0,
};

export default function RoleKPIs() {
  const { profile } = useAuth();
  const [kpiData, setKpiData] = useState<LiveKPIData>(EMPTY_KPI_DATA);
  const [loading, setLoading] = useState(true);

  const defaultRole: RoleKey = profile?.role
    ? (roleToTabKey[profile.role] ?? 'Fédération')
    : 'Fédération';

  const [activeRole, setActiveRole] = useState<RoleKey>(defaultRole);

  const fetchKPIs = useCallback(async () => {
    const supabase = createClient();

    const [
      clubsRes,
      athletesRes,
      competitionsRes,
      liguesRes,
      formationsRes,
      gradePassagesRes,
      trainingSessionsRes,
      refereeAssignmentsRes,
      coachRosterRes,
    ] = await Promise.all([
      supabase.from('clubs').select('id', { count: 'exact', head: true }),
      supabase.from('athletes').select('id', { count: 'exact', head: true }),
      supabase.from('competitions').select('id, status'),
      supabase.from('ligues').select('id', { count: 'exact', head: true }),
      supabase.from('formations').select('id', { count: 'exact', head: true }),
      supabase.from('grade_passages').select('id, status:exam_result'),
      supabase.from('training_sessions').select('id', { count: 'exact', head: true }),
      supabase.from('referee_assignments').select('id', { count: 'exact', head: true }),
      supabase.from('coach_athlete_roster').select('id', { count: 'exact', head: true }),
    ]);

    const allComps = competitionsRes.data ?? [];
    const activeComps = allComps.filter((c: { status: string }) =>
      c.status === 'en cours' || c.status === 'active' || c.status === 'ongoing'
    ).length;

    const allGrades = gradePassagesRes.data ?? [];
    const passedGrades = allGrades.filter((g: { status: string }) =>
      g.status === 'passed' || g.status === 'validé' || g.status === 'reçu'
    ).length;

    setKpiData({
      totalClubs: clubsRes.count ?? 0,
      totalAthletes: athletesRes.count ?? 0,
      totalCompetitions: allComps.length,
      activeCompetitions: activeComps,
      totalLigues: liguesRes.count ?? 0,
      totalFormations: formationsRes.count ?? 0,
      totalGradePassages: allGrades.length,
      passedGradePassages: passedGrades,
      totalTrainingSessions: trainingSessionsRes.count ?? 0,
      totalRefereeAssignments: refereeAssignmentsRes.count ?? 0,
      totalCoachAthletes: coachRosterRes.count ?? 0,
    });
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchKPIs();

    // Real-time subscriptions for KPI refresh
    const supabase = createClient();
    const tables = ['clubs', 'athletes', 'competitions', 'formations', 'grade_passages', 'training_sessions', 'referee_assignments'];
    const channels = tables.map((table) =>
      supabase
        .channel(`rolekpis:${table}`)
        .on('postgres_changes', { event: '*', schema: 'public', table }, () => {
          fetchKPIs();
        })
        .subscribe()
    );

    return () => {
      channels.forEach((ch) => supabase.removeChannel(ch));
    };
  }, [fetchKPIs]);

  const config = buildRoleConfig(activeRole, kpiData);
  const RoleIcon = config.icon;

  const isSuperAdmin = profile?.isSuperAdmin ?? false;
  const userRole = profile?.role;
  const showAllTabs = isSuperAdmin || !userRole || userRole === 'federation' || userRole === 'ligue';
  const visibleRoles: RoleKey[] = showAllTabs
    ? roleOrder
    : [roleToTabKey[userRole] ?? 'Fédération'];

  return (
    <div className="bg-white rounded-xl border border-navy-100 card-shadow overflow-hidden">
      {/* Header */}
      <div className="p-5 border-b border-navy-50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h3 className="text-base font-700 text-navy-800">KPIs & Actions rapides par rôle</h3>
          <p className="text-xs text-navy-400 mt-0.5">
            {showAllTabs
              ? 'Sélectionnez un profil pour voir les indicateurs et actions associés' :'Vos indicateurs et actions personnalisés'}
          </p>
        </div>
        <span className="flex items-center gap-1.5 text-xs font-600 px-3 py-1.5 rounded-full bg-navy-50 text-navy-500 border border-navy-100">
          <Zap size={12} />
          {loading ? 'Chargement…' : 'Données en direct'}
        </span>
      </div>

      {/* Role Tabs */}
      {visibleRoles.length > 1 && (
        <div className="px-4 sm:px-5 pt-4 pb-0 border-b border-navy-50">
          <div className="tabs-scroll pb-4">
            {visibleRoles.map((role) => {
              const rc = buildRoleConfig(role, kpiData);
              const TabIcon = rc.icon;
              const isActive = activeRole === role;
              return (
                <button
                  key={role}
                  onClick={() => setActiveRole(role)}
                  data-active={isActive}
                  className={`flex items-center gap-1.5 px-3 py-2 sm:px-3.5 sm:py-2.5 rounded-lg border text-xs font-600 transition-all duration-150 min-h-[40px] ${roleTabColors[role]} ${
                    isActive
                      ? '' :'border-navy-100 text-navy-500 hover:border-navy-200 hover:bg-navy-50'
                  }`}
                >
                  <TabIcon size={13} />
                  {role}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Content */}
      <div className="p-4 sm:p-5">
        {/* Role title */}
        <div className="flex items-center gap-3 mb-4 sm:mb-5 pb-4 border-b border-navy-50">
          <div className={`p-2.5 rounded-xl ${config.badgeBg} shrink-0`}>
            <RoleIcon size={20} className={config.badgeText} />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-700 text-navy-800">{config.label}</p>
            <p className="text-xs text-navy-400">{config.description}</p>
          </div>
        </div>

        {/* KPI Grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5 sm:mb-6">
          {config.kpis.map((kpi) => {
            const KpiIcon = kpi.icon;
            return (
              <div
                key={kpi.id}
                className={`rounded-xl border ${config.accent} border-l-2 border-t border-r border-b border-navy-100 p-3 sm:p-4 bg-navy-50/30 hover:bg-navy-50 transition-colors duration-150`}
              >
                <div className="flex items-center justify-between mb-2 sm:mb-3">
                  <div className={`p-2 rounded-lg ${kpi.iconBg}`}>
                    <KpiIcon size={15} className={kpi.color} />
                  </div>
                  <span className={`text-xs font-600 px-1.5 py-0.5 rounded-full ${trendColors[kpi.trend]} hidden sm:inline-flex`}>
                    {kpi.trendLabel}
                  </span>
                </div>
                {loading ? (
                  <div className="h-6 w-12 bg-navy-100 rounded animate-pulse mb-1" />
                ) : (
                  <p className="text-base sm:text-xl font-800 text-navy-900 font-tabular leading-tight">{kpi.value}</p>
                )}
                <p className="text-xs font-600 text-navy-700 mt-0.5 leading-snug">{kpi.label}</p>
                <p className="text-xs text-navy-400 mt-0.5 hidden sm:block">{kpi.sub}</p>
                <span className={`text-xs font-600 px-1.5 py-0.5 rounded-full mt-1 inline-flex sm:hidden ${trendColors[kpi.trend]}`}>
                  {kpi.trendLabel}
                </span>
              </div>
            );
          })}
        </div>

        {/* Quick Actions */}
        <div>
          <p className="text-xs font-700 text-navy-500 uppercase tracking-wider mb-3">Actions rapides</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {config.actions.map((action) => {
              const ActionIcon = action.icon;
              return (
                <button
                  key={action.id}
                  className={`flex flex-col items-center gap-2 px-2 sm:px-3 py-3 sm:py-3.5 rounded-xl border text-center transition-all duration-150 active:scale-95 min-h-[76px] sm:min-h-[80px] ${action.bg}`}
                >
                  <div className="p-2 rounded-lg bg-white/70">
                    <ActionIcon size={16} className={action.color} />
                  </div>
                  <span className={`text-xs font-600 leading-tight ${action.color}`}>{action.label}</span>
                  <ChevronRight size={11} className="text-navy-300" />
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
