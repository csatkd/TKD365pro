'use client';
import React, { useState, useEffect } from 'react';
import TopBar from '@/components/TopBar';
import Link from '@/lib/next-compat/link';
import { useAuth } from '@/contexts/AuthContext';
import { Shield, Users, Trophy, BarChart2, Settings, CheckCircle2, Circle, ChevronRight, ChevronDown, ChevronUp, ArrowRight, Lock, Unlock, BookOpen, HelpCircle, ExternalLink, Star, Award, Building2, FileText, Bell, Key, Layers, Target, TrendingUp, UserCheck, ClipboardList, Zap, MessageSquare, Calendar, AlertCircle, CheckCheck, Play, Lightbulb, Download, Mail,  } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type StaffRole = 'federation' | 'ligue' | 'club' | 'arbitre' | 'coach' | 'maitre';

interface Permission {
  id: string;
  label: string;
  description: string;
  icon: React.ElementType;
  granted: boolean;
  category: string;
}

interface WalkthroughStep {
  id: string;
  title: string;
  description: string;
  icon: React.ElementType;
  color: string;
  bg: string;
  border: string;
  actions: { label: string; href: string; icon: React.ElementType; primary?: boolean }[];
  tip: string;
  estimatedTime: string;
}

interface HelpResource {
  id: string;
  title: string;
  description: string;
  icon: React.ElementType;
  href: string;
  tag: string;
  tagColor: string;
}

interface RoleSetupConfig {
  label: string;
  gradient: string;
  icon: React.ElementType;
  color: string;
  bg: string;
  border: string;
  description: string;
  permissions: Permission[];
  walkthroughSteps: WalkthroughStep[];
}

// ─── Role Configurations ──────────────────────────────────────────────────────

