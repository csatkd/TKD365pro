'use client';

import React, { useState } from 'react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface PageEntry {
  route: string;
  component: string;
  type: 'canonical' | 'redirect' | 'variant' | 'public';
  guard?: string;
  note?: string;
}

interface FusionGroup {
  id: string;
  title: string;
  object: string;
  destination: string;
  priority: 'haute' | 'moyenne' | 'basse';
  count: number;
  pages: PageEntry[];
  fusionTarget: string;
  strategy: string;
  tags: string[];
}

// ─── Data ─────────────────────────────────────────────────────────────────────

const FUSION_GROUPS: FusionGroup[] = [
  // ── 1. DASHBOARDS ATHLÈTE ──────────────────────────────────────────────────
  {
    id: 'athlete-dashboard',
    title: 'Tableau de bord Athlète',
    object: 'Athlète',
    destination: 'Athlète connecté',
    priority: 'haute',
    count: 5,
    fusionTarget: '/athlete-dashboard',
    strategy: 'Conserver /athlete-dashboard (canonique). Les 4 autres sont déjà des redirects vers lui — supprimer les routes obsolètes.',
    tags: ['dashboard', 'athlète', 'redirect'],
    pages: [
      { route: '/athlete-dashboard', component: 'AthleteDashboardCanonical', type: 'canonical', guard: 'useAthleteGuard', note: 'Page principale — à conserver' },
      { route: '/athlete-personal-dashboard', component: 'AthletePersonalDashboardRedirect', type: 'redirect', note: '→ /athlete-dashboard' },
      { route: '/athlete-private-dashboard', component: 'AthletePrivateDashboardRedirect', type: 'redirect', note: '→ /athlete-dashboard' },
      { route: '/athlete-portal-dashboard', component: 'AthletePortalDashboardRedirect', type: 'redirect', note: '→ /athlete-dashboard' },
      { route: '/athlete-competition-dashboard', component: 'AthleteCompetitionDashboardRedirect', type: 'redirect', note: '→ /athlete-dashboard' },
    ],
  },

  // ── 2. PROFIL ATHLÈTE ──────────────────────────────────────────────────────
  {
    id: 'athlete-profile',
    title: 'Profil / Fiche Athlète',
    object: 'Athlète',
    destination: 'Staff / Fédération / Athlète',
    priority: 'haute',
    count: 8,
    fusionTarget: '/athlete-profile',
    strategy: 'Fusionner en une seule page /athlete-profile avec onglets : Mon Profil | Fiche Complète | Statistiques | Carrière. Contrôle d\'accès par rôle pour les sections sensibles.',
    tags: ['profil', 'athlète', 'fiche'],
    pages: [
      { route: '/athlete-profile', component: 'AthleteProfilePage', type: 'canonical', guard: 'public+auth', note: 'Vue staff/fédération avec édition' },
      { route: '/athlete-my-profile', component: 'AthleteMyProfilePage', type: 'variant', guard: 'useAthleteGuard', note: 'Vue personnelle de l\'athlète' },
      { route: '/athlete-comprehensive-profile', component: 'AthleteComprehensiveProfilePage', type: 'variant', guard: 'useStaffGuard', note: 'Vue complète staff' },
      { route: '/athlete-individual-record', component: 'AthleteIndividualRecordPage', type: 'variant', guard: 'staff/superAdmin', note: 'Fiche individuelle' },
      { route: '/athlete-registration-profile', component: 'AthleteRegistrationProfile', type: 'variant', note: 'Profil lors d\'une inscription' },
      { route: '/athlete-stats', component: 'AthleteStatsPage', type: 'variant', guard: 'useAthleteGuard', note: 'Statistiques athlète' },
      { route: '/athlete-career-stats', component: 'AthleteCareerStatsPage', type: 'variant', note: 'Stats de carrière' },
      { route: '/athlete-profiles', component: 'AthleteProfilesPage', type: 'variant', note: 'Liste de profils (admin)' },
    ],
  },

  // ── 3. PORTAIL PUBLIC ATHLÈTE ─────────────────────────────────────────────
  {
    id: 'athlete-public',
    title: 'Portail Public Athlète',
    object: 'Athlète',
    destination: 'Public / Spectateur',
    priority: 'moyenne',
    count: 2,
    fusionTarget: '/public-athlete-portal',
    strategy: 'Fusionner /public-athlete-portal et /athlete-profiles-publiques en une seule page publique avec recherche et fiches.',
    tags: ['public', 'athlète', 'portail'],
    pages: [
      { route: '/public-athlete-portal', component: 'PublicAthletePortalPage', type: 'canonical', type2: 'public', note: 'Portail public principal' } as any,
      { route: '/athlete-profiles-publiques', component: 'AthleteProfilesPubliquesPage', type: 'public', note: 'Profils publics liste' },
    ],
  },

  // ── 4. RÉPERTOIRE / BASE ATHLÈTES ─────────────────────────────────────────
  {
    id: 'athlete-directory',
    title: 'Répertoire / Base de données Athlètes',
    object: 'Athlète',
    destination: 'Staff / Fédération / Admin',
    priority: 'haute',
    count: 7,
    fusionTarget: '/athletes',
    strategy: 'Fusionner en /athletes avec onglets : Annuaire | Registre | Base de données | Gestion Fédération. Accès différencié par rôle.',
    tags: ['annuaire', 'athlète', 'admin'],
    pages: [
      { route: '/athletes', component: 'AthletesPage', type: 'canonical', guard: 'role-based', note: 'Page principale multi-rôle' },
      { route: '/athletes-directory', component: 'AthletesDirectoryPage', type: 'variant', note: 'Annuaire avec éligibilité compétition' },
      { route: '/athlete-registry', component: 'AthleteRegistryPage', type: 'variant', guard: 'permissions', note: 'Registre officiel' },
      { route: '/athlete-database', component: 'AthleteDatabasePage', type: 'variant', note: 'Base de données brute' },
      { route: '/athlete-management', component: 'AthleteManagementPage', type: 'variant', note: 'Gestion CRUD athlètes' },
      { route: '/federation-athletes', component: 'FederationAthletesPage', type: 'variant', guard: 'useStaffGuard', note: 'Vue fédération' },
      { route: '/federation-athlete-management', component: 'FederationAthleteManagementPage', type: 'variant', note: 'Gestion fédération complète' },
    ],
  },

  // ── 5. DASHBOARDS FÉDÉRATION ──────────────────────────────────────────────
  {
    id: 'federation-dashboard',
    title: 'Tableau de bord Fédération',
    object: 'Fédération',
    destination: 'Staff Fédération / Admin',
    priority: 'haute',
    count: 6,
    fusionTarget: '/federation-admin-dashboard',
    strategy: 'Fusionner en /federation-admin-dashboard avec onglets : Vue d\'ensemble | KPIs | Métriques | Analytics | Exécutif. Chaque onglet correspond à une page actuelle.',
    tags: ['dashboard', 'fédération', 'admin'],
    pages: [
      { route: '/federation-admin-dashboard', component: 'FederationAdminDashboard', type: 'canonical', guard: 'useStaffGuard', note: 'Dashboard principal fédération' },
      { route: '/federation-overview-dashboard', component: 'FederationOverviewDashboard', type: 'variant', guard: 'useStaffGuard', note: 'Vue d\'ensemble' },
      { route: '/federation-executive-dashboard', component: 'FederationExecutiveDashboardPage', type: 'variant', guard: 'useStaffGuard', note: 'Vue exécutive' },
      { route: '/federation-kpis', component: 'FederationKPIsPage', type: 'variant', note: 'KPIs fédération' },
      { route: '/federation-metrics-dashboard', component: 'FederationMetricsDashboard', type: 'variant', note: 'Métriques détaillées' },
      { route: '/federation-analytics', component: 'FederationAnalyticsPage', type: 'variant', note: 'Analytics avancés' },
    ],
  },

  // ── 6. STAFF FÉDÉRATION ───────────────────────────────────────────────────
  {
    id: 'federation-staff',
    title: 'Gestion Staff Fédération',
    object: 'Staff',
    destination: 'Super Admin / Admin Fédération',
    priority: 'haute',
    count: 9,
    fusionTarget: '/federation-staff-admin',
    strategy: 'Fusionner en /federation-staff-admin avec onglets : Comptes | Rôles | Paramètres | Configuration | Planification. Supprimer les doublons partiels.',
    tags: ['staff', 'fédération', 'gestion'],
    pages: [
      { route: '/federation-staff-admin', component: 'FederationStaffAdminPage', type: 'canonical', guard: 'useSuperAdminGuard', note: 'Page admin principale (onglets comptes/rôles)' },
      { route: '/federation-staff', component: 'FederationStaffPage', type: 'variant', note: 'Liste staff simple' },
      { route: '/federation-staff-management', component: 'FederationStaffManagementPage', type: 'variant', guard: 'useStaffGuard(federation)', note: 'Gestion staff fédération' },
      { route: '/federation-staff-accounts', component: 'FederationStaffAccountsPage', type: 'variant', note: 'Gestion comptes staff' },
      { route: '/federation-staff-account-management', component: 'FederationStaffAccountManagementPage', type: 'variant', note: 'Gestion comptes (variante)' },
      { route: '/federation-staff-setup', component: 'FederationStaffSetupPage', type: 'variant', note: 'Configuration initiale staff' },
      { route: '/federation-staff-roles', component: 'FederationStaffRolesPage', type: 'variant', note: 'Gestion des rôles' },
      { route: '/federation-staff-settings', component: 'FederationStaffSettingsPage', type: 'variant', note: 'Paramètres staff' },
      { route: '/federation-admin-staff', component: 'FederationAdminStaffPage', type: 'variant', note: 'Admin staff (doublon)' },
    ],
  },

  // ── 7. SUPER ADMIN ────────────────────────────────────────────────────────
  {
    id: 'super-admin',
    title: 'Panneau Super Admin',
    object: 'Administration Système',
    destination: 'Super Admin',
    priority: 'haute',
    count: 9,
    fusionTarget: '/super-admin-hub',
    strategy: 'Fusionner en /super-admin-hub avec onglets : Utilisateurs | Clubs | Compétitions | Staff | Rôles | Permissions | Génération Comptes | Timeline Audit. /master-admin et /admin-control-panel sont des doublons directs.',
    tags: ['super-admin', 'système', 'admin'],
    pages: [
      { route: '/super-admin-hub', component: 'SuperAdminHubPage', type: 'canonical', guard: 'useSuperAdminGuard', note: 'Hub principal super admin' },
      { route: '/master-admin', component: 'MasterAdminPage', type: 'variant', guard: 'useSuperAdminGuard', note: 'Doublon du hub — onglets settings/users/clubs' },
      { route: '/admin-control-panel', component: 'AdminControlPanelPage', type: 'variant', guard: 'useSuperAdminGuard', note: 'Panneau de contrôle — doublon' },
      { route: '/super-admin-users', component: 'SuperAdminUsersPage', type: 'variant', note: 'Gestion utilisateurs' },
      { route: '/super-admin-clubs', component: 'SuperAdminClubsPage', type: 'variant', note: 'Gestion clubs' },
      { route: '/super-admin-competitions', component: 'SuperAdminCompetitionsPage', type: 'variant', note: 'Gestion compétitions' },
      { route: '/super-admin-staff', component: 'SuperAdminStaffPage', type: 'variant', note: 'Gestion staff' },
      { route: '/super-admin-roles', component: 'SuperAdminRolesPage', type: 'variant', note: 'Gestion rôles' },
      { route: '/super-admin-permissions', component: 'SuperAdminPermissionsPage', type: 'variant', note: 'Matrice permissions' },
      { route: '/super-admin-account-gen', component: 'SuperAdminAccountGenPage', type: 'variant', note: 'Génération de comptes' },
      { route: '/super-admin-audit-timeline', component: 'SuperAdminAuditTimelinePage', type: 'variant', note: 'Timeline audit' },
    ],
  },

  // ── 8. CRÉATION / GESTION COMPÉTITION ────────────────────────────────────
  {
    id: 'competition-creation',
    title: 'Création & Configuration Compétition',
    object: 'Compétition',
    destination: 'Staff / Admin Fédération',
    priority: 'haute',
    count: 10,
    fusionTarget: '/competition-admin',
    strategy: 'Fusionner en /competition-admin avec wizard multi-étapes : Définition | Configuration | Paramètres | Lancement. /competition-creation, /competition-wizard et /federation-competition-setup sont quasi-identiques.',
    tags: ['compétition', 'création', 'admin'],
    pages: [
      { route: '/competition-admin', component: 'CompetitionAdminPage', type: 'canonical', guard: 'useStaffGuard', note: 'Admin compétition principal' },
      { route: '/competition-management', component: 'CompetitionManagementPage', type: 'variant', note: 'Gestion compétitions (liste + CRUD)' },
      { route: '/competition-creation', component: 'CompetitionCreationPage', type: 'variant', note: 'Création — wizard étape 1' },
      { route: '/competition-wizard', component: 'CompetitionWizardPage', type: 'variant', note: 'Wizard création — quasi-identique à /creation' },
      { route: '/competition-setup', component: 'CompetitionSetupPage', type: 'variant', note: 'Setup compétition' },
      { route: '/competition-definition', component: 'CompetitionDefinitionPage', type: 'variant', note: 'Définition compétition' },
      { route: '/competition-settings', component: 'CompetitionSettingsPage', type: 'variant', note: 'Paramètres compétition' },
      { route: '/competition-instance-management', component: 'CompetitionInstanceManagement', type: 'variant', note: 'Gestion instances' },
      { route: '/admin-competition-launch', component: 'AdminCompetitionLaunchPage', type: 'variant', note: 'Lancement compétition' },
      { route: '/federation-competition-setup', component: 'FederationCompetitionSetupPage', type: 'variant', note: 'Setup côté fédération — doublon de /creation' },
    ],
  },

  // ── 9. RÉSULTATS COMPÉTITION ──────────────────────────────────────────────
  {
    id: 'competition-results',
    title: 'Résultats de Compétition',
    object: 'Compétition',
    destination: 'Staff / Public / Athlète',
    priority: 'haute',
    count: 15,
    fusionTarget: '/official-competition-results',
    strategy: 'Regrouper en 3 pages : (1) /official-competition-results [staff — publication officielle], (2) /public-competition-results [public — consultation], (3) /live-competition-results [temps réel]. Les pages par discipline (kyorugi/poomsae/casse) deviennent des onglets.',
    tags: ['résultats', 'compétition', 'publication'],
    pages: [
      { route: '/official-competition-results', component: 'OfficialCompetitionResultsPage', type: 'canonical', note: 'Résultats officiels — publication staff' },
      { route: '/competition-results', component: 'CompetitionResultsPage', type: 'variant', note: 'Résultats généraux' },
      { route: '/unified-competition-results', component: 'UnifiedCompetitionResultsPage', type: 'variant', note: 'Résultats unifiés' },
      { route: '/competition-outcomes', component: 'CompetitionOutcomesPage', type: 'variant', note: 'Résultats/issues compétition' },
      { route: '/official-final-standings', component: 'OfficialFinalStandingsPage', type: 'variant', note: 'Classements finaux officiels' },
      { route: '/results-rankings', component: 'ResultsRankingsPage', type: 'variant', note: 'Résultats + classements' },
      { route: '/public-competition-results', component: 'PublicCompetitionResultsPage', type: 'public', note: 'Vue publique résultats' },
      { route: '/live-competition-results', component: 'LiveCompetitionResultsPage', type: 'variant', note: 'Résultats en temps réel' },
      { route: '/kyorugi-final-results', component: 'KyorugiFinalResultsPage', type: 'variant', note: 'Résultats finaux Kyorugi' },
      { route: '/poomsae-final-results', component: 'PoomsaeFinalResultsPage', type: 'variant', note: 'Résultats finaux Poomsae' },
      { route: '/casse-final-results', component: 'CasseFinalResultsPage', type: 'variant', note: 'Résultats finaux Casse' },
      { route: '/results-validation-publisher', component: 'ResultsValidationPublisher', type: 'variant', note: 'Validation + publication résultats' },
      { route: '/results-publication-gate', component: 'ResultsPublicationGatePage', type: 'variant', note: 'Porte de publication' },
      { route: '/kyorugi-results-publisher', component: 'KyorugiResultsPublisherPage', type: 'variant', note: 'Publication résultats Kyorugi' },
      { route: '/federation-results-publisher', component: 'FederationResultsPublisher', type: 'variant', note: 'Publication fédération' },
    ],
  },

  // ── 10. NOTATION / SCORING ────────────────────────────────────────────────
  {
    id: 'scoring',
    title: 'Interface de Notation (Scoring)',
    object: 'Match / Combat',
    destination: 'Arbitre / Juge / Staff',
    priority: 'haute',
    count: 11,
    fusionTarget: '/judge-scoring',
    strategy: 'Fusionner en /judge-scoring avec sélecteur de discipline (Kyorugi | Poomsae | Casse) et de rôle (Juge | Arbitre | Staff). /tatami-scoring et /match-scoring-input sont des variantes de la même interface.',
    tags: ['scoring', 'arbitre', 'juge', 'tatami'],
    pages: [
      { route: '/judge-scoring', component: 'JudgeScoringPage', type: 'canonical', note: 'Interface juge générique' },
      { route: '/kyorugi-judge-scoring', component: 'KyorugiJudgeScoringPage', type: 'variant', note: 'Scoring Kyorugi — juge' },
      { route: '/poomsae-judge-scoring', component: 'PoomsaeJudgeScoringPage', type: 'variant', note: 'Scoring Poomsae — juge' },
      { route: '/casse-judge-scoring', component: 'CasseJudgeScoringPage', type: 'variant', note: 'Scoring Casse — juge' },
      { route: '/arbiter-tatami-scoring', component: 'ArbiterTatamiScoringPage', type: 'variant', note: 'Scoring tatami — arbitre' },
      { route: '/tatami-scoring', component: 'TatamiScoringPage', type: 'variant', note: 'Scoring tatami générique' },
      { route: '/referee-scoring', component: 'RefereeScoringPage', type: 'variant', note: 'Scoring arbitre' },
      { route: '/match-scoring-input', component: 'MatchScoringInputPage', type: 'variant', note: 'Saisie scores match' },
      { route: '/staff-kyorugi-scoring', component: 'StaffKyorugiScoringPage', type: 'variant', note: 'Scoring Kyorugi — staff' },
      { route: '/staff-poomsae-scoring', component: 'StaffPoomsaeScoringPage', type: 'variant', note: 'Scoring Poomsae — staff' },
      { route: '/staff-casse-scoring', component: 'StaffCasseScoringPage', type: 'variant', note: 'Scoring Casse — staff' },
    ],
  },

  // ── 11. BRACKETS / TABLEAUX ───────────────────────────────────────────────
  {
    id: 'brackets',
    title: 'Tableaux / Brackets de Compétition',
    object: 'Bracket / Tableau',
    destination: 'Staff / Public / Spectateur',
    priority: 'haute',
    count: 10,
    fusionTarget: '/live-bracket-management',
    strategy: 'Regrouper en 3 pages : (1) /live-bracket-management [staff — gestion], (2) /bracket-visual-editor [staff — édition visuelle], (3) /kyorugi-bracket-public [public — consultation]. Les pages par discipline deviennent des onglets.',
    tags: ['bracket', 'tableau', 'compétition'],
    pages: [
      { route: '/live-bracket-management', component: 'LiveBracketManagementPage', type: 'canonical', note: 'Gestion brackets en direct' },
      { route: '/bracket-generator', component: 'BracketGeneratorPage', type: 'variant', note: 'Génération brackets' },
      { route: '/bracket-visual-editor', component: 'BracketVisualEditorPage', type: 'variant', note: 'Éditeur visuel brackets' },
      { route: '/bracket-approval-gate', component: 'BracketApprovalGatePage', type: 'variant', note: 'Validation brackets' },
      { route: '/staff-bracket-generator', component: 'StaffBracketGeneratorPage', type: 'variant', note: 'Génération brackets — staff' },
      { route: '/live-bracket-view', component: 'LiveBracketViewPage', type: 'variant', note: 'Vue live brackets' },
      { route: '/kyorugi-bracket', component: 'KyorugiBracketPage', type: 'variant', note: 'Bracket Kyorugi — staff' },
      { route: '/kyorugi-bracket-public', component: 'KyorugiBracketPublicPage', type: 'public', note: 'Bracket Kyorugi — public' },
      { route: '/poomsae-bracket-public', component: 'PoomsaeBracketPublicPage', type: 'public', note: 'Bracket Poomsae — public' },
      { route: '/tournament-brackets', component: 'TournamentBracketsPage', type: 'variant', note: 'Brackets tournoi générique' },
    ],
  },

  // ── 12. NOTIFICATIONS ─────────────────────────────────────────────────────
  {
    id: 'notifications',
    title: 'Centre de Notifications',
    object: 'Notification',
    destination: 'Tous rôles',
    priority: 'haute',
    count: 10,
    fusionTarget: '/notification-hub',
    strategy: 'Fusionner en /notification-hub avec onglets par rôle : Toutes | Fédération | Athlète | Email. /notifications, /notification-inbox, /notification-feed sont quasi-identiques.',
    tags: ['notification', 'inbox', 'hub'],
    pages: [
      { route: '/notification-hub', component: 'NotificationHubPage', type: 'canonical', note: 'Hub notifications principal' },
      { route: '/notifications', component: 'NotificationsPage', type: 'variant', note: 'Page notifications simple' },
      { route: '/notification-inbox', component: 'NotificationInboxPage', type: 'variant', note: 'Boîte de réception' },
      { route: '/notification-feed', component: 'NotificationFeedPage', type: 'variant', note: 'Fil de notifications' },
      { route: '/central-notification-inbox', component: 'CentralNotificationInboxPage', type: 'variant', note: 'Inbox centralisée' },
      { route: '/notifications-dashboard', component: 'NotificationsDashboardPage', type: 'variant', note: 'Dashboard notifications' },
      { route: '/federation-notification-hub', component: 'FederationNotificationHubPage', type: 'variant', note: 'Hub fédération' },
      { route: '/federation-notifications', component: 'FederationNotificationsPage', type: 'variant', note: 'Notifications fédération' },
      { route: '/athlete-notifications', component: 'AthleteNotificationsPage', type: 'variant', note: 'Notifications athlète' },
      { route: '/email-notifications', component: 'ExpiryNotificationsPage', type: 'variant', note: 'Notifications email expiration' },
    ],
  },

  // ── 13. INSCRIPTIONS COMPÉTITION ──────────────────────────────────────────
  {
    id: 'competition-registration',
    title: 'Inscriptions aux Compétitions',
    object: 'Inscription',
    destination: 'Athlète / Club / Staff',
    priority: 'haute',
    count: 13,
    fusionTarget: '/competition-registration-hub',
    strategy: 'Regrouper en 3 pages : (1) /competition-registration-hub [staff — gestion], (2) /competition-enrollment [athlète/club — inscription], (3) /athlete-competition-registration-form [formulaire athlète]. Les pages par discipline (kyorugi/poomsae/casse) deviennent des onglets.',
    tags: ['inscription', 'compétition', 'enrôlement'],
    pages: [
      { route: '/competition-registration-hub', component: 'CompetitionRegistrationHub', type: 'canonical', guard: 'useClubGuard', note: 'Hub inscriptions — staff/club' },
      { route: '/registration-management', component: 'RegistrationManagementPage', type: 'variant', note: 'Gestion inscriptions' },
      { route: '/competition-enrollment', component: 'CompetitionEnrollmentPage', type: 'variant', guard: 'useAthleteGuard', note: 'Enrôlement athlète/club' },
      { route: '/competition-entry', component: 'CompetitionEntryPage', type: 'variant', note: 'Saisie inscription' },
      { route: '/competition-registration-submission', component: 'CompetitionRegistrationSubmission', type: 'variant', note: 'Soumission inscription' },
      { route: '/athlete-competition-registration-form', component: 'AthleteCompetitionRegistrationForm', type: 'variant', note: 'Formulaire inscription athlète' },
      { route: '/kyorugi-match-registration', component: 'KyorugiMatchRegistrationPage', type: 'variant', note: 'Inscription Kyorugi' },
      { route: '/kyorugi-multi-registration', component: 'KyorugiMultiRegistrationPage', type: 'variant', note: 'Inscription multiple Kyorugi' },
      { route: '/kyorugi-registration-hub', component: 'KyorugiRegistrationHubPage', type: 'variant', note: 'Hub inscriptions Kyorugi' },
      { route: '/poomsae-match-registration', component: 'PoomsaeMatchRegistrationPage', type: 'variant', note: 'Inscription Poomsae' },
      { route: '/poomsae-registration-management', component: 'PoomsaeRegistrationManagementPage', type: 'variant', note: 'Gestion inscriptions Poomsae' },
      { route: '/casse-match-registration', component: 'CasseMatchRegistrationPage', type: 'variant', note: 'Inscription Casse' },
      { route: '/casse-registration-management', component: 'CasseRegistrationManagementPage', type: 'variant', note: 'Gestion inscriptions Casse' },
    ],
  },

  // ── 14. PAIEMENTS / FINANCES ──────────────────────────────────────────────
  {
    id: 'payments',
    title: 'Paiements & Réconciliation Financière',
    object: 'Finance / Paiement',
    destination: 'Staff / Admin / Athlète',
    priority: 'haute',
    count: 10,
    fusionTarget: '/payment-invoices',
    strategy: 'Regrouper en 3 pages : (1) /payment-invoices [athlète — mes factures], (2) /payment-reconciliation [staff — réconciliation], (3) /federation-payment-admin [fédération — admin paiements]. Supprimer les doublons staff.',
    tags: ['paiement', 'finance', 'facture'],
    pages: [
      { route: '/payment-invoices', component: 'PaymentInvoicesPage', type: 'canonical', note: 'Factures — vue athlète/club' },
      { route: '/member-invoices', component: 'MemberInvoicesPage', type: 'variant', guard: 'useAthleteGuard', note: 'Factures membres' },
      { route: '/payment-reconciliation', component: 'PaymentReconciliationPage', type: 'variant', note: 'Réconciliation paiements' },
      { route: '/admin-payment-reconciliation', component: 'AdminPaymentReconciliationPage', type: 'variant', note: 'Réconciliation admin' },
      { route: '/staff-payment-reconciliation', component: 'StaffPaymentReconciliationPage', type: 'variant', guard: 'useStaffGuard', note: 'Réconciliation staff' },
      { route: '/competition-payment-management', component: 'CompetitionPaymentManagementPage', type: 'variant', note: 'Paiements compétition' },
      { route: '/staff-competition-payment-review', component: 'StaffCompetitionPaymentReviewPage', type: 'variant', note: 'Revue paiements compétition' },
      { route: '/federation-payment-admin', component: 'FederationPaymentAdminPage', type: 'variant', note: 'Admin paiements fédération' },
      { route: '/federation-payment-overview', component: 'FederationPaymentOverviewPage', type: 'variant', note: 'Vue d\'ensemble paiements' },
      { route: '/staff-overdue-invoices', component: 'StaffOverdueInvoicesPage', type: 'variant', note: 'Factures en retard' },
    ],
  },

  // ── 15. AUDIT / LOGS ──────────────────────────────────────────────────────
  {
    id: 'audit',
    title: 'Audit & Journaux d\'Activité',
    object: 'Audit / Log',
    destination: 'Super Admin / Staff',
    priority: 'moyenne',
    count: 8,
    fusionTarget: '/admin-audit-trail',
    strategy: 'Fusionner en /admin-audit-trail avec onglets : Toutes Actions | Conformité | Système | Fédération | Timeline. /admin-audit-log est un doublon direct de /admin-audit-trail.',
    tags: ['audit', 'log', 'conformité'],
    pages: [
      { route: '/admin-audit-trail', component: 'AdminAuditTrailPage', type: 'canonical', guard: 'useSuperAdminGuard', note: 'Trail audit principal' },
      { route: '/admin-audit-log', component: 'AdminAuditLogPage', type: 'variant', guard: 'useSuperAdminGuard', note: 'Log audit — doublon direct' },
      { route: '/staff-audit-changes', component: 'StaffAuditChangesPage', type: 'variant', guard: 'useStaffGuard', note: 'Changements staff' },
      { route: '/staff-system-audit', component: 'StaffSystemAuditPage', type: 'variant', guard: 'useStaffGuard', note: 'Audit système staff' },
      { route: '/compliance-audit-log', component: 'ComplianceAuditLogPage', type: 'variant', note: 'Log conformité' },
      { route: '/federation-audit', component: 'FederationAuditPage', type: 'variant', guard: 'useStaffGuard', note: 'Audit fédération' },
      { route: '/super-admin-audit-timeline', component: 'SuperAdminAuditTimelinePage', type: 'variant', note: 'Timeline audit super admin' },
      { route: '/activity-log', component: 'ActivityLogPage', type: 'variant', note: 'Journal d\'activité' },
    ],
  },

  // ── 16. RAPPORTS / ANALYTICS ──────────────────────────────────────────────
  {
    id: 'reports',
    title: 'Rapports & Analytics',
    object: 'Rapport / Analyse',
    destination: 'Staff / Admin / Fédération',
    priority: 'moyenne',
    count: 9,
    fusionTarget: '/reports',
    strategy: 'Fusionner en /reports avec onglets : Compétitions | Clubs | Athlètes | Finances | Analytics | Performances. /comprehensive-reports et /admin-reporting-dashboard couvrent les mêmes données.',
    tags: ['rapport', 'analytics', 'export'],
    pages: [
      { route: '/reports', component: 'ReportsPage', type: 'canonical', note: 'Rapports multi-rôle' },
      { route: '/federation-reports', component: 'FederationReportsPage', type: 'variant', note: 'Rapports fédération' },
      { route: '/staff-reporting', component: 'StaffReportingPage', type: 'variant', guard: 'useStaffGuard', note: 'Reporting staff' },
      { route: '/comprehensive-reports', component: 'ComprehensiveReportsPage', type: 'variant', note: 'Rapports complets' },
      { route: '/admin-reporting-dashboard', component: 'AdminReportingDashboard', type: 'variant', note: 'Dashboard reporting admin' },
      { route: '/report-builder', component: 'ReportBuilderPage', type: 'variant', note: 'Constructeur de rapports' },
      { route: '/analytics-dashboard', component: 'AnalyticsDashboardPage', type: 'variant', note: 'Dashboard analytics' },
      { route: '/federation-analytics', component: 'FederationAnalyticsPage', type: 'variant', note: 'Analytics fédération' },
      { route: '/ai-performance-dashboard', component: 'AiPerformanceDashboardPage', type: 'variant', note: 'Analyse des performances (sans IA)' },
    ],
  },

  // ── 17. EXPORTS ───────────────────────────────────────────────────────────
  {
    id: 'exports',
    title: 'Exports de Données',
    object: 'Export',
    destination: 'Staff / Admin',
    priority: 'moyenne',
    count: 8,
    fusionTarget: '/federation-exports',
    strategy: 'Fusionner en /federation-exports avec onglets : Compétitions | Athlètes | Finances | Fédération. /exports et /competition-exports sont des sous-ensembles.',
    tags: ['export', 'données', 'admin'],
    pages: [
      { route: '/federation-exports', component: 'FederationExportsPage', type: 'canonical', note: 'Exports fédération — le plus complet' },
      { route: '/exports', component: 'ExportsPage', type: 'variant', note: 'Exports généraux' },
      { route: '/admin-data-export', component: 'AdminDataExportPage', type: 'variant', guard: 'useStaffGuard(federation)', note: 'Export données admin' },
      { route: '/admin-export-center', component: 'AdminExportCenterPage', type: 'variant', note: 'Centre d\'export admin' },
      { route: '/admin-federation-exports', component: 'AdminFederationExportsPage', type: 'variant', note: 'Exports fédération admin' },
      { route: '/competition-exports', component: 'CompetitionExportsPage', type: 'variant', note: 'Exports compétition' },
      { route: '/competition-exports-enhanced', component: 'CompetitionExportsEnhancedPage', type: 'variant', note: 'Exports compétition améliorés' },
      { route: '/federation-competition-exports', component: 'FederationCompetitionExportsPage', type: 'variant', note: 'Exports compétitions fédération' },
    ],
  },

  // ── 18. COACH ─────────────────────────────────────────────────────────────
  {
    id: 'coach',
    title: 'Espace Coach',
    object: 'Coach',
    destination: 'Coach connecté',
    priority: 'moyenne',
    count: 8,
    fusionTarget: '/coach-dashboard',
    strategy: 'Conserver /coach-dashboard (canonique). /coach-portal, /coach-screen, /coach-workspace, /coach-dedicated-portal sont déjà des redirects. Fusionner /coach-club-admin, /coach-team-dashboard, /coach-competition-hub en onglets du dashboard.',
    tags: ['coach', 'dashboard', 'redirect'],
    pages: [
      { route: '/coach-dashboard', component: 'CoachDashboardPage', type: 'canonical', guard: 'useCoachGuard', note: 'Dashboard coach principal' },
      { route: '/coach-portal', component: 'CoachPortalRedirect', type: 'redirect', note: '→ /coach-dashboard' },
      { route: '/coach-screen', component: 'CoachScreenRedirect', type: 'redirect', note: '→ /coach-dashboard' },
      { route: '/coach-workspace', component: 'CoachWorkspaceRedirect', type: 'redirect', note: '→ /coach-dashboard' },
      { route: '/coach-dedicated-portal', component: 'CoachDedicatedPortalRedirect', type: 'redirect', note: '→ /coach-dashboard' },
      { route: '/coach-club-admin', component: 'CoachClubAdminPage', type: 'variant', guard: 'useCoachGuard', note: 'Admin club — coach' },
      { route: '/coach-team-dashboard', component: 'CoachTeamDashboardPage', type: 'variant', guard: 'useCoachGuard', note: 'Dashboard équipe' },
      { route: '/coach-competition-hub', component: 'CoachCompetitionHubPage', type: 'variant', guard: 'useCoachGuard', note: 'Hub compétitions coach' },
    ],
  },

  // ── 19. MESSAGERIE ────────────────────────────────────────────────────────
  {
    id: 'messaging',
    title: 'Messagerie & Communication',
    object: 'Message / Communication',
    destination: 'Tous rôles',
    priority: 'moyenne',
    count: 5,
    fusionTarget: '/messagerie',
    strategy: 'Fusionner en /messagerie avec onglets : Inbox | Diffusion | Canal Staff | Messagerie Directe. /messaging est déjà un redirect.',
    tags: ['messagerie', 'communication', 'broadcast'],
    pages: [
      { route: '/messagerie', component: 'MessageriePage', type: 'canonical', note: 'Messagerie principale (inbox/sent/archived)' },
      { route: '/messaging', component: 'MessagingRedirect', type: 'redirect', note: '→ /messagerie' },
      { route: '/federation-direct-messaging', component: 'FederationDirectMessagingPage', type: 'variant', note: 'Messagerie directe fédération' },
      { route: '/staff-channel', component: 'StaffChannelPage', type: 'variant', note: 'Canal staff' },
      { route: '/federation-broadcast-center', component: 'FederationBroadcastCenter', type: 'variant', note: 'Centre de diffusion fédération' },
    ],
  },

  // ── 20. PROFIL / COMPTE UTILISATEUR ──────────────────────────────────────
  {
    id: 'user-profile',
    title: 'Profil & Paramètres Utilisateur',
    object: 'Utilisateur / Compte',
    destination: 'Utilisateur connecté',
    priority: 'moyenne',
    count: 7,
    fusionTarget: '/account-settings',
    strategy: 'Fusionner en /account-settings avec onglets : Profil | Sécurité | Préférences. /settings, /account-management, /personal-profile, /user-profile sont quasi-identiques.',
    tags: ['profil', 'compte', 'paramètres'],
    pages: [
      { route: '/account-settings', component: 'AccountSettingsPage', type: 'canonical', note: 'Paramètres compte — le plus complet' },
      { route: '/settings', component: 'PersonalSettingsPage', type: 'variant', note: 'Paramètres personnels' },
      { route: '/account-management', component: 'AccountManagementPage', type: 'variant', note: 'Gestion compte' },
      { route: '/account-profile', component: 'AccountProfilePage', type: 'variant', note: 'Profil compte' },
      { route: '/personal-profile', component: 'PersonalProfilePage', type: 'variant', note: 'Profil personnel' },
      { route: '/user-profile', component: 'UserProfilePage', type: 'variant', note: 'Profil utilisateur' },
      { route: '/staff-profile', component: 'StaffProfilePage', type: 'variant', note: 'Profil staff' },
    ],
  },

  // ── 21. GESTION UTILISATEURS (ADMIN) ─────────────────────────────────────
  {
    id: 'user-management',
    title: 'Gestion des Utilisateurs (Admin)',
    object: 'Utilisateur',
    destination: 'Super Admin / Staff',
    priority: 'moyenne',
    count: 4,
    fusionTarget: '/admin-users',
    strategy: 'Fusionner en /admin-users avec onglets : Tous Utilisateurs | Rôles | Gestion Staff. /user-management et /staff-user-management sont des sous-ensembles.',
    tags: ['utilisateur', 'admin', 'gestion'],
    pages: [
      { route: '/admin-users', component: 'AdminUsersPage', type: 'canonical', guard: 'useSuperAdminGuard', note: 'Gestion utilisateurs admin' },
      { route: '/user-management', component: 'UserManagementPage', type: 'variant', note: 'Gestion utilisateurs générique' },
      { route: '/staff-user-management', component: 'StaffUserManagementPage', type: 'variant', guard: 'useStaffGuard', note: 'Gestion utilisateurs staff' },
      { route: '/role-management', component: 'RoleManagementPage', type: 'variant', note: 'Gestion des rôles' },
    ],
  },

  // ── 22. LIVE / TEMPS RÉEL ─────────────────────────────────────────────────
  {
    id: 'live',
    title: 'Suivi en Direct (Live)',
    object: 'Compétition Live',
    destination: 'Staff / Spectateur',
    priority: 'moyenne',
    count: 8,
    fusionTarget: '/live-tatami-dashboard',
    strategy: 'Regrouper en 2 pages : (1) /live-tatami-dashboard [staff — gestion live], (2) /scoreboard [public — affichage scores]. /live-matches, /live-results, /live-match-dashboard sont des variantes du même tableau de bord.',
    tags: ['live', 'temps-réel', 'tatami'],
    pages: [
      { route: '/live-tatami-dashboard', component: 'LiveTatamiDashboardPage', type: 'canonical', note: 'Dashboard tatami live — staff' },
      { route: '/live-match-dashboard', component: 'LiveMatchDashboardPage', type: 'variant', guard: 'useStaffGuard', note: 'Dashboard matchs live' },
      { route: '/live-matches', component: 'LiveMatchesPage', type: 'variant', note: 'Matchs en direct' },
      { route: '/live-results', component: 'LiveResultsPage', type: 'variant', note: 'Résultats en direct' },
      { route: '/live-leaderboard', component: 'LiveLeaderboardPage', type: 'variant', note: 'Classement en direct' },
      { route: '/scoreboard', component: 'ScoreboardPage', type: 'public', note: 'Tableau de scores public' },
      { route: '/competition-scoreboard', component: 'CompetitionScoreboardPage', type: 'variant', note: 'Tableau de scores compétition' },
      { route: '/competition-stream', component: 'CompetitionStreamPage', type: 'variant', note: 'Stream compétition' },
    ],
  },

  // ── 23. CLUBS ─────────────────────────────────────────────────────────────
  {
    id: 'clubs',
    title: 'Gestion des Clubs',
    object: 'Club',
    destination: 'Club Manager / Staff',
    priority: 'moyenne',
    count: 7,
    fusionTarget: '/club-manager',
    strategy: 'Fusionner en /club-manager avec onglets : Vue d\'ensemble | Membres | Athlètes | Compétitions | Finances. /club-dashboard et /club-summary-dashboard sont des doublons.',
    tags: ['club', 'gestion', 'manager'],
    pages: [
      { route: '/club-manager', component: 'ClubManagerPage', type: 'canonical', guard: 'useClubGuard', note: 'Manager club principal' },
      { route: '/club-dashboard', component: 'ClubDashboardPage', type: 'variant', guard: 'useClubGuard', note: 'Dashboard club' },
      { route: '/club-summary-dashboard', component: 'ClubSummaryDashboardPage', type: 'variant', guard: 'useClubGuard', note: 'Dashboard résumé club' },
      { route: '/club-overview', component: 'ClubOverviewPage', type: 'variant', guard: 'useClubGuard', note: 'Vue d\'ensemble club' },
      { route: '/club-members-management', component: 'ClubMembersManagementPage', type: 'variant', guard: 'useClubGuard', note: 'Gestion membres club' },
      { route: '/club-staff-athletes', component: 'ClubStaffAthletesPage', type: 'variant', note: 'Staff et athlètes club' },
      { route: '/club-competition-hub', component: 'ClubCompetitionHubPage', type: 'variant', note: 'Hub compétitions club' },
    ],
  },
];

