'use client';
import React, { useState, useEffect } from 'react';
import TopBar from '@/components/TopBar';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from '@/lib/next-compat/navigation';
import { ChevronRight, ChevronLeft, CheckCircle, Shield, Users, Trophy, Calendar, BarChart2, Bell, Settings, Star, Award, Zap, Target, UserCheck, ClipboardList, TrendingUp, MessageSquare, Building2, Layers, Play, SkipForward, Home, ArrowRight, Sparkles, Lock, Eye, FileText,  } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface TutorialStep {
  id: string;
  title: string;
  description: string;
  icon: React.ElementType;
  color: string;
  bg: string;
  border: string;
  features: { icon: React.ElementType; label: string; href: string }[];
  tip: string;
}

interface RoleConfig {
  label: string;
  color: string;
  bg: string;
  border: string;
  gradient: string;
  icon: React.ElementType;
  steps: TutorialStep[];
  welcomeMessage: string;
}

// ─── Role Configurations ──────────────────────────────────────────────────────

const ROLE_CONFIGS: Record<string, RoleConfig> = {
  federation: {
    label: 'Fédération',
    color: 'text-red-700',
    bg: 'bg-red-50',
    border: 'border-red-200',
    gradient: 'from-red-600 to-red-800',
    icon: Shield,
    welcomeMessage: 'Bienvenue dans l\'espace Fédération — vous disposez d\'un accès complet à toutes les fonctionnalités de la plateforme.',
    steps: [
      {
        id: 'admin',
        title: 'Administration Fédérale',
        description: 'Gérez l\'ensemble des utilisateurs, des rôles et des permissions de la fédération.',
        icon: Shield,
        color: 'text-red-700',
        bg: 'bg-red-50',
        border: 'border-red-200',
        features: [
          { icon: Users, label: 'Gestion Staff & Invitations', href: '/federation-staff-management' },
          { icon: UserCheck, label: 'Gestion des Rôles', href: '/role-management' },
          { icon: ClipboardList, label: 'Journal d\'Audit', href: '/admin-audit-log' },
          { icon: Settings, label: 'Configuration Système', href: '/federation-system-config' },
        ],
        tip: 'Commencez par inviter vos collaborateurs via "Gestion Staff Fédéral" et définissez leurs permissions.',
      },
      {
        id: 'competitions',
        title: 'Gestion des Compétitions',
        description: 'Créez, configurez et supervisez toutes les compétitions de la fédération.',
        icon: Trophy,
        color: 'text-orange-700',
        bg: 'bg-orange-50',
        border: 'border-orange-200',
        features: [
          { icon: Trophy, label: 'Définir une Compétition', href: '/competition-definition' },
          { icon: Layers, label: 'Conception Compétitions', href: '/competition-design' },
          { icon: Target, label: 'Gestion des Tableaux', href: '/live-bracket-management' },
          { icon: BarChart2, label: 'Résultats & Classements', href: '/competition-results' },
        ],
        tip: 'Définissez d\'abord les catégories et règles avant de créer vos compétitions.',
      },
      {
        id: 'athletes',
        title: 'Athlètes & Grades',
        description: 'Supervisez la base de données des athlètes, les grades et les progressions.',
        icon: Award,
        color: 'text-green-700',
        bg: 'bg-green-50',
        border: 'border-green-200',
        features: [
          { icon: Users, label: 'Gestion Athlètes', href: '/federation-athlete-management' },
          { icon: Star, label: 'Passages de Grade', href: '/passage-grades' },
          { icon: TrendingUp, label: 'Progression des Ceintures', href: '/belt-progression' },
          { icon: FileText, label: 'Export Données', href: '/admin-data-export' },
        ],
        tip: 'Utilisez l\'export CSV/PDF pour générer des rapports officiels sur les athlètes.',
      },
      {
        id: 'analytics',
        title: 'Rapports & Analytics',
        description: 'Accédez aux tableaux de bord analytiques et aux rapports fédéraux.',
        icon: BarChart2,
        color: 'text-indigo-700',
        bg: 'bg-indigo-50',
        border: 'border-indigo-200',
        features: [
          { icon: BarChart2, label: 'Analytics Fédération', href: '/federation-analytics' },
          { icon: TrendingUp, label: 'KPIs Fédération', href: '/federation-kpis' },
          { icon: FileText, label: 'Rapports Fédération', href: '/federation-reporting' },
          { icon: Eye, label: 'Tableau de Bord Admin', href: '/federation-admin-dashboard' },
        ],
        tip: 'Consultez les KPIs fédéraux chaque semaine pour suivre l\'évolution de la fédération.',
      },
    ],
  },
  ligue: {
    label: 'Ligue',
    color: 'text-blue-700',
    bg: 'bg-blue-50',
    border: 'border-blue-200',
    gradient: 'from-blue-600 to-blue-800',
    icon: Building2,
    welcomeMessage: 'Bienvenue dans l\'espace Ligue — gérez les clubs, compétitions et athlètes de votre région.',
    steps: [
      {
        id: 'clubs',
        title: 'Gestion des Clubs',
        description: 'Supervisez les clubs affiliés à votre ligue et leurs dossiers.',
        icon: Building2,
        color: 'text-blue-700',
        bg: 'bg-blue-50',
        border: 'border-blue-200',
        features: [
          { icon: Building2, label: 'Annuaire des Clubs', href: '/clubs-directory' },
          { icon: ClipboardList, label: 'Revue Dossiers Clubs', href: '/federation-dossier-review' },
          { icon: Users, label: 'Gestion des Membres', href: '/members' },
          { icon: FileText, label: 'Documents Fédéraux', href: '/federation-documents' },
        ],
        tip: 'Vérifiez régulièrement les dossiers des clubs pour maintenir la conformité.',
      },
      {
        id: 'competitions',
        title: 'Compétitions Régionales',
        description: 'Organisez et gérez les compétitions au niveau de votre ligue.',
        icon: Trophy,
        color: 'text-orange-700',
        bg: 'bg-orange-50',
        border: 'border-orange-200',
        features: [
          { icon: Trophy, label: 'Compétitions', href: '/competitions' },
          { icon: Target, label: 'Gestion des Tableaux', href: '/live-bracket-management' },
          { icon: BarChart2, label: 'Résultats Compétitions', href: '/competition-results' },
          { icon: Users, label: 'Affectation Arbitres', href: '/referee-assignment' },
        ],
        tip: 'Planifiez les compétitions régionales au moins 3 semaines à l\'avance pour permettre les inscriptions.',
      },
      {
        id: 'athletes',
        title: 'Suivi des Athlètes',
        description: 'Gérez les athlètes de votre ligue et leurs progressions.',
        icon: Award,
        color: 'text-green-700',
        bg: 'bg-green-50',
        border: 'border-green-200',
        features: [
          { icon: Users, label: 'Annuaire des Athlètes', href: '/athletes-directory' },
          { icon: Star, label: 'Passages de Grade', href: '/passage-grades' },
          { icon: TrendingUp, label: 'Progression des Ceintures', href: '/belt-progression' },
          { icon: BarChart2, label: 'Analytics Athlètes', href: '/athlete-analytics' },
        ],
        tip: 'Utilisez les filtres de l\'annuaire pour retrouver rapidement un athlète par club ou catégorie.',
      },
    ],
  },
  club: {
    label: 'Club',
    color: 'text-teal-700',
    bg: 'bg-teal-50',
    border: 'border-teal-200',
    gradient: 'from-teal-600 to-teal-800',
    icon: Building2,
    welcomeMessage: 'Bienvenue dans l\'espace Club — gérez vos athlètes, inscriptions et activités du club.',
    steps: [
      {
        id: 'dashboard',
        title: 'Tableau de Bord Club',
        description: 'Votre espace central pour gérer toutes les activités de votre club.',
        icon: Home,
        color: 'text-teal-700',
        bg: 'bg-teal-50',
        border: 'border-teal-200',
        features: [
          { icon: Home, label: 'Tableau de Bord Club', href: '/club-dashboard' },
          { icon: Eye, label: 'Vue d\'ensemble Club', href: '/club-overview' },
          { icon: Users, label: 'Gestionnaire Club', href: '/club-manager' },
          { icon: Building2, label: 'Admin Coach & Club', href: '/coach-club-admin' },
        ],
        tip: 'Consultez la vue d\'ensemble chaque matin pour suivre l\'activité de votre club.',
      },
      {
        id: 'athletes',
        title: 'Gestion des Athlètes',
        description: 'Inscrivez, suivez et gérez les athlètes de votre club.',
        icon: Users,
        color: 'text-green-700',
        bg: 'bg-green-50',
        border: 'border-green-200',
        features: [
          { icon: Users, label: 'Portail Inscription Athlète', href: '/athlete-registration-portal' },
          { icon: Star, label: 'Passages de Grade', href: '/passage-grades' },
          { icon: TrendingUp, label: 'Progression des Ceintures', href: '/belt-progression' },
          { icon: BarChart2, label: 'Stats Athlètes', href: '/athlete-stats' },
        ],
        tip: 'Utilisez le portail d\'inscription pour enregistrer rapidement de nouveaux athlètes.',
      },
      {
        id: 'competitions',
        title: 'Inscriptions aux Compétitions',
        description: 'Inscrivez vos athlètes aux compétitions et suivez leurs résultats.',
        icon: Trophy,
        color: 'text-orange-700',
        bg: 'bg-orange-50',
        border: 'border-orange-200',
        features: [
          { icon: Trophy, label: 'Inscriptions Compétition', href: '/club-competition-registration' },
          { icon: Calendar, label: 'Calendrier Compétitions', href: '/competitions-publiques' },
          { icon: BarChart2, label: 'Résultats Matchs', href: '/match-results' },
          { icon: Award, label: 'Classements & Palmarès', href: '/rankings-leaderboards' },
        ],
        tip: 'Vérifiez les délais d\'inscription avant chaque compétition pour ne pas manquer les dates limites.',
      },
    ],
  },
  coach: {
    label: 'Coach',
    color: 'text-purple-700',
    bg: 'bg-purple-50',
    border: 'border-purple-200',
    gradient: 'from-purple-600 to-purple-800',
    icon: UserCheck,
    welcomeMessage: 'Bienvenue dans l\'espace Coach — suivez vos athlètes, gérez votre équipe et analysez les performances.',
    steps: [
      {
        id: 'team',
        title: 'Gestion de l\'Équipe',
        description: 'Supervisez vos athlètes et gérez les activités de votre équipe.',
        icon: Users,
        color: 'text-purple-700',
        bg: 'bg-purple-50',
        border: 'border-purple-200',
        features: [
          { icon: Home, label: 'Espace Coach', href: '/coach-dashboard' },
          { icon: Users, label: 'Tableau de Bord Équipe', href: '/coach-team-dashboard' },
          { icon: UserCheck, label: 'Matching Coach — Athlète', href: '/coach-athlete-matching' },
          { icon: BarChart2, label: 'Résultats Athlètes', href: '/coach-athlete-results' },
        ],
        tip: 'Utilisez le matching coach-athlète pour associer vos athlètes à votre profil.',
      },
      {
        id: 'performance',
        title: 'Suivi des Performances',
        description: 'Analysez les performances de vos athlètes et suivez leur progression.',
        icon: TrendingUp,
        color: 'text-green-700',
        bg: 'bg-green-50',
        border: 'border-green-200',
        features: [
          { icon: TrendingUp, label: 'Progression des Ceintures', href: '/belt-progression' },
          { icon: BarChart2, label: 'Analytics Athlètes', href: '/athlete-analytics' },
          { icon: Star, label: 'Passages de Grade', href: '/passage-grades' },
          { icon: Trophy, label: 'Résultats Compétitions', href: '/competition-results' },
        ],
        tip: 'Consultez les analytics athlètes après chaque compétition pour ajuster votre entraînement.',
      },
      {
        id: 'competitions',
        title: 'Compétitions & Inscriptions',
        description: 'Gérez les inscriptions de vos athlètes aux compétitions.',
        icon: Trophy,
        color: 'text-orange-700',
        bg: 'bg-orange-50',
        border: 'border-orange-200',
        features: [
          { icon: Calendar, label: 'Calendrier Compétitions', href: '/competitions-publiques' },
          { icon: Trophy, label: 'Compétitions & Inscriptions', href: '/competition-registration-hub' },
          { icon: BarChart2, label: 'Résultats Matchs', href: '/match-results' },
          { icon: Award, label: 'Classements', href: '/rankings-leaderboards' },
        ],
        tip: 'Inscrivez vos athlètes aux compétitions dès l\'ouverture des inscriptions pour garantir leur place.',
      },
    ],
  },
  arbitre: {
    label: 'Arbitre',
    color: 'text-amber-700',
    bg: 'bg-amber-50',
    border: 'border-amber-200',
    gradient: 'from-amber-600 to-amber-800',
    icon: Target,
    welcomeMessage: 'Bienvenue dans l\'espace Arbitre — accédez à vos désignations, interfaces de scoring et résultats.',
    steps: [
      {
        id: 'scoring',
        title: 'Interface de Scoring',
        description: 'Accédez aux interfaces de saisie des scores et de gestion des matchs.',
        icon: Target,
        color: 'text-amber-700',
        bg: 'bg-amber-50',
        border: 'border-amber-200',
        features: [
          { icon: Home, label: 'Espace Arbitre', href: '/referee-dashboard' },
          { icon: Target, label: 'Interface Scoring', href: '/referee-scoring' },
          { icon: ClipboardList, label: 'Saisie Scores', href: '/match-scoring-input' },
          { icon: Eye, label: 'Tableau de Bord Live', href: '/live-match-dashboard' },
        ],
        tip: 'Familiarisez-vous avec l\'interface de scoring avant votre première désignation.',
      },
      {
        id: 'competitions',
        title: 'Désignations & Compétitions',
        description: 'Consultez vos désignations et les compétitions auxquelles vous participez.',
        icon: Calendar,
        color: 'text-orange-700',
        bg: 'bg-orange-50',
        border: 'border-orange-200',
        features: [
          { icon: Calendar, label: 'Compétitions', href: '/competitions' },
          { icon: BarChart2, label: 'Résultats Matchs', href: '/match-results' },
          { icon: Trophy, label: 'Résultats & Palmarès', href: '/match-outcomes' },
          { icon: Award, label: 'Classements', href: '/rankings-leaderboards' },
        ],
        tip: 'Vérifiez vos désignations 48h avant chaque compétition pour confirmer votre présence.',
      },
    ],
  },
  maitre: {
    label: 'Maître',
    color: 'text-orange-700',
    bg: 'bg-orange-50',
    border: 'border-orange-200',
    gradient: 'from-orange-600 to-orange-800',
    icon: Star,
    welcomeMessage: 'Bienvenue dans l\'espace Maître — gérez les passages de grade et la progression des athlètes.',
    steps: [
      {
        id: 'grades',
        title: 'Gestion des Grades',
        description: 'Supervisez les passages de grade et validez les progressions des athlètes.',
        icon: Star,
        color: 'text-orange-700',
        bg: 'bg-orange-50',
        border: 'border-orange-200',
        features: [
          { icon: Star, label: 'Passages de Grade', href: '/passage-grades' },
          { icon: TrendingUp, label: 'Progression des Ceintures', href: '/belt-progression' },
          { icon: Award, label: 'Gestion des Ceintures', href: '/belt-management' },
          { icon: Users, label: 'Annuaire des Athlètes', href: '/athletes-directory' },
        ],
        tip: 'Enregistrez les résultats des passages de grade immédiatement après les examens.',
      },
      {
        id: 'athletes',
        title: 'Suivi des Athlètes',
        description: 'Suivez la progression et les performances des athlètes.',
        icon: Users,
        color: 'text-green-700',
        bg: 'bg-green-50',
        border: 'border-green-200',
        features: [
          { icon: Users, label: 'Profils Athlètes', href: '/athlete-profiles' },
          { icon: BarChart2, label: 'Stats Athlètes', href: '/athlete-stats' },
          { icon: Trophy, label: 'Résultats Compétitions', href: '/competition-results' },
          { icon: Calendar, label: 'Événements', href: '/events' },
        ],
        tip: 'Consultez les profils athlètes pour avoir une vue complète de leur parcours.',
      },
    ],
  },
  athlete: {
    label: 'Athlète',
    color: 'text-green-700',
    bg: 'bg-green-50',
    border: 'border-green-200',
    gradient: 'from-green-600 to-green-800',
    icon: Award,
    welcomeMessage: 'Bienvenue dans votre espace Athlète — suivez vos performances, résultats et progression de ceinture.',
    steps: [
      {
        id: 'profile',
        title: 'Mon Profil & Tableau de Bord',
        description: 'Accédez à votre profil personnel, vos statistiques et votre tableau de bord.',
        icon: Award,
        color: 'text-green-700',
        bg: 'bg-green-50',
        border: 'border-green-200',
        features: [
          { icon: Home, label: 'Mon Espace Athlète', href: '/athlete-dashboard' },
          { icon: Award, label: 'Tableau de Bord Personnel', href: '/athlete-personal-dashboard' },
          { icon: Users, label: 'Mon Profil Athlète', href: '/athlete-my-profile' },
          { icon: Eye, label: 'Portail Athlète', href: '/athlete-portal' },
        ],
        tip: 'Complétez votre profil dès votre première connexion pour accéder à toutes les fonctionnalités.',
      },
      {
        id: 'competitions',
        title: 'Compétitions & Résultats',
        description: 'Inscrivez-vous aux compétitions et consultez vos résultats.',
        icon: Trophy,
        color: 'text-orange-700',
        bg: 'bg-orange-50',
        border: 'border-orange-200',
        features: [
          { icon: Calendar, label: 'Calendrier Compétitions', href: '/competitions-publiques' },
          { icon: Trophy, label: 'Tableau de Bord Compétition', href: '/athlete-competition-dashboard' },
          { icon: BarChart2, label: 'Résultats Matchs', href: '/match-results' },
          { icon: Award, label: 'Classements & Palmarès', href: '/rankings-leaderboards' },
        ],
        tip: 'Consultez le calendrier des compétitions pour planifier vos inscriptions à l\'avance.',
      },
      {
        id: 'progression',
        title: 'Progression & Grades',
        description: 'Suivez votre progression de ceinture et vos passages de grade.',
        icon: TrendingUp,
        color: 'text-indigo-700',
        bg: 'bg-indigo-50',
        border: 'border-indigo-200',
        features: [
          { icon: TrendingUp, label: 'Progression des Ceintures', href: '/belt-progression' },
          { icon: Star, label: 'Passages de Grade', href: '/passage-grades' },
          { icon: BarChart2, label: 'Analytics Athlète', href: '/athlete-analytics' },
          { icon: Trophy, label: 'Stats Athlète', href: '/athlete-stats' },
        ],
        tip: 'Vérifiez votre progression de ceinture après chaque passage de grade pour voir votre avancement.',
      },
    ],
  },
};