const ROLE_CONFIGS: Record<StaffRole, RoleSetupConfig> = {
  federation: {
    label: 'Staff Fédération',
    gradient: 'from-red-700 via-red-600 to-rose-600',
    icon: Shield,
    color: 'text-red-700',
    bg: 'bg-red-50',
    border: 'border-red-200',
    description: 'Accès complet à toutes les fonctionnalités de gestion fédérale, compétitions, athlètes et rapports.',
    permissions: [
      { id: 'p1', label: 'Gestion des Compétitions', description: 'Créer, modifier et superviser toutes les compétitions', icon: Trophy, granted: true, category: 'Compétitions' },
      { id: 'p2', label: 'Gestion des Athlètes', description: 'Accès complet à la base de données athlètes', icon: Users, granted: true, category: 'Athlètes' },
      { id: 'p3', label: 'Gestion du Staff', description: 'Inviter et gérer les membres du staff', icon: UserCheck, granted: true, category: 'Administration' },
      { id: 'p4', label: 'Rapports & Analytics', description: 'Accès aux tableaux de bord et exports', icon: BarChart2, granted: true, category: 'Rapports' },
      { id: 'p5', label: 'Gestion des Grades', description: 'Valider et gérer les passages de grade', icon: Award, granted: true, category: 'Grades' },
      { id: 'p6', label: 'Gestion des Clubs', description: 'Superviser les clubs affiliés', icon: Building2, granted: true, category: 'Clubs' },
      { id: 'p7', label: 'Configuration Système', description: 'Paramètres et configuration de la plateforme', icon: Settings, granted: true, category: 'Administration' },
      { id: 'p8', label: 'Export de Données', description: 'Exporter toutes les données fédérales', icon: Download, granted: true, category: 'Rapports' },
    ],
    walkthroughSteps: [
      {
        id: 'step1',
        title: 'Configurer votre profil',
        description: 'Complétez votre profil avec vos informations personnelles, photo et coordonnées pour que vos collègues puissent vous identifier.',
        icon: UserCheck,
        color: 'text-red-700',
        bg: 'bg-red-50',
        border: 'border-red-200',
        actions: [
          { label: 'Mon Profil Personnel', href: '/personal-profile', icon: UserCheck, primary: true },
          { label: 'Paramètres du Compte', href: '/account-settings', icon: Settings },
        ],
        tip: 'Un profil complet renforce la confiance avec les clubs et athlètes.',
        estimatedTime: '5 min',
      },
      {
        id: 'step2',
        title: 'Inviter votre équipe',
        description: 'Ajoutez les membres de votre équipe fédérale en leur envoyant des invitations avec les rôles et permissions appropriés.',
        icon: Users,
        color: 'text-blue-700',
        bg: 'bg-blue-50',
        border: 'border-blue-200',
        actions: [
          { label: 'Gestion Staff Fédéral', href: '/federation-staff-management', icon: Users, primary: true },
          { label: 'Comptes Staff Fédéraux', href: '/federation-staff-accounts', icon: Key },
        ],
        tip: 'Définissez les permissions de chaque membre avant d\'envoyer l\'invitation.',
        estimatedTime: '10 min',
      },
      {
        id: 'step3',
        title: 'Configurer les compétitions',
        description: 'Créez vos premières compétitions, définissez les catégories d\'âge et de poids, et configurez les règles de votre fédération.',
        icon: Trophy,
        color: 'text-orange-700',
        bg: 'bg-orange-50',
        border: 'border-orange-200',
        actions: [
          { label: 'Créer une Compétition', href: '/competition-setup', icon: Trophy, primary: true },
          { label: 'Catégories Âges & Poids', href: '/age-weight-categories', icon: Layers },
          { label: 'Conception Compétitions', href: '/competition-design', icon: Target },
        ],
        tip: 'Définissez d\'abord les catégories et règles avant de créer vos compétitions.',
        estimatedTime: '20 min',
      },
      {
        id: 'step4',
        title: 'Importer les athlètes',
        description: 'Importez votre base de données d\'athlètes via CSV ou ajoutez-les manuellement pour commencer à gérer les inscriptions.',
        icon: Download,
        color: 'text-green-700',
        bg: 'bg-green-50',
        border: 'border-green-200',
        actions: [
          { label: 'Import CSV Fédération', href: '/federation-csv-import', icon: Download, primary: true },
          { label: 'Gestion Athlètes', href: '/federation-athlete-management', icon: Users },
        ],
        tip: 'Utilisez le modèle CSV fourni pour éviter les erreurs d\'importation.',
        estimatedTime: '15 min',
      },
      {
        id: 'step5',
        title: 'Activer les notifications',
        description: 'Configurez vos préférences de notifications pour rester informé des inscriptions, paiements et soumissions en temps réel.',
        icon: Bell,
        color: 'text-purple-700',
        bg: 'bg-purple-50',
        border: 'border-purple-200',
        actions: [
          { label: 'Hub Alertes Fédération', href: '/federation-notification-hub', icon: Bell, primary: true },
          { label: 'Centre de Notifications', href: '/notifications', icon: Bell },
        ],
        tip: 'Activez les alertes urgentes pour ne jamais manquer une action critique.',
        estimatedTime: '5 min',
      },
      {
        id: 'step6',
        title: 'Explorer les rapports',
        description: 'Familiarisez-vous avec les tableaux de bord analytiques et les outils de reporting pour piloter votre fédération.',
        icon: BarChart2,
        color: 'text-indigo-700',
        bg: 'bg-indigo-50',
        border: 'border-indigo-200',
        actions: [
          { label: 'Vue d\'ensemble Fédérale', href: '/federation-overview-dashboard', icon: BarChart2, primary: true },
          { label: 'KPIs Fédération', href: '/federation-kpis', icon: TrendingUp },
          { label: 'Rapports Fédération', href: '/federation-reports', icon: FileText },
        ],
        tip: 'Consultez les KPIs chaque semaine pour suivre l\'évolution de la fédération.',
        estimatedTime: '10 min',
      },
    ],
  },
  ligue: {
    label: 'Staff Ligue',
    gradient: 'from-blue-700 via-blue-600 to-sky-600',
    icon: Building2,
    color: 'text-blue-700',
    bg: 'bg-blue-50',
    border: 'border-blue-200',
    description: 'Gérez les clubs, compétitions régionales et athlètes de votre ligue.',
    permissions: [
      { id: 'p1', label: 'Gestion des Clubs Régionaux', description: 'Superviser les clubs de votre ligue', icon: Building2, granted: true, category: 'Clubs' },
      { id: 'p2', label: 'Compétitions Régionales', description: 'Organiser les compétitions de ligue', icon: Trophy, granted: true, category: 'Compétitions' },
      { id: 'p3', label: 'Suivi des Athlètes', description: 'Accès aux athlètes de la ligue', icon: Users, granted: true, category: 'Athlètes' },
      { id: 'p4', label: 'Rapports Régionaux', description: 'Rapports et exports de la ligue', icon: BarChart2, granted: true, category: 'Rapports' },
      { id: 'p5', label: 'Revue des Dossiers', description: 'Valider les dossiers des clubs', icon: ClipboardList, granted: true, category: 'Administration' },
      { id: 'p6', label: 'Gestion des Grades', description: 'Superviser les passages de grade', icon: Award, granted: true, category: 'Grades' },
      { id: 'p7', label: 'Export Données Ligue', description: 'Exporter les données de la ligue', icon: Download, granted: true, category: 'Rapports' },
      { id: 'p8', label: 'Configuration Système', description: 'Paramètres fédéraux globaux', icon: Settings, granted: false, category: 'Administration' },
    ],
    walkthroughSteps: [
      {
        id: 'step1',
        title: 'Configurer votre profil',
        description: 'Complétez votre profil de ligue avec vos informations et coordonnées.',
        icon: UserCheck,
        color: 'text-blue-700',
        bg: 'bg-blue-50',
        border: 'border-blue-200',
        actions: [
          { label: 'Mon Profil Personnel', href: '/personal-profile', icon: UserCheck, primary: true },
        ],
        tip: 'Ajoutez votre région et vos coordonnées pour faciliter la communication.',
        estimatedTime: '5 min',
      },
      {
        id: 'step2',
        title: 'Gérer les clubs affiliés',
        description: 'Consultez et gérez les clubs affiliés à votre ligue, vérifiez leurs dossiers et leur conformité.',
        icon: Building2,
        color: 'text-teal-700',
        bg: 'bg-teal-50',
        border: 'border-teal-200',
        actions: [
          { label: 'Annuaire des Clubs', href: '/clubs-directory', icon: Building2, primary: true },
          { label: 'Revue Dossiers Clubs', href: '/federation-dossier-review', icon: ClipboardList },
        ],
        tip: 'Vérifiez régulièrement les dossiers des clubs pour maintenir la conformité.',
        estimatedTime: '10 min',
      },
      {
        id: 'step3',
        title: 'Organiser les compétitions',
        description: 'Créez et gérez les compétitions régionales de votre ligue.',
        icon: Trophy,
        color: 'text-orange-700',
        bg: 'bg-orange-50',
        border: 'border-orange-200',
        actions: [
          { label: 'Compétitions', href: '/competitions', icon: Trophy, primary: true },
          { label: 'Affectation Arbitres', href: '/referee-assignment', icon: UserCheck },
        ],
        tip: 'Planifiez les compétitions au moins 3 semaines à l\'avance.',
        estimatedTime: '15 min',
      },
      {
        id: 'step4',
        title: 'Suivre les athlètes',
        description: 'Accédez à l\'annuaire des athlètes de votre ligue et suivez leurs progressions.',
        icon: Users,
        color: 'text-green-700',
        bg: 'bg-green-50',
        border: 'border-green-200',
        actions: [
          { label: 'Annuaire des Athlètes', href: '/athletes-directory', icon: Users, primary: true },
          { label: 'Passages de Grade', href: '/passage-grades', icon: Award },
        ],
        tip: 'Utilisez les filtres pour retrouver rapidement un athlète par club ou catégorie.',
        estimatedTime: '10 min',
      },
    ],
  },
  club: {
    label: 'Staff Club',
    gradient: 'from-teal-700 via-teal-600 to-cyan-600',
    icon: Building2,
    color: 'text-teal-700',
    bg: 'bg-teal-50',
    border: 'border-teal-200',
    description: 'Gérez vos athlètes, inscriptions aux compétitions et activités du club.',
    permissions: [
      { id: 'p1', label: 'Gestion des Athlètes du Club', description: 'Gérer les athlètes de votre club', icon: Users, granted: true, category: 'Athlètes' },
      { id: 'p2', label: 'Inscriptions Compétitions', description: 'Inscrire les athlètes aux compétitions', icon: Trophy, granted: true, category: 'Compétitions' },
      { id: 'p3', label: 'Suivi des Grades', description: 'Suivre les progressions de grade', icon: Award, granted: true, category: 'Grades' },
      { id: 'p4', label: 'Rapports Club', description: 'Rapports et statistiques du club', icon: BarChart2, granted: true, category: 'Rapports' },
      { id: 'p5', label: 'Gestion des Paiements', description: 'Suivre les paiements et frais', icon: FileText, granted: true, category: 'Finance' },
      { id: 'p6', label: 'Compétitions Régionales', description: 'Accès aux compétitions de ligue', icon: Trophy, granted: true, category: 'Compétitions' },
      { id: 'p7', label: 'Gestion Staff Fédéral', description: 'Inviter des membres du staff', icon: UserCheck, granted: false, category: 'Administration' },
      { id: 'p8', label: 'Configuration Système', description: 'Paramètres fédéraux globaux', icon: Settings, granted: false, category: 'Administration' },
    ],
    walkthroughSteps: [
      {
        id: 'step1',
        title: 'Configurer votre club',
        description: 'Complétez le profil de votre club et vérifiez que toutes les informations sont à jour.',
        icon: Building2,
        color: 'text-teal-700',
        bg: 'bg-teal-50',
        border: 'border-teal-200',
        actions: [
          { label: 'Vue d\'ensemble Club', href: '/club-overview', icon: Building2, primary: true },
          { label: 'Gestionnaire Club', href: '/club-manager', icon: Settings },
        ],
        tip: 'Un profil club complet facilite les inscriptions et la communication.',
        estimatedTime: '5 min',
      },
      {
        id: 'step2',
        title: 'Ajouter vos athlètes',
        description: 'Importez ou ajoutez manuellement les athlètes de votre club.',
        icon: Users,
        color: 'text-green-700',
        bg: 'bg-green-50',
        border: 'border-green-200',
        actions: [
          { label: 'Gestion des Athlètes', href: '/athlete-management', icon: Users, primary: true },
          { label: 'Import Athlètes', href: '/staff-athlete-import', icon: Download },
        ],
        tip: 'Utilisez l\'import CSV pour ajouter plusieurs athlètes en une seule fois.',
        estimatedTime: '15 min',
      },
      {
        id: 'step3',
        title: 'Inscrire aux compétitions',
        description: 'Inscrivez vos athlètes aux compétitions disponibles.',
        icon: Trophy,
        color: 'text-orange-700',
        bg: 'bg-orange-50',
        border: 'border-orange-200',
        actions: [
          { label: 'Inscriptions Compétition', href: '/club-competition-registration', icon: Trophy, primary: true },
          { label: 'Portail Compétitions Club', href: '/clubs-competition-portal', icon: Layers },
        ],
        tip: 'Vérifiez les catégories de poids avant d\'inscrire vos athlètes.',
        estimatedTime: '10 min',
      },
    ],
  },
  arbitre: {
    label: 'Arbitre',
    gradient: 'from-amber-700 via-amber-600 to-yellow-600',
    icon: Star,
    color: 'text-amber-700',
    bg: 'bg-amber-50',
    border: 'border-amber-200',
    description: 'Accédez à vos affectations, outils de scoring et certifications d\'arbitrage.',
    permissions: [
      { id: 'p1', label: 'Interface de Scoring', description: 'Saisir les scores en temps réel', icon: Target, granted: true, category: 'Compétitions' },
      { id: 'p2', label: 'Affectations Arbitre', description: 'Voir vos affectations aux compétitions', icon: Calendar, granted: true, category: 'Compétitions' },
      { id: 'p3', label: 'Résultats des Matchs', description: 'Accès aux résultats et historiques', icon: BarChart2, granted: true, category: 'Rapports' },
      { id: 'p4', label: 'Profil & Certifications', description: 'Gérer votre profil d\'arbitre', icon: Award, granted: true, category: 'Profil' },
      { id: 'p5', label: 'Gestion des Athlètes', description: 'Accès à la base de données athlètes', icon: Users, granted: false, category: 'Athlètes' },
      { id: 'p6', label: 'Configuration Système', description: 'Paramètres fédéraux globaux', icon: Settings, granted: false, category: 'Administration' },
    ],
    walkthroughSteps: [
      {
        id: 'step1',
        title: 'Compléter votre profil arbitre',
        description: 'Ajoutez vos certifications, niveau d\'arbitrage et disponibilités.',
        icon: UserCheck,
        color: 'text-amber-700',
        bg: 'bg-amber-50',
        border: 'border-amber-200',
        actions: [
          { label: 'Mon Profil Personnel', href: '/personal-profile', icon: UserCheck, primary: true },
          { label: 'Staff Juges & Certifications', href: '/judge-staff', icon: Award },
        ],
        tip: 'Mettez à jour vos certifications pour être affecté aux compétitions appropriées.',
        estimatedTime: '5 min',
      },
      {
        id: 'step2',
        title: 'Consulter vos affectations',
        description: 'Vérifiez vos affectations aux prochaines compétitions et confirmez votre disponibilité.',
        icon: Calendar,
        color: 'text-blue-700',
        bg: 'bg-blue-50',
        border: 'border-blue-200',
        actions: [
          { label: 'Espace Arbitre', href: '/referee-dashboard', icon: Star, primary: true },
          { label: 'Compétitions & Scores', href: '/referee-competition-hub', icon: Trophy },
        ],
        tip: 'Confirmez vos affectations au moins 48h avant la compétition.',
        estimatedTime: '5 min',
      },
      {
        id: 'step3',
        title: 'Maîtriser l\'interface de scoring',
        description: 'Familiarisez-vous avec l\'interface de saisie des scores en temps réel.',
        icon: Target,
        color: 'text-green-700',
        bg: 'bg-green-50',
        border: 'border-green-200',
        actions: [
          { label: 'Interface Scoring', href: '/referee-scoring', icon: Target, primary: true },
          { label: 'Saisie Scores', href: '/match-scoring-input', icon: Zap },
        ],
        tip: 'Testez l\'interface avant votre première compétition pour vous familiariser.',
        estimatedTime: '10 min',
      },
    ],
  },
  coach: {
    label: 'Coach',
    gradient: 'from-green-700 via-green-600 to-emerald-600',
    icon: Users,
    color: 'text-green-700',
    bg: 'bg-green-50',
    border: 'border-green-200',
    description: 'Gérez vos athlètes, suivez leurs progressions et préparez les compétitions.',
    permissions: [
      { id: 'p1', label: 'Gestion des Athlètes', description: 'Gérer et suivre vos athlètes', icon: Users, granted: true, category: 'Athlètes' },
      { id: 'p2', label: 'Inscriptions Compétitions', description: 'Inscrire vos athlètes aux compétitions', icon: Trophy, granted: true, category: 'Compétitions' },
      { id: 'p3', label: 'Suivi des Performances', description: 'Analytics et statistiques des athlètes', icon: TrendingUp, granted: true, category: 'Analytics' },
      { id: 'p4', label: 'Passages de Grade', description: 'Soumettre les demandes de grade', icon: Award, granted: true, category: 'Grades' },
      { id: 'p5', label: 'Résultats des Matchs', description: 'Accès aux résultats de vos athlètes', icon: BarChart2, granted: true, category: 'Rapports' },
      { id: 'p6', label: 'Configuration Système', description: 'Paramètres fédéraux globaux', icon: Settings, granted: false, category: 'Administration' },
    ],
    walkthroughSteps: [
      {
        id: 'step1',
        title: 'Configurer votre espace coach',
        description: 'Complétez votre profil coach et configurez votre espace de travail.',
        icon: UserCheck,
        color: 'text-green-700',
        bg: 'bg-green-50',
        border: 'border-green-200',
        actions: [
          { label: 'Espace Coach', href: '/coach-dashboard', icon: Users, primary: true },
          { label: 'Mon Profil Personnel', href: '/personal-profile', icon: UserCheck },
        ],
        tip: 'Ajoutez vos certifications et spécialités pour être visible des clubs.',
        estimatedTime: '5 min',
      },
      {
        id: 'step2',
        title: 'Gérer vos athlètes',
        description: 'Ajoutez vos athlètes et commencez à suivre leurs progressions.',
        icon: Users,
        color: 'text-blue-700',
        bg: 'bg-blue-50',
        border: 'border-blue-200',
        actions: [
          { label: 'Tableau de Bord Coach', href: '/coach-team-dashboard', icon: Users, primary: true },
          { label: 'Matching Coach-Athlète', href: '/coach-athlete-matching', icon: UserCheck },
        ],
        tip: 'Utilisez le matching pour trouver des athlètes correspondant à votre profil.',
        estimatedTime: '10 min',
      },
      {
        id: 'step3',
        title: 'Préparer les compétitions',
        description: 'Inscrivez vos athlètes et suivez leurs performances en compétition.',
        icon: Trophy,
        color: 'text-orange-700',
        bg: 'bg-orange-50',
        border: 'border-orange-200',
        actions: [
          { label: 'Compétitions & Progression', href: '/coach-competition-hub', icon: Trophy, primary: true },
          { label: 'Résultats Athlètes', href: '/coach-athlete-results', icon: BarChart2 },
        ],
        tip: 'Analysez les résultats après chaque compétition pour ajuster l\'entraînement.',
        estimatedTime: '10 min',
      },
    ],
  },
  maitre: {
    label: 'Maître',
    gradient: 'from-violet-700 via-violet-600 to-purple-600',
    icon: Award,
    color: 'text-violet-700',
    bg: 'bg-violet-50',
    border: 'border-violet-200',
    description: 'Supervisez les passages de grade, formations et certifications techniques.',
    permissions: [
      { id: 'p1', label: 'Passages de Grade', description: 'Valider et gérer les passages de grade', icon: Award, granted: true, category: 'Grades' },
      { id: 'p2', label: 'Gestion des Formations', description: 'Organiser les formations techniques', icon: BookOpen, granted: true, category: 'Formations' },
      { id: 'p3', label: 'Profils Athlètes', description: 'Accès aux profils et historiques', icon: Users, granted: true, category: 'Athlètes' },
      { id: 'p4', label: 'Certifications', description: 'Gérer les certifications techniques', icon: Star, granted: true, category: 'Grades' },
      { id: 'p5', label: 'Rapports Techniques', description: 'Rapports sur les grades et formations', icon: BarChart2, granted: true, category: 'Rapports' },
      { id: 'p6', label: 'Configuration Système', description: 'Paramètres fédéraux globaux', icon: Settings, granted: false, category: 'Administration' },
    ],
    walkthroughSteps: [
      {
        id: 'step1',
        title: 'Configurer votre profil maître',
        description: 'Complétez votre profil avec vos grades, certifications et spécialités.',
        icon: Award,
        color: 'text-violet-700',
        bg: 'bg-violet-50',
        border: 'border-violet-200',
        actions: [
          { label: 'Mon Profil Personnel', href: '/personal-profile', icon: UserCheck, primary: true },
        ],
        tip: 'Vos certifications déterminent les grades que vous pouvez valider.',
        estimatedTime: '5 min',
      },
      {
        id: 'step2',
        title: 'Gérer les passages de grade',
        description: 'Consultez et validez les demandes de passage de grade des athlètes.',
        icon: Star,
        color: 'text-amber-700',
        bg: 'bg-amber-50',
        border: 'border-amber-200',
        actions: [
          { label: 'Passages de Grade', href: '/passage-grades', icon: Award, primary: true },
          { label: 'Progression des Ceintures', href: '/belt-progression', icon: TrendingUp },
        ],
        tip: 'Vérifiez les critères techniques avant de valider un passage de grade.',
        estimatedTime: '10 min',
      },
      {
        id: 'step3',
        title: 'Organiser les formations',
        description: 'Planifiez et gérez les sessions de formation technique.',
        icon: BookOpen,
        color: 'text-green-700',
        bg: 'bg-green-50',
        border: 'border-green-200',
        actions: [
          { label: 'Formations', href: '/formations', icon: BookOpen, primary: true },
        ],
        tip: 'Publiez les formations à l\'avance pour maximiser les inscriptions.',
        estimatedTime: '10 min',
      },
    ],
  },
};