// ─── Summary Stats ────────────────────────────────────────────────────────────

const TOTAL_PAGES = FUSION_GROUPS.reduce((acc, g) => acc + g.count, 0);
const TOTAL_GROUPS = FUSION_GROUPS.length;
const TOTAL_REDIRECTS = FUSION_GROUPS.flatMap(g => g.pages).filter(p => p.type === 'redirect').length;
const PAGES_TO_ELIMINATE = FUSION_GROUPS.reduce((acc, g) => acc + g.count - 1, 0);

// ─── Components ───────────────────────────────────────────────────────────────

const TYPE_STYLES: Record<string, string> = {
  canonical: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
  redirect:  'bg-amber-100 text-amber-800 border border-amber-200',
  variant:   'bg-blue-100 text-blue-800 border border-blue-200',
  public:    'bg-purple-100 text-purple-800 border border-purple-200',
};

const TYPE_LABELS: Record<string, string> = {
  canonical: '✓ Canonique',
  redirect:  '↩ Redirect',
  variant:   '≈ Variante',
  public:    '🌐 Public',
};

const PRIORITY_STYLES: Record<string, string> = {
  haute:   'bg-red-100 text-red-700 border border-red-200',
  moyenne: 'bg-orange-100 text-orange-700 border border-orange-200',
  basse:   'bg-gray-100 text-gray-600 border border-gray-200',
};