const DEFAULT_ROLE_CONFIG = ROLE_CONFIGS['athlete'];

// ─── Common Features (all roles) ─────────────────────────────────────────────

const COMMON_FEATURES = [
  { icon: Bell, label: 'Centre de Notifications', href: '/notifications', description: 'Alertes résultats, mises à jour compétitions, événements' },
  { icon: MessageSquare, label: 'Messagerie', href: '/messaging', description: 'Communication directe avec les membres de la fédération' },
  { icon: Settings, label: 'Paramètres du Compte', href: '/account-settings', description: 'Gérez votre profil, sécurité et préférences' },
  { icon: Home, label: 'Tableau de Bord Principal', href: '/home-dashboard', description: 'Vue d\'ensemble personnalisée selon votre rôle' },
];

// ─── Component ────────────────────────────────────────────────────────────────

export default function FirstLoginTutorialPage() {
  const { profile, loading } = useAuth();
  const router = useRouter();
  const [currentStep, setCurrentStep] = useState(0);
  const [completedSteps, setCompletedSteps] = useState<Set<number>>(new Set());
  const [showCommonFeatures, setShowCommonFeatures] = useState(false);

  const roleKey = profile?.role ?? 'athlete';
  const roleConfig = ROLE_CONFIGS[roleKey] ?? DEFAULT_ROLE_CONFIG;
  const steps = roleConfig.steps;
  const totalSteps = steps.length + 1; // +1 for common features step

  const isLastStep = currentStep === totalSteps - 1;
  const isCommonStep = currentStep === steps.length;

  const handleNext = () => {
    setCompletedSteps((prev) => new Set([...prev, currentStep]));
    if (isLastStep) {
      router.push('/home-dashboard');
    } else {
      setCurrentStep((s) => s + 1);
    }
  };

  const handlePrev = () => {
    if (currentStep > 0) setCurrentStep((s) => s - 1);
  };

  const handleSkip = () => {
    router.push('/home-dashboard');
  };

  const handleStepClick = (idx: number) => {
    setCurrentStep(idx);
  };

  const progressPercent = Math.round(((currentStep) / (totalSteps - 1)) * 100);

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-primary-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-gray-500">Chargement...</p>
        </div>
      </div>
    );
  }

  const RoleIcon = roleConfig.icon;
  const currentStepData = isCommonStep ? null : steps[currentStep];

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />

      <div className="max-w-5xl mx-auto px-4 py-8">

        {/* ── Header ── */}
        <div className={`rounded-2xl bg-gradient-to-r ${roleConfig.gradient} p-6 mb-8 text-white shadow-lg`}>
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-xl bg-white/20 flex items-center justify-center flex-shrink-0">
                <RoleIcon className="w-7 h-7 text-white" />
              </div>
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <Sparkles className="w-4 h-4 text-white/80" />
                  <span className="text-sm font-medium text-white/80 uppercase tracking-wider">Première Connexion</span>
                </div>
                <h1 className="text-2xl font-bold text-white">
                  Bienvenue, {profile?.fullName?.split(' ')[0] ?? 'Utilisateur'} !
                </h1>
                <p className="text-white/80 text-sm mt-1 max-w-xl">{roleConfig.welcomeMessage}</p>
              </div>
            </div>
            <button
              onClick={handleSkip}
              className="flex items-center gap-1.5 text-white/70 hover:text-white text-sm transition-colors flex-shrink-0 mt-1"
            >
              <SkipForward className="w-4 h-4" />
              Passer
            </button>
          </div>

          {/* Progress bar */}
          <div className="mt-5">
            <div className="flex items-center justify-between text-xs text-white/70 mb-2">
              <span>Étape {currentStep + 1} sur {totalSteps}</span>
              <span>{progressPercent}% complété</span>
            </div>
            <div className="h-1.5 bg-white/20 rounded-full overflow-hidden">
              <div
                className="h-full bg-white rounded-full transition-all duration-500"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">

          {/* ── Sidebar Steps ── */}
          <div className="lg:col-span-1">
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-gray-100">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Navigation</p>
              </div>
              <div className="p-2">
                {steps.map((step, idx) => {
                  const StepIcon = step.icon;
                  const isActive = currentStep === idx;
                  const isDone = completedSteps.has(idx);
                  return (
                    <button
                      key={step.id}
                      onClick={() => handleStepClick(idx)}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-all mb-1 ${
                        isActive
                          ? `${step.bg} ${step.border} border`
                          : 'hover:bg-gray-50 border border-transparent'
                      }`}
                    >
                      <div className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 ${
                        isDone ? 'bg-green-100' : isActive ? step.bg : 'bg-gray-100'
                      }`}>
                        {isDone
                          ? <CheckCircle className="w-4 h-4 text-green-600" />
                          : <StepIcon className={`w-4 h-4 ${isActive ? step.color : 'text-gray-400'}`} />
                        }
                      </div>
                      <span className={`text-sm font-medium leading-tight ${
                        isActive ? step.color : isDone ? 'text-green-700' : 'text-gray-600'
                      }`}>
                        {step.title}
                      </span>
                    </button>
                  );
                })}

                {/* Common features step */}
                <button
                  onClick={() => handleStepClick(steps.length)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-all mb-1 ${
                    isCommonStep
                      ? 'bg-slate-50 border border-slate-200' :'hover:bg-gray-50 border border-transparent'
                  }`}
                >
                  <div className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 ${
                    completedSteps.has(steps.length) ? 'bg-green-100' : isCommonStep ? 'bg-slate-100' : 'bg-gray-100'
                  }`}>
                    {completedSteps.has(steps.length)
                      ? <CheckCircle className="w-4 h-4 text-green-600" />
                      : <Zap className={`w-4 h-4 ${isCommonStep ? 'text-slate-600' : 'text-gray-400'}`} />
                    }
                  </div>
                  <span className={`text-sm font-medium leading-tight ${
                    isCommonStep ? 'text-slate-700' : completedSteps.has(steps.length) ? 'text-green-700' : 'text-gray-600'
                  }`}>
                    Outils Communs
                  </span>
                </button>
              </div>
            </div>

            {/* Role badge */}
            <div className={`mt-4 rounded-xl ${roleConfig.bg} ${roleConfig.border} border p-4`}>
              <div className="flex items-center gap-2 mb-2">
                <Lock className={`w-4 h-4 ${roleConfig.color}`} />
                <span className={`text-xs font-semibold ${roleConfig.color} uppercase tracking-wider`}>Votre Rôle</span>
              </div>
              <p className={`text-sm font-bold ${roleConfig.color}`}>{roleConfig.label}</p>
              <p className="text-xs text-gray-500 mt-1">
                Accès personnalisé selon votre rôle dans la fédération.
              </p>
            </div>
          </div>

          {/* ── Main Content ── */}
          <div className="lg:col-span-3 space-y-5">

            {/* Role-specific step */}
            {!isCommonStep && currentStepData && (
              <>
                {/* Step header */}
                <div className={`bg-white rounded-xl border ${currentStepData.border} shadow-sm p-6`}>
                  <div className="flex items-start gap-4">
                    <div className={`w-12 h-12 rounded-xl ${currentStepData.bg} flex items-center justify-center flex-shrink-0`}>
                      {React.createElement(currentStepData.icon, { className: `w-6 h-6 ${currentStepData.color}` })}
                    </div>
                    <div>
                      <h2 className="text-xl font-bold text-gray-900">{currentStepData.title}</h2>
                      <p className="text-gray-500 text-sm mt-1">{currentStepData.description}</p>
                    </div>
                  </div>
                </div>

                {/* Features grid */}
                <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
                  <h3 className="text-sm font-semibold text-gray-700 mb-4 flex items-center gap-2">
                    <Play className="w-4 h-4 text-gray-400" />
                    Fonctionnalités clés
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {currentStepData.features.map((feature, idx) => {
                      const FIcon = feature.icon;
                      return (
                        <a
                          key={idx}
                          href={feature.href}
                          className={`flex items-center gap-3 p-4 rounded-xl border ${currentStepData.border} ${currentStepData.bg} hover:shadow-md transition-all group`}
                        >
                          <div className={`w-9 h-9 rounded-lg bg-white border ${currentStepData.border} flex items-center justify-center flex-shrink-0 shadow-sm`}>
                            <FIcon className={`w-4 h-4 ${currentStepData.color}`} />
                          </div>
                          <span className={`text-sm font-medium ${currentStepData.color} flex-1 leading-tight`}>{feature.label}</span>
                          <ArrowRight className={`w-4 h-4 ${currentStepData.color} opacity-0 group-hover:opacity-100 transition-opacity`} />
                        </a>
                      );
                    })}
                  </div>
                </div>

                {/* Tip */}
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-amber-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                    <Sparkles className="w-4 h-4 text-amber-600" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-amber-700 uppercase tracking-wider mb-1">Conseil</p>
                    <p className="text-sm text-amber-800">{currentStepData.tip}</p>
                  </div>
                </div>
              </>
            )}

            {/* Common features step */}
            {isCommonStep && (
              <>
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
                  <div className="flex items-start gap-4">
                    <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center flex-shrink-0">
                      <Zap className="w-6 h-6 text-slate-600" />
                    </div>
                    <div>
                      <h2 className="text-xl font-bold text-gray-900">Outils Disponibles pour Tous</h2>
                      <p className="text-gray-500 text-sm mt-1">Ces fonctionnalités sont accessibles à tous les utilisateurs de la plateforme, quel que soit votre rôle.</p>
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
                  <h3 className="text-sm font-semibold text-gray-700 mb-4 flex items-center gap-2">
                    <Layers className="w-4 h-4 text-gray-400" />
                    Fonctionnalités communes
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {COMMON_FEATURES.map((feature, idx) => {
                      const FIcon = feature.icon;
                      return (
                        <a
                          key={idx}
                          href={feature.href}
                          className="flex items-start gap-4 p-4 rounded-xl border border-gray-200 hover:border-slate-300 hover:shadow-md transition-all group bg-gray-50 hover:bg-white"
                        >
                          <div className="w-10 h-10 rounded-xl bg-white border border-gray-200 flex items-center justify-center flex-shrink-0 shadow-sm">
                            <FIcon className="w-5 h-5 text-slate-600" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-sm font-semibold text-gray-800">{feature.label}</p>
                              <ArrowRight className="w-4 h-4 text-gray-400 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0" />
                            </div>
                            <p className="text-xs text-gray-500 mt-0.5 leading-relaxed">{feature.description}</p>
                          </div>
                        </a>
                      );
                    })}
                  </div>
                </div>

                <div className="bg-green-50 border border-green-200 rounded-xl p-5 flex items-start gap-4">
                  <div className="w-10 h-10 rounded-xl bg-green-100 flex items-center justify-center flex-shrink-0">
                    <CheckCircle className="w-5 h-5 text-green-600" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-green-800 mb-1">Vous êtes prêt !</p>
                    <p className="text-sm text-green-700">
                      Vous avez parcouru toutes les fonctionnalités clés de votre espace. Cliquez sur "Accéder au Tableau de Bord" pour commencer à utiliser la plateforme.
                    </p>
                  </div>
                </div>
              </>
            )}

            {/* Navigation buttons */}
            <div className="flex items-center justify-between pt-2">
              <button
                onClick={handlePrev}
                disabled={currentStep === 0}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl border border-gray-200 text-gray-600 text-sm font-medium hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
              >
                <ChevronLeft className="w-4 h-4" />
                Précédent
              </button>

              <div className="flex items-center gap-2">
                {Array.from({ length: totalSteps }).map((_, idx) => (
                  <button
                    key={idx}
                    onClick={() => handleStepClick(idx)}
                    className={`rounded-full transition-all ${
                      idx === currentStep
                        ? 'w-6 h-2.5 bg-primary-600'
                        : completedSteps.has(idx)
                        ? 'w-2.5 h-2.5 bg-green-400' :'w-2.5 h-2.5 bg-gray-300 hover:bg-gray-400'
                    }`}
                  />
                ))}
              </div>

              <button
                onClick={handleNext}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold transition-all shadow-sm ${
                  isLastStep
                    ? 'bg-green-600 hover:bg-green-700 text-white' :'bg-primary-600 hover:bg-primary-700 text-white'
                }`}
              >
                {isLastStep ? (
                  <>
                    <Home className="w-4 h-4" />
                    Accéder au Tableau de Bord
                  </>
                ) : (
                  <>
                    Suivant
                    <ChevronRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