const HELP_RESOURCES: HelpResource[] = [
  {
    id: 'h1',
    title: 'Guide de démarrage rapide',
    description: 'Tutoriel interactif pour découvrir les fonctionnalités essentielles de la plateforme.',
    icon: Play,
    href: '/first-login-tutorial',
    tag: 'Tutoriel',
    tagColor: 'bg-blue-100 text-blue-700',
  },
  {
    id: 'h2',
    title: 'Gestion des permissions',
    description: 'Comprendre et configurer les rôles et permissions pour votre équipe.',
    icon: Key,
    href: '/role-management',
    tag: 'Permissions',
    tagColor: 'bg-red-100 text-red-700',
  },
  {
    id: 'h3',
    title: 'Import de données CSV',
    description: 'Guide complet pour importer des athlètes et données via fichiers CSV.',
    icon: Download,
    href: '/federation-csv-import',
    tag: 'Import',
    tagColor: 'bg-green-100 text-green-700',
  },
  {
    id: 'h4',
    title: 'Configuration des compétitions',
    description: 'Étapes détaillées pour créer et configurer une compétition de A à Z.',
    icon: Trophy,
    href: '/competition-setup',
    tag: 'Compétitions',
    tagColor: 'bg-orange-100 text-orange-700',
  },
  {
    id: 'h5',
    title: 'Rapports & Analytics',
    description: 'Exploiter les tableaux de bord et générer des rapports fédéraux.',
    icon: BarChart2,
    href: '/federation-reports',
    tag: 'Rapports',
    tagColor: 'bg-indigo-100 text-indigo-700',
  },
  {
    id: 'h6',
    title: 'Notifications en temps réel',
    description: 'Configurer et gérer les alertes et notifications de la plateforme.',
    icon: Bell,
    href: '/federation-notification-hub',
    tag: 'Notifications',
    tagColor: 'bg-purple-100 text-purple-700',
  },
];