function GroupCard({ group, isOpen, onToggle }: { group: FusionGroup; isOpen: boolean; onToggle: () => void }) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
      {/* Header */}
      <button
        onClick={onToggle}
        className="w-full text-left px-5 py-4 flex items-start gap-4 hover:bg-gray-50 transition-colors"
      >
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${PRIORITY_STYLES[group.priority]}`}>
              Priorité {group.priority}
            </span>
            <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full border border-gray-200">
              {group.count} pages
            </span>
            {group.tags.map(t => (
              <span key={t} className="text-xs bg-indigo-50 text-indigo-600 px-2 py-0.5 rounded-full border border-indigo-100">
                #{t}
              </span>
            ))}
          </div>
          <h3 className="font-semibold text-gray-900 text-base">{group.title}</h3>
          <div className="flex flex-wrap gap-3 mt-1 text-xs text-gray-500">
            <span><span className="font-medium text-gray-700">Objet :</span> {group.object}</span>
            <span>·</span>
            <span><span className="font-medium text-gray-700">Destination :</span> {group.destination}</span>
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0 mt-1">
          <code className="text-xs bg-emerald-50 text-emerald-700 px-2 py-1 rounded border border-emerald-200 font-mono">
            {group.fusionTarget}
          </code>
          <span className="text-gray-400 text-lg">{isOpen ? '▲' : '▼'}</span>
        </div>
      </button>

      {/* Body */}
      {isOpen && (
        <div className="border-t border-gray-100 px-5 py-4 space-y-4">
          {/* Strategy */}
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
            <p className="text-xs font-semibold text-amber-800 mb-1">💡 Stratégie de fusion</p>
            <p className="text-sm text-amber-900">{group.strategy}</p>
          </div>

          {/* Pages table */}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100">
                  <th className="text-left py-2 pr-4 text-xs font-semibold text-gray-500 uppercase tracking-wide">Route</th>
                  <th className="text-left py-2 pr-4 text-xs font-semibold text-gray-500 uppercase tracking-wide">Composant</th>
                  <th className="text-left py-2 pr-4 text-xs font-semibold text-gray-500 uppercase tracking-wide">Type</th>
                  <th className="text-left py-2 text-xs font-semibold text-gray-500 uppercase tracking-wide">Note</th>
                </tr>
              </thead>
              <tbody>
                {group.pages.map((page, i) => (
                  <tr key={i} className={`border-b border-gray-50 ${page.type === 'canonical' ? 'bg-emerald-50/40' : ''}`}>
                    <td className="py-2 pr-4">
                      <code className="text-xs font-mono text-gray-800 bg-gray-100 px-1.5 py-0.5 rounded">
                        {page.route}
                      </code>
                    </td>
                    <td className="py-2 pr-4">
                      <span className="text-xs text-gray-600 font-mono">{page.component}</span>
                    </td>
                    <td className="py-2 pr-4">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${TYPE_STYLES[page.type]}`}>
                        {TYPE_LABELS[page.type]}
                      </span>
                    </td>
                    <td className="py-2">
                      <span className="text-xs text-gray-500">{page.note}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function FusionAnalysisPage() {
  const [openGroups, setOpenGroups] = useState<Set<string>>(new Set());
  const [filterPriority, setFilterPriority] = useState<'all' | 'haute' | 'moyenne' | 'basse'>('all');
  const [filterObject, setFilterObject] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const toggleGroup = (id: string) => {
    setOpenGroups(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const expandAll = () => setOpenGroups(new Set(FUSION_GROUPS.map(g => g.id)));
  const collapseAll = () => setOpenGroups(new Set());

  const objects = ['all', ...Array.from(new Set(FUSION_GROUPS.map(g => g.object)))];

  const filtered = FUSION_GROUPS.filter(g => {
    if (filterPriority !== 'all' && g.priority !== filterPriority) return false;
    if (filterObject !== 'all' && g.object !== filterObject) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return (
        g.title.toLowerCase().includes(q) ||
        g.object.toLowerCase().includes(q) ||
        g.destination.toLowerCase().includes(q) ||
        g.tags.some(t => t.includes(q)) ||
        g.pages.some(p => p.route.includes(q) || p.component.toLowerCase().includes(q))
      );
    }
    return true;
  });

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex-1">
              <h1 className="text-xl font-bold text-gray-900">
                🔀 Analyse de Fusion des Pages
              </h1>
              <p className="text-sm text-gray-500 mt-0.5">
                Identification des doublons et versions similaires — regroupement par objet, destination et spécificités
              </p>
            </div>
            <div className="flex gap-2">
              <button onClick={expandAll} className="text-xs px-3 py-1.5 bg-indigo-50 text-indigo-700 rounded-lg border border-indigo-200 hover:bg-indigo-100 transition-colors">
                Tout ouvrir
              </button>
              <button onClick={collapseAll} className="text-xs px-3 py-1.5 bg-gray-100 text-gray-600 rounded-lg border border-gray-200 hover:bg-gray-200 transition-colors">
                Tout fermer
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">

        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            { label: 'Pages analysées', value: TOTAL_PAGES, color: 'text-blue-600', bg: 'bg-blue-50', border: 'border-blue-200' },
            { label: 'Groupes de fusion', value: TOTAL_GROUPS, color: 'text-indigo-600', bg: 'bg-indigo-50', border: 'border-indigo-200' },
            { label: 'Redirects existants', value: TOTAL_REDIRECTS, color: 'text-amber-600', bg: 'bg-amber-50', border: 'border-amber-200' },
            { label: 'Pages à éliminer', value: PAGES_TO_ELIMINATE, color: 'text-red-600', bg: 'bg-red-50', border: 'border-red-200' },
          ].map(s => (
            <div key={s.label} className={`${s.bg} border ${s.border} rounded-xl p-4 text-center`}>
              <div className={`text-3xl font-bold ${s.color}`}>{s.value}</div>
              <div className="text-xs text-gray-600 mt-1 font-medium">{s.label}</div>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="bg-white rounded-xl border border-gray-200 p-4 flex flex-wrap gap-3 items-center">
          <input
            type="text"
            placeholder="Rechercher une route, composant, objet..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="flex-1 min-w-[200px] text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-300"
          />
          <div className="flex gap-2 flex-wrap">
            <span className="text-xs text-gray-500 self-center font-medium">Priorité :</span>
            {(['all', 'haute', 'moyenne', 'basse'] as const).map(p => (
              <button
                key={p}
                onClick={() => setFilterPriority(p)}
                className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${
                  filterPriority === p
                    ? 'bg-indigo-600 text-white border-indigo-600' :'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                }`}
              >
                {p === 'all' ? 'Toutes' : p.charAt(0).toUpperCase() + p.slice(1)}
              </button>
            ))}
          </div>
          <div className="flex gap-2 flex-wrap">
            <span className="text-xs text-gray-500 self-center font-medium">Objet :</span>
            <select
              value={filterObject}
              onChange={e => setFilterObject(e.target.value)}
              className="text-xs border border-gray-200 rounded-lg px-2 py-1.5 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-300"
            >
              {objects.map(o => (
                <option key={o} value={o}>{o === 'all' ? 'Tous' : o}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap gap-3 text-xs">
          {Object.entries(TYPE_LABELS).map(([type, label]) => (
            <span key={type} className={`px-2 py-1 rounded-full font-medium ${TYPE_STYLES[type]}`}>
              {label}
            </span>
          ))}
          <span className="text-gray-400 self-center">— La page canonique est la cible de fusion recommandée</span>
        </div>

        {/* Groups */}
        <div className="space-y-3">
          {filtered.length === 0 ? (
            <div className="text-center py-12 text-gray-400">
              <div className="text-4xl mb-3">🔍</div>
              <p className="text-sm">Aucun groupe ne correspond aux filtres sélectionnés.</p>
            </div>
          ) : (
            filtered.map(group => (
              <GroupCard
                key={group.id}
                group={group}
                isOpen={openGroups.has(group.id)}
                onToggle={() => toggleGroup(group.id)}
              />
            ))
          )}
        </div>

        {/* Footer note */}
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-sm text-blue-800">
          <p className="font-semibold mb-1">📋 Prochaines étapes recommandées</p>
          <ol className="list-decimal list-inside space-y-1 text-blue-700">
            <li>Commencer par les groupes <strong>Priorité haute</strong> (impact maximal sur la maintenabilité)</li>
            <li>Pour chaque groupe : valider la page canonique, puis migrer les variantes en onglets</li>
            <li>Convertir les redirects existants en redirects permanents (HTTP 301) vers la page fusionnée</li>
            <li>Supprimer les fichiers de pages obsolètes après validation</li>
            <li>Mettre à jour les liens de navigation dans TopBar, Sidebar et les guards de route</li>
          </ol>
        </div>
      </div>
    </div>
  );
}