// ─── Component ────────────────────────────────────────────────────────────────

export default function FederationStaffSetupPage() {
  const { user, profile } = useAuth();
  const [selectedRole, setSelectedRole] = useState<StaffRole>('federation');
  const [completedSteps, setCompletedSteps] = useState<Set<string>>(new Set());
  const [expandedStep, setExpandedStep] = useState<string | null>('step1');
  const [activeTab, setActiveTab] = useState<'walkthrough' | 'permissions' | 'help'>('walkthrough');
  const [showPermDetails, setShowPermDetails] = useState(false);

  useEffect(() => {
    if (profile?.role) {
      const roleMap: Record<string, StaffRole> = {
        federation: 'federation',
        ligue: 'ligue',
        club: 'club',
        arbitre: 'arbitre',
        coach: 'coach',
        maitre: 'maitre',
      };
      const mapped = roleMap[profile.role];
      if (mapped) setSelectedRole(mapped);
    }
  }, [profile]);

  const config = ROLE_CONFIGS[selectedRole];
  const RoleIcon = config.icon;
  const totalSteps = config.walkthroughSteps.length;
  const completedCount = config.walkthroughSteps.filter(s => completedSteps.has(s.id)).length;
  const progressPct = totalSteps > 0 ? Math.round((completedCount / totalSteps) * 100) : 0;

  const toggleStep = (stepId: string) => {
    setCompletedSteps(prev => {
      const next = new Set(prev);
      if (next.has(stepId)) next.delete(stepId);
      else next.add(stepId);
      return next;
    });
  };

  const permsByCategory = config.permissions.reduce<Record<string, Permission[]>>((acc, p) => {
    if (!acc[p.category]) acc[p.category] = [];
    acc[p.category].push(p);
    return acc;
  }, {});

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />

      {/* ── Hero Banner ── */}
      <div className={`bg-gradient-to-r ${config.gradient} text-white`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 md:py-14">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div className="flex items-start gap-4">
              <div className="w-14 h-14 rounded-2xl bg-white/20 backdrop-blur-sm flex items-center justify-center flex-shrink-0">
                <RoleIcon className="w-7 h-7 text-white" />
              </div>
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-xs font-semibold uppercase tracking-widest text-white/70">Configuration Guidée</span>
                </div>
                <h1 className="text-2xl md:text-3xl font-bold text-white">Bienvenue, {profile?.full_name?.split(' ')[0] || 'Nouveau Membre'}</h1>
                <p className="mt-1 text-white/80 text-sm md:text-base max-w-xl">{config.description}</p>
              </div>
            </div>
            {/* Progress Ring */}
            <div className="flex items-center gap-4 bg-white/10 backdrop-blur-sm rounded-2xl px-5 py-4 self-start md:self-auto">
              <div className="relative w-14 h-14">
                <svg className="w-14 h-14 -rotate-90" viewBox="0 0 56 56">
                  <circle cx="28" cy="28" r="22" fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="5" />
                  <circle
                    cx="28" cy="28" r="22" fill="none"
                    stroke="white" strokeWidth="5"
                    strokeDasharray={`${2 * Math.PI * 22}`}
                    strokeDashoffset={`${2 * Math.PI * 22 * (1 - progressPct / 100)}`}
                    strokeLinecap="round"
                    className="transition-all duration-700"
                  />
                </svg>
                <span className="absolute inset-0 flex items-center justify-center text-sm font-bold text-white">{progressPct}%</span>
              </div>
              <div>
                <p className="text-white font-semibold text-sm">{completedCount}/{totalSteps} étapes</p>
                <p className="text-white/70 text-xs">Configuration terminée</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col lg:flex-row gap-8">

          {/* ── Left Sidebar: Role Selector ── */}
          <aside className="lg:w-64 flex-shrink-0">
            <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-gray-100">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Votre Rôle</p>
              </div>
              <div className="p-2">
                {(Object.keys(ROLE_CONFIGS) as StaffRole[]).map(role => {
                  const rc = ROLE_CONFIGS[role];
                  const Icon = rc.icon;
                  const isActive = selectedRole === role;
                  return (
                    <button
                      key={role}
                      onClick={() => { setSelectedRole(role); setExpandedStep('step1'); setCompletedSteps(new Set()); }}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-all mb-1 ${isActive ? `${rc.bg} ${rc.border} border` : 'hover:bg-gray-50 border border-transparent'}`}
                    >
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${isActive ? rc.bg : 'bg-gray-100'}`}>
                        <Icon className={`w-4 h-4 ${isActive ? rc.color : 'text-gray-500'}`} />
                      </div>
                      <span className={`text-sm font-medium ${isActive ? rc.color : 'text-gray-700'}`}>{rc.label}</span>
                      {isActive && <ChevronRight className={`w-4 h-4 ml-auto ${rc.color}`} />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quick Stats */}
            <div className="mt-4 bg-white rounded-2xl border border-gray-200 shadow-sm p-4">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">Résumé</p>
              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-xs text-gray-600">Permissions accordées</span>
                  <span className={`text-xs font-bold ${config.color}`}>{config.permissions.filter(p => p.granted).length}/{config.permissions.length}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-xs text-gray-600">Étapes de configuration</span>
                  <span className={`text-xs font-bold ${config.color}`}>{totalSteps}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-xs text-gray-600">Ressources disponibles</span>
                  <span className={`text-xs font-bold ${config.color}`}>{HELP_RESOURCES.length}</span>
                </div>
              </div>
            </div>
          </aside>

          {/* ── Main Content ── */}
          <main className="flex-1 min-w-0">

            {/* Tabs */}
            <div className="flex gap-1 bg-white rounded-xl border border-gray-200 p-1 mb-6 shadow-sm overflow-x-auto">
              {[
                { id: 'walkthrough' as const, label: 'Parcours Guidé', icon: Play },
                { id: 'permissions' as const, label: 'Permissions', icon: Key },
                { id: 'help' as const, label: 'Ressources d\'Aide', icon: BookOpen },
              ].map(tab => {
                const TabIcon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all whitespace-nowrap flex-1 justify-center ${isActive ? `${config.bg} ${config.color} ${config.border} border` : 'text-gray-600 hover:bg-gray-50'}`}
                  >
                    <TabIcon className="w-4 h-4" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* ── Tab: Walkthrough ── */}
            {activeTab === 'walkthrough' && (
              <div className="space-y-4">
                {/* Progress Bar */}
                <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5">
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <h2 className="text-base font-semibold text-gray-900">Progression de la configuration</h2>
                      <p className="text-xs text-gray-500 mt-0.5">{completedCount} étape{completedCount !== 1 ? 's' : ''} complétée{completedCount !== 1 ? 's' : ''} sur {totalSteps}</p>
                    </div>
                    {completedCount === totalSteps && (
                      <div className="flex items-center gap-1.5 bg-green-50 text-green-700 border border-green-200 rounded-full px-3 py-1">
                        <CheckCheck className="w-4 h-4" />
                        <span className="text-xs font-semibold">Configuration terminée !</span>
                      </div>
                    )}
                  </div>
                  <div className="w-full bg-gray-100 rounded-full h-2.5">
                    <div
                      className={`h-2.5 rounded-full bg-gradient-to-r ${config.gradient} transition-all duration-700`}
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <div className="flex justify-between mt-2">
                    {config.walkthroughSteps.map((step, idx) => (
                      <div key={step.id} className="flex flex-col items-center gap-1">
                        <div className={`w-5 h-5 rounded-full flex items-center justify-center transition-all ${completedSteps.has(step.id) ? 'bg-green-500' : idx === 0 ? config.bg + ' border-2 ' + config.border : 'bg-gray-100'}`}>
                          {completedSteps.has(step.id)
                            ? <CheckCircle2 className="w-3 h-3 text-white" />
                            : <span className={`text-xs font-bold ${idx === 0 ? config.color : 'text-gray-400'}`}>{idx + 1}</span>
                          }
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Steps */}
                {config.walkthroughSteps.map((step, idx) => {
                  const StepIcon = step.icon;
                  const isExpanded = expandedStep === step.id;
                  const isDone = completedSteps.has(step.id);
                  return (
                    <div
                      key={step.id}
                      className={`bg-white rounded-2xl border shadow-sm overflow-hidden transition-all ${isDone ? 'border-green-200' : isExpanded ? config.border : 'border-gray-200'}`}
                    >
                      {/* Step Header */}
                      <button
                        onClick={() => setExpandedStep(isExpanded ? null : step.id)}
                        className="w-full flex items-center gap-4 p-5 text-left hover:bg-gray-50/50 transition-colors"
                      >
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${isDone ? 'bg-green-50' : step.bg}`}>
                          {isDone
                            ? <CheckCircle2 className="w-5 h-5 text-green-600" />
                            : <StepIcon className={`w-5 h-5 ${step.color}`} />
                          }
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={`text-xs font-semibold uppercase tracking-wider ${isDone ? 'text-green-600' : 'text-gray-400'}`}>Étape {idx + 1}</span>
                            <span className="text-xs text-gray-400">·</span>
                            <span className="text-xs text-gray-400">{step.estimatedTime}</span>
                            {isDone && <span className="text-xs bg-green-100 text-green-700 rounded-full px-2 py-0.5 font-medium">Terminé</span>}
                          </div>
                          <h3 className={`font-semibold text-gray-900 mt-0.5 ${isDone ? 'line-through text-gray-400' : ''}`}>{step.title}</h3>
                        </div>
                        {isExpanded ? <ChevronUp className="w-4 h-4 text-gray-400 flex-shrink-0" /> : <ChevronDown className="w-4 h-4 text-gray-400 flex-shrink-0" />}
                      </button>

                      {/* Step Body */}
                      {isExpanded && (
                        <div className="px-5 pb-5 border-t border-gray-100">
                          <p className="text-sm text-gray-600 mt-4 mb-4">{step.description}</p>

                          {/* Tip */}
                          <div className={`flex items-start gap-2.5 ${step.bg} ${step.border} border rounded-xl p-3 mb-4`}>
                            <Lightbulb className={`w-4 h-4 ${step.color} flex-shrink-0 mt-0.5`} />
                            <p className={`text-xs ${step.color} font-medium`}>{step.tip}</p>
                          </div>

                          {/* Actions */}
                          <div className="flex flex-wrap gap-2 mb-4">
                            {step.actions.map((action, aIdx) => {
                              const ActionIcon = action.icon;
                              return (
                                <Link
                                  key={aIdx}
                                  href={action.href}
                                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all ${action.primary ? `bg-gradient-to-r ${config.gradient} text-white shadow-sm hover:shadow-md` : `${config.bg} ${config.color} ${config.border} border hover:opacity-80`}`}
                                >
                                  <ActionIcon className="w-4 h-4" />
                                  {action.label}
                                  {action.primary && <ExternalLink className="w-3 h-3 opacity-70" />}
                                </Link>
                              );
                            })}
                          </div>

                          {/* Mark Done */}
                          <button
                            onClick={() => toggleStep(step.id)}
                            className={`flex items-center gap-2 text-sm font-medium transition-all ${isDone ? 'text-green-600 hover:text-red-500' : 'text-gray-500 hover:text-green-600'}`}
                          >
                            {isDone
                              ? <><CheckCircle2 className="w-4 h-4" /> Marquer comme non terminé</>
                              : <><Circle className="w-4 h-4" /> Marquer comme terminé</>
                            }
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* ── Tab: Permissions ── */}
            {activeTab === 'permissions' && (
              <div className="space-y-4">
                <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5">
                  <div className="flex items-start justify-between gap-4 flex-wrap">
                    <div>
                      <h2 className="text-base font-semibold text-gray-900">Permissions accordées — {config.label}</h2>
                      <p className="text-sm text-gray-500 mt-1">
                        {config.permissions.filter(p => p.granted).length} permissions actives sur {config.permissions.length} disponibles
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="flex items-center gap-1.5 text-xs text-green-700 bg-green-50 border border-green-200 rounded-full px-3 py-1">
                        <Unlock className="w-3.5 h-3.5" />
                        <span className="font-medium">{config.permissions.filter(p => p.granted).length} accordées</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-gray-500 bg-gray-100 border border-gray-200 rounded-full px-3 py-1">
                        <Lock className="w-3.5 h-3.5" />
                        <span className="font-medium">{config.permissions.filter(p => !p.granted).length} restreintes</span>
                      </div>
                    </div>
                  </div>

                  {/* Permission summary bar */}
                  <div className="mt-4 w-full bg-gray-100 rounded-full h-2">
                    <div
                      className="h-2 rounded-full bg-gradient-to-r from-green-500 to-emerald-500 transition-all duration-700"
                      style={{ width: `${(config.permissions.filter(p => p.granted).length / config.permissions.length) * 100}%` }}
                    />
                  </div>
                </div>

                {Object.entries(permsByCategory).map(([category, perms]) => (
                  <div key={category} className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
                    <div className="px-5 py-3 border-b border-gray-100 bg-gray-50/50">
                      <h3 className="text-sm font-semibold text-gray-700">{category}</h3>
                    </div>
                    <div className="divide-y divide-gray-100">
                      {perms.map(perm => {
                        const PermIcon = perm.icon;
                        return (
                          <div key={perm.id} className={`flex items-center gap-4 px-5 py-4 ${perm.granted ? '' : 'opacity-60'}`}>
                            <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${perm.granted ? config.bg : 'bg-gray-100'}`}>
                              <PermIcon className={`w-4 h-4 ${perm.granted ? config.color : 'text-gray-400'}`} />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium text-gray-900">{perm.label}</p>
                              <p className="text-xs text-gray-500 mt-0.5">{perm.description}</p>
                            </div>
                            <div className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold flex-shrink-0 ${perm.granted ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-gray-100 text-gray-400 border border-gray-200'}`}>
                              {perm.granted ? <><Unlock className="w-3 h-3" /> Accordée</> : <><Lock className="w-3 h-3" /> Restreinte</>}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}

                {/* Permission request notice */}
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-amber-800">Besoin de permissions supplémentaires ?</p>
                    <p className="text-xs text-amber-700 mt-1">Contactez votre administrateur fédéral pour demander des accès supplémentaires. Les permissions sont accordées selon votre rôle et vos responsabilités.</p>
                    <Link href="/federation-staff-management" className="inline-flex items-center gap-1.5 mt-3 text-xs font-semibold text-amber-700 hover:text-amber-900 transition-colors">
                      <Mail className="w-3.5 h-3.5" />
                      Contacter l'administrateur
                      <ArrowRight className="w-3 h-3" />
                    </Link>
                  </div>
                </div>
              </div>
            )}

            {/* ── Tab: Help Resources ── */}
            {activeTab === 'help' && (
              <div className="space-y-4">
                <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5">
                  <h2 className="text-base font-semibold text-gray-900">Ressources d'aide & documentation</h2>
                  <p className="text-sm text-gray-500 mt-1">Guides, tutoriels et ressources pour vous aider à maîtriser la plateforme.</p>
                </div>

                {/* Bento grid of help resources */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {HELP_RESOURCES.map((resource, idx) => {
                    const ResIcon = resource.icon;
                    const isLarge = idx === 0;
                    return (
                      <Link
                        key={resource.id}
                        href={resource.href}
                        className={`group bg-white rounded-2xl border border-gray-200 shadow-sm p-5 hover:border-gray-300 hover:shadow-md transition-all flex flex-col gap-3 ${isLarge ? 'sm:col-span-2' : ''}`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${config.bg}`}>
                            <ResIcon className={`w-5 h-5 ${config.color}`} />
                          </div>
                          <span className={`text-xs font-semibold rounded-full px-2.5 py-1 ${resource.tagColor}`}>{resource.tag}</span>
                        </div>
                        <div>
                          <h3 className="text-sm font-semibold text-gray-900 group-hover:text-gray-700">{resource.title}</h3>
                          <p className="text-xs text-gray-500 mt-1 leading-relaxed">{resource.description}</p>
                        </div>
                        <div className={`flex items-center gap-1 text-xs font-semibold ${config.color} mt-auto`}>
                          Accéder <ExternalLink className="w-3 h-3" />
                        </div>
                      </Link>
                    );
                  })}
                </div>

                {/* Quick links panel */}
                <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
                  <div className="px-5 py-3 border-b border-gray-100 bg-gray-50/50">
                    <h3 className="text-sm font-semibold text-gray-700">Liens rapides — {config.label}</h3>
                  </div>
                  <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {config.walkthroughSteps.flatMap(s => s.actions).slice(0, 8).map((action, idx) => {
                      const ActionIcon = action.icon;
                      return (
                        <Link
                          key={idx}
                          href={action.href}
                          className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl ${config.bg} ${config.border} border hover:opacity-80 transition-all group`}
                        >
                          <ActionIcon className={`w-4 h-4 ${config.color} flex-shrink-0`} />
                          <span className={`text-xs font-medium ${config.color} truncate`}>{action.label}</span>
                          <ChevronRight className={`w-3.5 h-3.5 ${config.color} ml-auto opacity-0 group-hover:opacity-100 transition-opacity`} />
                        </Link>
                      );
                    })}
                  </div>
                </div>

                {/* Support contact */}
                <div className={`bg-gradient-to-r ${config.gradient} rounded-2xl p-6 text-white`}>
                  <div className="flex items-start gap-4">
                    <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center flex-shrink-0">
                      <HelpCircle className="w-5 h-5 text-white" />
                    </div>
                    <div className="flex-1">
                      <h3 className="font-semibold text-white">Besoin d'aide supplémentaire ?</h3>
                      <p className="text-white/80 text-sm mt-1">Notre équipe de support est disponible pour vous accompagner dans la prise en main de la plateforme.</p>
                      <div className="flex flex-wrap gap-2 mt-4">
                        <Link href="/messagerie" className="inline-flex items-center gap-2 bg-white/20 hover:bg-white/30 text-white text-sm font-medium px-4 py-2 rounded-xl transition-all">
                          <MessageSquare className="w-4 h-4" />
                          Messagerie interne
                        </Link>
                        <Link href="/first-login-tutorial" className="inline-flex items-center gap-2 bg-white text-gray-800 text-sm font-medium px-4 py-2 rounded-xl hover:bg-white/90 transition-all">
                          <Play className="w-4 h-4" />
                          Tutoriel interactif
                        </Link>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
