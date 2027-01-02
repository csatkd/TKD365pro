'use client';
import React, { useState, useEffect, useRef } from 'react';
import AppLogo from '@/components/ui/AppLogo';
import { Bell, Search, Menu, X, Shield, LogOut, User, ChevronDown, CheckCheck, LayoutGrid, ChevronRight, Home, Trophy, Calendar, Users, Settings, BarChart2, Wrench, Star, Building2,  } from 'lucide-react';
import Link from '@/lib/next-compat/link';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter, usePathname } from '@/lib/next-compat/navigation';
import { createClient } from '@/lib/supabase/client';
import GlobalSearchModal from '@/components/GlobalSearchModal';
import { getPermissions } from '@/lib/rolePermissions';
import { canAccessProtectedPathForProfile, isProtectedPath } from '@/lib/routeAccess';
import StaffNotificationPanel from '@/components/StaffNotificationPanel';
import { RoleContextualTip } from '@/components/RoleGettingStarted';



const navLinks = [
  { label: 'TKD365 pro — Landing Page', href: '/tkd365-landing', key: 'nav-tkd365-landing' },
  { label: 'Page Fédération Publique', href: '/federation-landing', key: 'nav-federation-landing' },
  { label: 'Partenaires fédéraux', href: '/federation-partners', key: 'nav-federation-partners' },
  { label: 'Portail d\'Inscription Public', href: '/public-registration', key: 'nav-public-registration' },
  { label: 'Portail Inscription Athlète', href: '/athlete-registration-portal', key: 'nav-athlete-registration-portal' },
  { label: 'Inscription Compétition — Public', href: '/competition-entry', key: 'nav-competition-entry' },
  { label: 'Calendrier Compétitions Public', href: '/competitions-publiques', key: 'nav-competitions-publiques' },
  { label: 'Portail Athlète — Compétitions & Inscriptions', href: '/public-athlete-portal', key: 'nav-public-athlete-portal' },
  { label: 'Calendrier Fédéral Unifié', href: '/federal-calendar', key: 'nav-federal-calendar' },
  { label: 'Vue Fédération — Calendrier Compétitions (Kyorugi, Poomsae, Casse)', href: '/federation-competition-calendar', key: 'nav-federation-competition-calendar' },
  { label: 'Calendrier Public des Événements', href: '/public-calendar', key: 'nav-public-calendar' },
  { label: 'Vitrine Compétitions & Inscriptions', href: '/event-showcase', key: 'nav-event-showcase' },
  { label: '✦ Gestion Centralisée Clubs & Athlètes — Recherche, Filtres, Actions Groupées & Mises à Jour Statut (Staff Fédéral)', href: '/federation-clubs-athletes-management', key: 'nav-federation-clubs-athletes-management' },
  { label: '✦ Gestion Athlètes — Staff Fédéral (Import, Profils, Ceintures, Clubs & Inscriptions)', href: '/federation-athlete-profiles', key: 'nav-federation-athlete-profiles' },
  { label: '✦ Gestion Profils Athlètes — Enregistrement, Ceintures, Clubs & Accréditations (Temps Réel)', href: '/athlete-profile-management', key: 'nav-athlete-profile-management' },
  { label: '✦ Inscriptions & Brackets Compétition — Catégories/Ceintures, Génération Auto & Résultats Live', href: '/competition-registration-brackets', key: 'nav-competition-registration-brackets' },
  { label: '✦ Athlètes Inscrits — Vue Globale (Filtres Événement/Catégorie/Statut & Actions Groupées)', href: '/enrolled-athletes-overview', key: 'nav-enrolled-athletes-overview' },
  { label: 'Tableau de bord', href: '/home-dashboard', key: 'nav-dashboard' },
  { label: 'Tableau de Bord Notifications', href: '/notifications-dashboard', key: 'nav-notifications-dashboard' },
  { label: 'Préférences d\'Alertes — Début, Score & Résultat', href: '/alert-preferences', key: 'nav-alert-preferences' },
  { label: 'Centre de Notifications', href: '/notifications', key: 'nav-notifications' },
  { label: '✦ Hub Notifications Temps Réel — Gestionnaires Club, Coachs & Admins (Compétitions, Scores & Événements Système)', href: '/notification-hub', key: 'nav-notification-hub' },
  { label: 'Messagerie', href: '/messaging', key: 'nav-messaging' },
  { label: 'Canaux Staff', href: '/staff-channel', key: 'nav-staff-channel' },
  { label: 'Messagerie Fédérale', href: '/messagerie', key: 'nav-messagerie' },
  { label: 'Inscriptions Staff', href: '/staff-event-registration', key: 'nav-staff-event-registration' },
  { label: 'Événements Publics', href: '/events-publics', key: 'nav-events-publics' },
  { label: '✦ Hub Centralisé Athlète — Compétitions Inscrites, Délais de Soumission, Résultats & Classements par Discipline', href: '/athlete-central-hub', key: 'nav-athlete-central-hub' },
  { label: 'Mon Espace Athlète', href: '/athlete-dashboard', key: 'nav-athlete-dashboard' },
  { label: 'Portail Athlète — Self-Service', href: '/athlete-portal', key: 'nav-athlete-portal' },
  { label: 'Tableau de Bord Compétition Athlète', href: '/athlete-competition-dashboard', key: 'nav-athlete-competition-dashboard' },
  { label: 'Mon Profil Athlète', href: '/athlete-my-profile', key: 'nav-athlete-my-profile' },
  { label: '✦ Mon Profil Athlète — Infos, Ceinture, Catégorie, Club, Historique Compétitions, Classements & Progression par Discipline', href: '/athlete-profile-self', key: 'nav-athlete-profile-self' },
  { label: 'Tableau de Bord Personnel Athlète', href: '/athlete-personal-dashboard', key: 'nav-athlete-personal-dashboard' },
  { label: '✦ Espace Personnel Athlète — Inscriptions Compétitions, Statuts, Événements à Venir, Historique & Médailles par Discipline', href: '/athlete-competition-enrollments', key: 'nav-athlete-competition-enrollments' },
  { label: 'Statistiques de Carrière Athlète — Taux de Victoire, Adversaires & Médailles', href: '/athlete-career-stats', key: 'nav-athlete-career-stats' },
  { label: 'Historique Performance Athlète — Ceinture, Inscriptions & Résultats par Discipline', href: '/athlete-performance-history', key: 'nav-athlete-performance-history' },
  { label: 'Mon Tableau de Bord Privé — Athlète', href: '/athlete-private-dashboard', key: 'nav-athlete-private-dashboard' },
  { label: '✦ Dashboard Membre — Profil, Classements, Inscriptions, Brackets, Programme & Certificats', href: '/member-dashboard', key: 'nav-member-dashboard' },
  { label: 'Statut de mes Candidatures — Compétitions', href: '/athlete-application-status', key: 'nav-athlete-application-status' },
  { label: '✦ Suivi Inscriptions Compétitions — Timeline, Statuts & Vérification Documents', href: '/athlete-registration-tracker', key: 'nav-athlete-registration-tracker' },
  { label: 'Mes Résultats de Compétition — Classements, Certificats & Historique', href: '/athlete-competition-results', key: 'nav-athlete-competition-results' },
  { label: '✦ Mes Résultats Matchs — Scores Finaux, Vainqueurs & Classements par Discipline (Athlète)', href: '/athlete-match-results', key: 'nav-athlete-match-results' },
  { label: 'Renouvellement Licence — Athlète', href: '/athlete-license-renewal', key: 'nav-athlete-license-renewal' },
  { label: 'Mes Factures — Espace Membre Privé', href: '/member-invoices', key: 'nav-member-invoices' },
  { label: 'Espace Athlète — Inscriptions & Grades', href: '/athlete-portal-dashboard', key: 'nav-athlete-portal-dashboard' },
  { label: 'Espace Athlète — Self-Service (Inscription, Licence, Compétition)', href: '/athlete-self-service', key: 'nav-athlete-self-service' },
  { label: '✦ Recherche & Inscription Compétitions — Discipline, Catégorie Poids/Ceinture & Aperçu Bracket', href: '/athlete-competition-search-register', key: 'nav-athlete-competition-search-register' },
  { label: 'Auto-Inscription Compétition — Staging, Catégorie & Certificat Médical', href: '/athlete-competition-self-registration', key: 'nav-athlete-competition-self-registration' },
  { label: 'Formulaire Inscription Compétition — Discipline, Catégorie & Documents', href: '/athlete-competition-registration-form', key: 'nav-athlete-competition-registration-form' },
  { label: 'Inscription Compétition — Athlète & Coach (Ceinture, Frais, Approbation Admin)', href: '/competition-registration-submission', key: 'nav-competition-registration-submission' },
  { label: 'Inscription Athlète — Profil & Compétitions', href: '/athlete-registration-profile', key: 'nav-athlete-registration-profile' },
  { label: 'Espace Coach', href: '/coach-dashboard', key: 'nav-coach-dashboard' },
  { label: 'Tableau de Bord Coach — Équipe', href: '/coach-team-dashboard', key: 'nav-coach-team-dashboard' },
  { label: 'Espace Coach — Athlètes & Compétitions', href: '/coach-screen', key: 'nav-coach-screen' },
  { label: 'Espace Coach — Compétitions & Progression', href: '/coach-competition-hub', key: 'nav-coach-competition-hub' },
  { label: 'Portail Coach — Gestion Club', href: '/coach-portal', key: 'nav-coach-portal' },
  { label: '✦ Interface Coach Dédiée — Équipes, Roster, Calendrier, Tatamis & Métriques par Discipline', href: '/coach-interface', key: 'nav-coach-interface' },
  { label: '✦ Interface Coach & Arbitre — Scores, Classements, Résultats & Sync Tatamis Temps Réel', href: '/coach-referee-interface', key: 'nav-coach-referee-interface' },
  { label: 'Portail Coach Dédié — Athlètes, Roster & Exercices', href: '/coach-dedicated-portal', key: 'nav-coach-dedicated-portal' },
  { label: 'Workspace Coach — Roster, Ceintures & Compétitions', href: '/coach-workspace', key: 'nav-coach-workspace' },
  { label: 'Matching Coach — Athlète', href: '/coach-athlete-matching', key: 'nav-coach-athlete-matching' },
  { label: 'Résultats Athlètes — Coach', href: '/coach-athlete-results', key: 'nav-coach-athlete-results' },
  { label: 'Revue Scores & Litiges — Coach', href: '/coach-score-dispute-review', key: 'nav-coach-score-dispute-review' },
  { label: 'Inscriptions Compétition — Suivi Club Coach', href: '/coach-club-registrations', key: 'nav-coach-club-registrations' },
  { label: '✦ Pool Athlètes Coach — Effectif, Inscriptions par Discipline, Classements & Prochains Matchs', href: '/coach-athlete-pool', key: 'nav-coach-athlete-pool' },
  { label: '✦ Tableau de Bord Personnel Coach — Athlètes Inscrits, Statuts d\'Inscription, Compétitions & Métriques Équipe', href: '/coach-personal-dashboard', key: 'nav-coach-personal-dashboard' },
  { label: '✦ Dashboard Coach — Roster, Grades/Classements, Inscriptions Compétitions, Ressources & Notifications', href: '/coach-management-dashboard', key: 'nav-coach-management-dashboard' },
  { label: '✦ Dashboard Coach Dédié — Athlètes Assignés, Suivi Soumissions & Rôles Jugement/Notation Matchs en Direct', href: '/coach-live-judging-dashboard', key: 'nav-coach-live-judging-dashboard' },
  { label: '✦ Écran Coach — Athlètes Assignés, Inscriptions Événements, Résultats Matchs en Direct & Stats par Discipline', href: '/coach-athlete-dashboard', key: 'nav-coach-athlete-dashboard' },
  { label: 'Feedback Post-Match — Athlètes (Notation, Réflexion & Notes Coach)', href: '/post-match-feedback', key: 'nav-post-match-feedback' },
  { label: 'Revue Litiges — Staff Fédéral (Approbation & Scores)', href: '/federation-dispute-review', key: 'nav-federation-dispute-review' },
  { label: 'Appels Finaux — Directeurs Fédéraux & Autorités Nationales', href: '/federation-director-appeals', key: 'nav-federation-director-appeals' },
  { label: 'Litiges Résultats — Directeur Fédéral (Preuves, Décision & Rollback Bracket)', href: '/director-match-dispute-review', key: 'nav-director-match-dispute-review' },
  { label: 'Tableau de Bord Exécutif — Direction Fédérale', href: '/federation-executive-dashboard', key: 'nav-federation-executive-dashboard' },
  { label: '✦ Admin Directeur Fédéral — Rôles, Approbation Événements & Audit Permissions', href: '/federation-director-admin', key: 'nav-federation-director-admin' },
  { label: 'Gestion des Arbitres — Disponibilités & Évaluations', href: '/arbiter-management', key: 'nav-arbiter-management' },
  { label: 'Assignation Arbitres — Tatamis, Conflits & Disponibilités', href: '/arbiter-tatami-assignment', key: 'nav-arbiter-tatami-assignment' },
  { label: 'Planificateur Staff Fédéral — Tatamis, Compétitions & Disciplines', href: '/federation-staff-scheduler', key: 'nav-federation-staff-scheduler' },
  { label: 'Tableau de Bord Staff — Assignation Tatamis, Créneaux & Conflits (Kyorugi, Poomsae, Casse)', href: '/staff-tatami-dashboard', key: 'nav-staff-tatami-dashboard' },
  { label: 'Générateur Brackets & Appariements — Auto-Seeding par Grade & Catégorie (Staff)', href: '/staff-bracket-generator', key: 'nav-staff-bracket-generator' },
  { label: '✦ Gestion Brackets Tournoi — Création, Auto-Seeding par Rang/Poids/Catégorie, Tatamis & Statuts Temps Réel (Admin/Coach)', href: '/tournament-bracket-management', key: 'nav-tournament-bracket-management' },
  { label: '✦ Brackets Tournoi Staff Fédéral — Pools Catégories Poids, Seeding, Édition & Avancement Rounds Temps Réel', href: '/federation-tournament-brackets', key: 'nav-federation-tournament-brackets' },
  { label: '✦ Configuration Brackets Tournoi — Algorithme Seeding, Assignation Poules & Structure Rounds (Avant Compétition)', href: '/tournament-bracket-config', key: 'nav-tournament-bracket-config' },
  { label: '✦ Hub Tournoi en Direct — Matchs Actifs, Scores Live, Progression Brackets & Assignation Rings (Temps Réel)', href: '/tournament-live-hub', key: 'nav-tournament-live-hub' },
  { label: '✦ Panneau de Contrôle Tournoi — Démarrer/Pause/Fin Rounds, Déplacer Matchs entre Rings & Overrides Temps Réel (Staff Fédéral)', href: '/tournament-control-panel', key: 'nav-tournament-control-panel' },
  { label: '✦ Calendrier Tournoi — Planification Matchs, Rings & Appariements Athlètes par Pool Bracket (Staff Fédéral)', href: '/tournament-match-calendar', key: 'nav-tournament-match-calendar' },
  { label: '✦ Résultats Tournoi Public — Brackets Finaux, Classements par Catégorie Poids/Discipline & Progression Athlètes', href: '/tournament-public-results', key: 'nav-tournament-public-results' },
  { label: '✦ Dashboard Athlète/Coach — Position Bracket, Matchs à Venir, Adversaires & Résultats Temps Réel', href: '/athlete-coach-bracket-dashboard', key: 'nav-athlete-coach-bracket-dashboard' },
  { label: 'Éditeur Visuel Brackets — Tirages → Tatami, Drag-Drop, Rings & Sync Tableau de Scores', href: '/bracket-visual-editor', key: 'nav-bracket-visual-editor' },
  { label: '✦ Enregistrement Scores Combats — Saisie Arbitres, Médailles, Résultats & Brackets Tournoi (Toutes Disciplines)', href: '/bout-scores-recorder', key: 'nav-bout-scores-recorder' },
  { label: 'Saisie Scores Kyorugi — Points, Pénalités & Vainqueur Temps Réel (Staff)', href: '/staff-kyorugi-scoring', key: 'nav-staff-kyorugi-scoring' },
  { label: 'Saisie Scores Poomsae — Technique, Présentation & Précision (Staff)', href: '/staff-poomsae-scoring', key: 'nav-staff-poomsae-scoring' },
  { label: 'Saisie Scores Casse — Puissance, Précision & Difficulté (Staff)', href: '/staff-casse-scoring', key: 'nav-staff-casse-scoring' },
  { label: '✦ Résultats Matchs en Direct — Kyorugi, Poomsae & Casse (Staff)', href: '/staff-live-match-results', key: 'nav-staff-live-match-results' },
  { label: '✦ Saisie Scores Live Compétition — Points, Gam-Jeom, Vainqueurs & Statuts Matchs (Temps Réel)', href: '/live-match-score-recorder', key: 'nav-live-match-score-recorder' },
  { label: '✦ Arbitrage Tournoi — Scores, Avertissements (Kyong-Go/Gam-Jeom) & Résultats Matchs en Temps Réel', href: '/referee-tournament-scoring', key: 'nav-referee-tournament-scoring' },
  { label: '✦ Assignation Arbitres & Juges — Disponibilités, Rôles, Tatamis & Sync Temps Réel', href: '/referee-judge-assignments', key: 'nav-referee-judge-assignments' },
  { label: '✦ Profils Officiels — Disponibilités, Accréditations, Qualifications & Coordonnées (Juges & Arbitres)', href: '/federation-official-profiles', key: 'nav-federation-official-profiles' },
  { label: '✦ Assignation Officiels Matchs & Rings — Arbitres & Juges par Round (Staff Fédéral)', href: '/federation-staff-match-assignments', key: 'nav-federation-staff-match-assignments' },
  { label: '✦ Détails Événement — Règlement, Programme par Discipline/Round, Équipes & Gestion Inscriptions/Brackets', href: '/event-details', key: 'nav-event-details' },
  { label: 'Scores en Direct — Athlètes & Coaches (Kyorugi, Poomsae par Catégorie)', href: '/athlete-coach-live-scores', key: 'nav-athlete-coach-live-scores' },
  { label: 'Espace Arbitre', href: '/referee-dashboard', key: 'nav-referee-dashboard' },
  { label: 'Espace Arbitre — Compétitions & Scores', href: '/referee-competition-hub', key: 'nav-referee-competition-hub' },
  { label: 'Interface Scoring Arbitre', href: '/referee-scoring', key: 'nav-referee-scoring' },
  { label: 'Saisie Scores — Arbitre', href: '/match-scoring-input', key: 'nav-match-scoring-input' },
  { label: 'Interface Arbitre — Saisie Tatami Temps Réel', href: '/arbiter-tatami-scoring', key: 'nav-arbiter-tatami-scoring' },
  { label: 'Interface Arbitre Temps Réel — Bracket, Scores & Avancement', href: '/referee-interface', key: 'nav-referee-interface' },
  { label: 'Saisie Scores Temps Réel — Kyorugi / Poomsae / Casse', href: '/arbiter-score-submission', key: 'nav-arbiter-score-submission' },
  { label: '✦ Saisie Scores Live — Arbitres & Juges (Écran Unique · Kyorugi, Poomsae & Casse · Bracket & Résultats Publics Temps Réel)', href: '/arbitre-live-scoring', key: 'nav-arbitre-live-scoring' },
  { label: '✦ Calendrier Interactif — Toutes Compétitions Kyorugi, Poomsae & Casse (Dates, Rounds, Statuts & Accès Live)', href: '/competition-interactive-calendar', key: 'nav-competition-interactive-calendar' },
  { label: '✦ Compte à Rebours Live — Kyorugi, Poomsae & Casse (Rounds, Pause/Reprise & Brackets Temps Réel)', href: '/live-match-countdown', key: 'nav-live-match-countdown' },
  { label: '✦ Saisie Scores Matchs — Kyorugi, Poomsae & Casse (Calcul Temps Réel & Progression Brackets)', href: '/score-input', key: 'nav-score-input' },
  { label: '✦ Tableau de Bord Final — Scores, Classements, Brackets & Projections Médailles', href: '/competition-final-dashboard', key: 'nav-competition-final-dashboard' },
  { label: 'Espace Club', href: '/club-dashboard', key: 'nav-club-dashboard' },
  { label: 'Vue d\'ensemble Club', href: '/club-overview', key: 'nav-club-overview' },
  { label: 'Gestionnaire Club', href: '/club-manager', key: 'nav-club-manager' },
  { label: '✦ Tableau de Bord Personnel Gestionnaire Club — Athlètes Inscrits, Statistiques, Pipeline d\'Inscription & Calendrier Compétitions Équipe', href: '/club-manager-personal-dashboard', key: 'nav-club-manager-personal-dashboard' },
  { label: '✦ Interface Gestionnaire Club — Athlètes Affiliés, Roster, Compétitions, Tatamis & Revenus', href: '/club-manager-interface', key: 'nav-club-manager-interface' },
  { label: 'Gestion des Membres du Club', href: '/club-members-management', key: 'nav-club-members-management' },
  { label: 'Comptabilité autonome du club', href: '/club-finance', key: 'nav-club-finance' },
  { label: 'Abonnements & Facturation Club', href: '/club-subscription-billing', key: 'nav-club-subscription-billing' },
  { label: 'Recouvrement — Factures en Retard', href: '/staff-overdue-invoices', key: 'nav-staff-overdue-invoices' },
  { label: 'Agenda du Club — Planning & Événements', href: '/club-agenda', key: 'nav-club-agenda' },
  { label: 'Documents du Club — Contrats & Certificats', href: '/club-documents', key: 'nav-club-documents' },
  { label: 'Tableau de Bord Club — Synthèse', href: '/club-summary-dashboard', key: 'nav-club-summary-dashboard' },
  { label: 'Inscriptions Compétition — Club', href: '/club-competition-registration', key: 'nav-club-competition-registration' },
  { label: 'Admin Coach & Club', href: '/coach-club-admin', key: 'nav-coach-club-admin' },
  { label: 'Espace Club — Compétitions & Effectif', href: '/club-competition-hub', key: 'nav-club-competition-hub' },
  { label: 'Gestion Athlètes Club — Inscriptions & Paiements', href: '/club-staff-athletes', key: 'nav-club-staff-athletes' },
  { label: '✦ Hub Opérations Club — Profils, Coachs, Membres, Coordonnées, Frais & Communication', href: '/staff-club-hub', key: 'nav-staff-club-hub' },
  { label: '✦ Panneau Admin Fédéral — Utilisateurs, Compétitions, Modèles, Ressources & Rapports', href: '/federation-management-panel', key: 'nav-federation-management-panel' },
  { label: '✦ Créer Compétition — Panneau Fédéral (Discipline, Tatamis, Date/Heure & Délais Inscription)', href: '/federation-competition-creation', key: 'nav-federation-competition-creation' },
  { label: 'Admin Fédération', href: '/federation-admin-dashboard', key: 'nav-federation-admin-dashboard' },
  { label: '✦ Administration Fédérale — Compétitions, Vérification, Audit & Contrôle Accès', href: '/federation-admin', key: 'nav-federation-admin' },
  { label: 'Hub Administrateur Fédéral', href: '/federation-admin-hub', key: 'nav-federation-admin-hub' },
  { label: '✦ Espace Personnel Staff Fédéral — KPIs Plateforme, Approbations, Supervision Événements, Tendances Inscriptions & Alertes Système', href: '/federation-staff-workspace', key: 'nav-federation-staff-workspace' },
  { label: '✦ Panneau Staff Unifié — Inscriptions, Compétitions, Rôles, Athlètes, Formations & Notifications', href: '/staff-panel', key: 'nav-staff-panel' },
  { label: 'Admin Staff', href: '/staff-admin', key: 'nav-staff-admin' },
  { label: 'Administration du Staff', href: '/staff-administration', key: 'nav-staff-administration' },
  { label: 'Oversight Fédéral', href: '/oversight-dashboard', key: 'nav-oversight-dashboard' },
  { label: 'Revue Dossiers Clubs', href: '/federation-dossier-review', key: 'nav-federation-dossier-review' },
  { label: 'Revue Dossiers Athlètes — Inscriptions Compétition', href: '/staff-athlete-dossier-review', key: 'nav-staff-athlete-dossier-review' },
  { label: 'Tableau de Bord Revue Inscriptions — Documents & Approbation', href: '/staff-registration-review', key: 'nav-staff-registration-review' },
  { label: 'Enregistrement Résultats — Scores, Classements & Médailles (Staff)', href: '/staff-results-recorder', key: 'nav-staff-results-recorder' },
  { label: 'Tableau de Bord — Inscriptions Athlètes (Validation & Licences)', href: '/federation-registration-review', key: 'nav-federation-registration-review' },
  { label: 'Rattachement des Dossiers Vérifiés', href: '/federation-record-linking', key: 'nav-federation-record-linking' },
  { label: '✦ Validation Inscriptions Athlètes — Approuver, Refuser, Liste d\'attente', href: '/registration-review-admin', key: 'nav-registration-review-admin' },
  { label: 'Registre des Licences TKD — Archives Fédérales', href: '/license-registry', key: 'nav-license-registry' },
  { label: 'Compétitions', href: '/competitions', key: 'nav-competitions' },
  { label: 'Définir une Compétition', href: '/competition-definition', key: 'nav-competition-definition' },
  { label: '✦ Wizard Unifié — Créer une Compétition (Discipline, Catégories, Phases, Tatamis, Règlement & Avancement Auto)', href: '/competition-wizard', key: 'nav-competition-wizard' },
  { label: 'Créer une Compétition — Discipline, Catégories, Phases, Tatamis & Avancement Auto', href: '/competition-creation', key: 'nav-competition-creation' },
  { label: 'Nouvelle Compétition — Staff Fédéral (Nom, Date, Lieu, Catégories, Règles & RT)', href: '/federation-competition-setup', key: 'nav-federation-competition-setup' },
  { label: 'Panel Admin — Compétitions', href: '/competition-admin', key: 'nav-competition-admin' },
  { label: 'Panel Admin — Événements, Catégories & Tableaux', href: '/admin-event-panel', key: 'nav-admin-event-panel' },
  { label: 'Configuration Événements — Dates, Tatamis, Juges, Brackets & Catégories', href: '/admin-event-config', key: 'nav-admin-event-config' },
  { label: 'Instances Compétition — Créer, Cloner, Fenêtres Inscription & Archives', href: '/competition-instance-management', key: 'nav-competition-instance-management' },
  { label: 'Kyorugi', href: '/kyorugi', key: 'nav-kyorugi' },
  { label: 'Gestion Kyorugi', href: '/kyorugi-manage', key: 'nav-kyorugi-manage' },
  { label: 'Hub Inscriptions Kyorugi — Revue Staff', href: '/kyorugi-registration-hub', key: 'nav-kyorugi-registration-hub' },
  { label: 'Inscription Kyorugi — Catégorie Poids, Ceinture, Coach & Paiement', href: '/kyorugi-match-registration', key: 'nav-kyorugi-match-registration' },
  { label: 'Inscription Kyorugi Multi-Athlètes — Poids, Ceinture, Âge, Double Coach & Paiements', href: '/kyorugi-multi-registration', key: 'nav-kyorugi-multi-registration' },
  { label: 'Appariements Kyorugi — Round-Robin & Élimination Directe par Catégorie', href: '/kyorugi-match-pairings', key: 'nav-kyorugi-match-pairings' },
  { label: 'Appariements Kyorugi — Round-Robin, Élimination Directe & Double Élimination', href: '/kyorugi-pairings', key: 'nav-kyorugi-pairings' },
  { label: 'Tableau Kyorugi', href: '/kyorugi-bracket', key: 'nav-kyorugi-bracket' },
  { label: 'Tableau Public Kyorugi', href: '/kyorugi-bracket-public', key: 'nav-kyorugi-bracket-public' },
  { label: 'Vue Spectateurs Kyorugi — Scores & Progression en Direct', href: '/kyorugi-spectator-view', key: 'nav-kyorugi-spectator-view' },
  { label: 'Vue Spectateurs Kyorugi — Scoring Juges, Rounds & Classements Temps Réel', href: '/kyorugi-judge-spectator-view', key: 'nav-kyorugi-judge-spectator-view' },
  { label: 'Résultats Finaux Kyorugi — Médailles & Classements', href: '/kyorugi-final-results', key: 'nav-kyorugi-final-results' },
  { label: 'Publication Résultats Kyorugi — Classements, Podium & Palmarès Clubs', href: '/kyorugi-results-publisher', key: 'nav-kyorugi-results-publisher' },
  { label: 'Vue Spectateurs — Résultats Finaux Kyorugi, Podium & Palmarès Clubs Temps Réel', href: '/kyorugi-final-spectator-view', key: 'nav-kyorugi-final-spectator-view' },
  { label: 'Gestion Tableaux en Direct', href: '/live-bracket-management', key: 'nav-live-bracket-management' },
  { label: 'Vue Live Tableaux — Scores & Classements', href: '/live-bracket-view', key: 'nav-live-bracket-view' },
  { label: 'Validation des Tableaux', href: '/bracket-approval-gate', key: 'nav-bracket-approval-gate' },
  { label: 'Publication & Visibilité Résultats — Brackets, Programme & Page Publique', href: '/results-visibility-admin', key: 'nav-results-visibility-admin' },
  { label: 'Catégories Âges & Poids — Kyorugi', href: '/age-weight-categories', key: 'nav-age-weight-categories' },
  { label: 'Poomsae', href: '/poomsae', key: 'nav-poomsae' },
  { label: 'Tableau Public Poomsae', href: '/poomsae-bracket-public', key: 'nav-poomsae-bracket-public' },
  { label: 'Inscriptions Poomsae — Gestion des Formulaires', href: '/poomsae-registration-management', key: 'nav-poomsae-registration-management' },
  { label: 'Inscription Poomsae — Grade Ceinture, Catégorie Âge, Coach & Paiement', href: '/poomsae-match-registration', key: 'nav-poomsae-match-registration' },
  { label: 'Résultats Finaux Poomsae — Classements & Palmarès Clubs', href: '/poomsae-final-results', key: 'nav-poomsae-final-results' },
  { label: 'Vue Spectateurs Poomsae — Scores Juges & Résultats Temps Réel', href: '/poomsae-spectator-view', key: 'nav-poomsae-spectator-view' },
  { label: 'Inscriptions Casse — Difficulté Planches, Poids & Paiements', href: '/casse-registration-management', key: 'nav-casse-registration-management' },
  { label: 'Inscription Casse — Catégorie Poids, Ceinture, Difficulté, Coach & Paiement', href: '/casse-match-registration', key: 'nav-casse-match-registration' },
  { label: 'Appariements Poomsae — Round-Robin, Élimination Directe & Double Élimination', href: '/poomsae-pairings', key: 'nav-poomsae-pairings' },
  { label: 'Appariements Casse — Round-Robin, Élimination Directe & Double Élimination', href: '/casse-pairings', key: 'nav-casse-pairings' },
  { label: 'Appariements Poomsae & Casse — Round-Robin & Élimination Directe par Ceinture, Poids & Difficulté', href: '/poomsae-casse-match-pairings', key: 'nav-poomsae-casse-match-pairings' },
  { label: 'Résultats Finaux Casse — Classements & Palmarès Clubs', href: '/casse-final-results', key: 'nav-casse-final-results' },
  { label: 'Vue Spectateurs Casse — Scores Juges & Résultats Temps Réel', href: '/casse-spectator-view', key: 'nav-casse-spectator-view' },
  { label: '✦ Vue Publique Spectateurs — Scores Matchs, Classements & Palmarès Médailles Temps Réel (Tous Tatamis & Compétitions)', href: '/public-spectator-view', key: 'nav-public-spectator-view' },
  { label: 'Vue Spectateur Brackets — Kyorugi, Poomsae & Casse en Temps Réel', href: '/spectator-bracket-view', key: 'nav-spectator-bracket-view' },
  { label: 'Stats Athlète', href: '/athlete-stats', key: 'nav-athlete-stats' },
  { label: 'Analytics Athlètes', href: '/athlete-analytics', key: 'nav-athlete-analytics' },
  { label: 'Profil Complet Athlète — Ceintures, Examens, Assiduité & Classements', href: '/athlete-comprehensive-profile', key: 'nav-athlete-comprehensive-profile' },
  { label: 'Événements', href: '/events', key: 'nav-events' },
  { label: '✦ Gestion Événements — Staff Fédéral (Kyorugi, Poomsae & Casse · Créer, Modifier, Supprimer)', href: '/federation-events-management', key: 'nav-federation-events-management' },
  { label: '✦ Planification Événements — Admin Fédéral (Calendrier, Fenêtres Inscription, Disciplines & Capacité)', href: '/federation-event-scheduler', key: 'nav-federation-event-scheduler' },
  { label: 'Pointage Événement', href: '/event-checkin', key: 'nav-event-checkin' },
  { label: 'Pointage & Pesées — Scan QR', href: '/event-pointage', key: 'nav-event-pointage' },
  { label: 'Check-in Unifié Jour J — QR, Pesée & Offline', href: '/unified-checkin', key: 'nav-unified-checkin' },
  { label: 'Accréditations — Scan QR & Contrôle d’accès', href: '/accreditation-scan', key: 'nav-accreditation-scan' },
  { label: 'Matchs en Direct — Public (Scores, Athlètes & Tatami)', href: '/live-matches', key: 'nav-live-matches' },
  { label: 'Résultats Compétition en Direct — Classements, Podiums & Médailles par Catégorie', href: '/live-competition-results', key: 'nav-live-competition-results' },
  { label: 'Résultats Matchs', href: '/match-results', key: 'nav-match-results' },
  { label: 'Résultats & Palmarès', href: '/match-outcomes', key: 'nav-match-outcomes' },
  { label: 'Tableau de Bord Live', href: '/live-match-dashboard', key: 'nav-live-match-dashboard' },
  { label: 'Tableau de Bord Opérationnel', href: '/operations-dashboard', key: 'nav-operations-dashboard' },
  { label: 'Grades', href: '/grades', key: 'nav-grades' },
  { label: 'Passages de Grade', href: '/passage-grades', key: 'nav-passage-grades' },
  { label: 'Progression des Grades', href: '/belt-progression', key: 'nav-belt-progression' },
  { label: 'Examens de Passage — Planification', href: '/belt-exam-scheduling', key: 'nav-belt-exam-scheduling' },
  { label: 'Sessions d\'Examen de Grade — Candidats, Éligibilité & Approbation', href: '/exam-sessions', key: 'nav-exam-sessions' },
  { label: 'Saisie Scores Examen — Technique, Présentation & Difficulté par Juge & Round (Staff)', href: '/exam-grade-scoring', key: 'nav-exam-grade-scoring' },
  { label: 'Examens de Passage — Résultats & Publication', href: '/belt-exam-results', key: 'nav-belt-exam-results' },
  { label: 'Outils Planificateur — Modèles, Import & Conflits', href: '/exam-planner-tools', key: 'nav-exam-planner-tools' },
  { label: 'Athlètes', href: '/athletes', key: 'nav-athletes' },
  { label: 'Profil Athlète', href: '/athlete-profile', key: 'nav-athlete-profile' },
  { label: 'Fiche Individuelle Athlète — Compétitions, Ceintures & Stats', href: '/athlete-individual-record', key: 'nav-athlete-individual-record' },
  { label: 'Gestion Athlètes — Fédération', href: '/federation-athlete-management', key: 'nav-federation-athlete-management' },
  { label: 'Gestion Masse Athlètes — Fédération', href: '/federation-athletes', key: 'nav-federation-athletes' },
  { label: 'Résultats Compétitions', href: '/competition-outcomes', key: 'nav-competition-outcomes' },
  { label: 'Résultats Finaux & Classements', href: '/competition-results', key: 'nav-competition-results' },
  { label: 'Classements Officiels Finaux — Agrégation Scores Juges par Discipline, Poids & Ceinture', href: '/official-final-standings', key: 'nav-official-final-standings' },
  { label: 'Résultats Officiels — Médaillés & Palmarès', href: '/official-competition-results', key: 'nav-official-competition-results' },
  { label: 'Résultats Unifiés — Athlètes & Coaches (Médailles, Podiums & Classements)', href: '/unified-competition-results', key: 'nav-unified-competition-results' },
  { label: 'Publication Classements Nationaux — Rangs & Médailles', href: '/push-competition-results', key: 'nav-push-competition-results' },
  { label: 'Enregistrement Post-Compétition', href: '/post-competition-recorder', key: 'nav-post-competition-recorder' },
  { label: 'Archives Compétitions', href: '/competition-archive', key: 'nav-competition-archive' },
  { label: 'Porte d\'Archivage Formel — Directeur, Snapshot Résultats & Transition Archivé', href: '/competition-archive-gate', key: 'nav-competition-archive-gate' },
  { label: 'Super Admin — Permissions', href: '/super-admin-permissions', key: 'nav-super-admin-permissions' },
  { label: 'Panneau de Contrôle Admin', href: '/admin-control-panel', key: 'nav-admin-control-panel' },
  { label: 'Tableau de Bord Analytique', href: '/analytics-dashboard', key: 'nav-analytics-dashboard' },
  { label: 'Analyse des performances', href: '/ai-performance-dashboard', key: 'nav-ai-performance-dashboard' },
  { label: 'Modèles Accréditations, Licences & Badges', href: '/admin-templates', key: 'nav-admin-templates' },
  { label: 'Profil Fédération', href: '/federation-profile', key: 'nav-federation-profile' },
  { label: 'Annuaire des Clubs', href: '/clubs-directory', key: 'nav-clubs-directory' },
  { label: 'Gestion du Contenu', href: '/admin-content', key: 'nav-admin-content' },
  { label: 'Journal d\'Audit Admin', href: '/admin-audit-trail', key: 'nav-admin-audit-trail' },
  { label: 'Journal d\'Audit Complet', href: '/admin-audit-log', key: 'nav-admin-audit-log' },
  { label: 'Audit Système Staff', href: '/staff-system-audit', key: 'nav-staff-system-audit' },
  { label: 'Audit Fédération', href: '/federation-audit', key: 'nav-federation-audit' },
  { label: 'Journal d\'Audit — Conformité & Litiges', href: '/compliance-audit-log', key: 'nav-compliance-audit-log' },
  { label: 'Populateur de Données', href: '/admin-data-populator', key: 'nav-admin-data-populator' },
  { label: 'Portail d\'Inscription', href: '/athlete-registration', key: 'nav-athlete-registration' },
  { label: 'Métriques Fédération Temps Réel — Examens, Compétitions, Ceintures, Clubs & Staff', href: '/federation-metrics-dashboard', key: 'nav-federation-metrics-dashboard' },
  { label: 'Registre Unifié Athlètes — Ceintures, Examens, Club & Coordonnées', href: '/athlete-registry', key: 'nav-athlete-registry' },
  { label: 'Base de Données Athlètes', href: '/athlete-database', key: 'nav-athlete-database' },
  { label: 'Profils Athlètes — Recherche & Filtres', href: '/athlete-profiles', key: 'nav-athlete-profiles' },
  { label: 'Gestion des Athlètes', href: '/athlete-management', key: 'nav-athlete-management' },
  { label: 'Module de Pesée', href: '/weigh-in', key: 'nav-weigh-in' },
  { label: 'Gestion des Inscriptions', href: '/registration-management', key: 'nav-registration-management' },
  { label: 'Compétitions & Inscriptions', href: '/competition-registration-hub', key: 'nav-competition-registration-hub' },
  { label: 'Générateur de Rapports Admin', href: '/report-builder', key: 'nav-report-builder' },
  { label: 'Rapports & Exports Événement', href: '/event-reports', key: 'nav-event-reports' },
  { label: 'Génération de Tableaux', href: '/bracket-generator', key: 'nav-bracket-generator' },
  { label: 'Tirages au Sort — Kyorugi par Catégorie', href: '/tirages-au-sort', key: 'nav-tirages-au-sort' },
  { label: 'Approbation des Tirages — Validation Staff', href: '/tirages-au-sort-approval', key: 'nav-tirages-au-sort-approval' },
  { label: 'Validation Tirages — Directeur de Compétition (Approbation Officielle & Conflits)', href: '/draw-validation-director', key: 'nav-draw-validation-director' },
  { label: 'Planification Tatamis — Créneaux & Suivi', href: '/tatami-scheduling', key: 'nav-tatami-scheduling' },
  { label: 'Feuille de Match — Imprimable', href: '/feuille-de-match', key: 'nav-feuille-de-match' },
  { label: 'Vérification Présences — Jour J', href: '/competition-day-attendance', key: 'nav-competition-day-attendance' },
  { label: 'Affectation des Arbitres', href: '/referee-assignment', key: 'nav-referee-assignment' },
  { label: 'Gestion des Officiels', href: '/officials-management', key: 'nav-officials-management' },
  { label: 'Gestion des Aires de Combat', href: '/tatami-scoring', key: 'nav-tatami-scoring' },
  { label: 'Tableau de Bord Tatamis Live', href: '/live-tatami-dashboard', key: 'nav-live-tatami-dashboard' },
  { label: 'Tableau de Bord Directeur — Multi-Tatamis Temps Réel', href: '/competition-director-dashboard', key: 'nav-competition-director-dashboard' },
  { label: '✦ Centre de Commandement Temps Réel — Tatamis, Matchs Live, Disciplines, Incidents & Actions Rapides', href: '/competition-command-center', key: 'nav-competition-command-center' },
  { label: '✦ Incidents Médicaux Tatami — Blessure, Disqualification, Abandon · Notification Médicale & Avancement Bracket', href: '/staff-medical-incident', key: 'nav-staff-medical-incident' },
  { label: '✦ Validation Pré-Compétition — Brackets, Tatamis, Arbitres, Pesées & Certificats Médicaux · Checklist Go/No-Go', href: '/staff-precompetition-validation', key: 'nav-staff-precompetition-validation' },
  { label: 'Validations en attente', href: '/validation-centralisee', key: 'nav-validation-centralisee' },
  { label: '✦ Gestion Forfaits — Absences Pesée/Check-in, Avancement Bracket & Suivi Statuts', href: '/staff-forfeit-management', key: 'nav-staff-forfeit-management' },
  { label: '✦ Workflow Matchs à Égalité Kyorugi — Rounds Égaux, Golden Point & Décision Arbitre (Priorité / Point de Bénéfice)', href: '/kyorugi-tied-match-workflow', key: 'nav-kyorugi-tied-match-workflow' },
  { label: '✦ Approbation Directeur — Révision Scores Finaux, Signature Numérique & Publication Officielle vers Athlètes & Classements', href: '/director-results-approval', key: 'nav-director-results-approval' },
  { label: '✦ Statistiques Consolidées — Participation par Discipline, Résultats, Incidents, Classement Clubs & Réconciliation Financière (Export PDF)', href: '/competition-consolidated-stats', key: 'nav-competition-consolidated-stats' },
  { label: 'Gestion des Juges', href: '/judge-management', key: 'nav-judge-management' },
  { label: 'Staff Juges — Enregistrement & Certifications', href: '/judge-staff', key: 'nav-judge-staff' },
  { label: 'Conception Compétitions', href: '/competition-design', key: 'nav-competition-design' },
  { label: 'Paramètres Compétitions', href: '/competition-settings', key: 'nav-competition-settings' },
  { label: 'Gestion des Compétitions', href: '/competition-management', key: 'nav-competition-management' },
  { label: 'Tableaux de Tournoi', href: '/tournament-brackets', key: 'nav-tournament-brackets' },
  { label: 'Rapports Staff — Export', href: '/staff-reporting', key: 'nav-staff-reporting' },
  { label: 'Réconciliation Paiements', href: '/staff-payment-reconciliation', key: 'nav-staff-payment-reconciliation' },
  { label: 'Réconciliation Admin — Reçus vs Attendus', href: '/admin-payment-reconciliation', key: 'nav-admin-payment-reconciliation' },
  { label: 'Validation Mobile Money — Staff', href: '/staff-mobile-money-validation', key: 'nav-staff-mobile-money-validation' },
  { label: 'Validation Paiements Inscriptions — Staff', href: '/staff-competition-payment-review', key: 'nav-staff-competition-payment-review' },
  { label: 'Paiements par Compétition', href: '/competition-payment-management', key: 'nav-competition-payment-management' },
  { label: 'Tableau d\'Affichage', href: '/scoreboard', key: 'nav-scoreboard' },
  { label: 'Tableau de Bord Compétition Live', href: '/competition-scoreboard', key: 'nav-competition-scoreboard' },
  { label: 'Module de Réclamations', href: '/protests-claims', key: 'nav-protests-claims' },
  { label: 'Diffusion en Direct', href: '/live-results', key: 'nav-live-results' },
  { label: 'Résultats Streaming Compétition', href: '/competition-stream', key: 'nav-competition-stream' },
  { label: 'Classements & Palmarès', href: '/rankings-leaderboards', key: 'nav-rankings-leaderboards' },
  { label: 'Classement Clubs — Médailles Temps Réel', href: '/club-medal-leaderboard', key: 'nav-club-medal-leaderboard' },
  { label: 'Classement par Catégorie — Genre, Poids & Âge', href: '/category-leaderboard', key: 'nav-category-leaderboard' },
  { label: 'Classements Fédéraux — Compétitions, Âge & Ceinture', href: '/federation-rankings', key: 'nav-federation-rankings' },
  { label: 'Streaming & Résultats en Direct', href: '/live-streaming', key: 'nav-live-streaming' },
  { label: 'Admin Diffusions en Direct', href: '/live-stream-admin', key: 'nav-live-stream-admin' },
  { label: 'Mode TV — Cérémonie', href: '/tv-ceremony', key: 'nav-tv-ceremony' },
  { label: 'Interface PSS Daedo/KPNP', href: '/pss-interface', key: 'nav-pss-interface' },
  { label: 'Orchestration Événement', href: '/event-orchestration', key: 'nav-event-orchestration' },
  { label: 'Analytics Fédération', href: '/federation-analytics', key: 'nav-federation-analytics' },
  { label: 'Rapports Fédération', href: '/federation-reporting', key: 'nav-federation-reporting' },
  { label: 'Rapports Fédération — Compétitions, Paiements & Athlètes', href: '/federation-reports', key: 'nav-federation-reports' },
  { label: 'Exports Fédération — Résultats & Athlètes', href: '/federation-exports', key: 'nav-federation-exports' },
  { label: 'Documents Fédéraux', href: '/federation-documents', key: 'nav-federation-documents' },
  { label: 'Référentiel Fédéral — Circulaires & Règlements', href: '/federation-repository', key: 'nav-federation-repository' },
  { label: 'Centre de Notifications Fédéral', href: '/federation-notifications', key: 'nav-federation-notifications' },
  { label: 'Hub Alertes Fédération — Temps Réel', href: '/federation-notification-hub', key: 'nav-federation-notification-hub' },
  { label: 'Comptes Staff Fédéraux', href: '/federation-staff-accounts', key: 'nav-federation-staff-accounts' },
  { label: 'Admin Fédéral — Gestion Comptes & Rôles', href: '/federation-admin-staff', key: 'nav-federation-admin-staff' },
  { label: '✦ Admin Fédéral — Créer Utilisateurs, Assigner Rôles (Staff, Arbitre, Coach, Athlète) & Gérer Permissions Clubs', href: '/federation-user-admin', key: 'nav-federation-user-admin' },
  { label: '✦ Admin Fédéral — Ligues, Clubs, Districts & Quotas de Capacité', href: '/federation-league-club-admin', key: 'nav-federation-league-club-admin' },
  { label: 'Admin Fédéral — Coachs & Affectations Équipes', href: '/federation-coach-management', key: 'nav-federation-coach-management' },
  { label: '✦ Compétitions, Catégories & Appariements Auto — Tous Tatamis', href: '/federation-competition-pairings', key: 'nav-federation-competition-pairings' },
  { label: 'Gestion des Utilisateurs', href: '/user-management', key: 'nav-user-management' },
  { label: 'Centre d\'Export Admin', href: '/admin-export-center', key: 'nav-admin-export-center' },
  { label: 'Exports par Compétition — Rosters & Paiements', href: '/federation-competition-exports', key: 'nav-federation-competition-exports' },
  { label: 'Exports Compétition — PDF Enrichis (Horaire, Brackets, Roster Classé, QR Codes)', href: '/competition-exports-enhanced', key: 'nav-competition-exports-enhanced' },
  { label: 'Paramètres du Compte', href: '/account-settings', key: 'nav-account-settings' },
  { label: 'Gestion des Ceintures', href: '/belt-management', key: 'nav-belt-management' },
  { label: 'Import Athlètes — Staff', href: '/staff-athlete-import', key: 'nav-staff-athlete-import' },
  { label: 'Import CSV — Fédération/Club', href: '/federation-csv-import', key: 'nav-federation-csv-import' },
  { label: 'Gestion Compétitions — Fédération', href: '/federation-competitions', key: 'nav-federation-competitions' },
  { label: 'Planificateur Compétitions Staff — Kyorugi/Poomsae/Casse', href: '/staff-competition-scheduler', key: 'nav-staff-competition-scheduler' },
  { label: 'Tableau de Bord Fédéral — Vue d\'ensemble', href: '/federation-overview-dashboard', key: 'nav-federation-overview-dashboard' },
  { label: 'Annuaire des Athlètes', href: '/athletes-directory', key: 'nav-athletes-directory' },
  { label: 'Gestion des Comptes Staff', href: '/staff-user-management', key: 'nav-staff-user-management' },
  { label: 'Finance Compétitions — Staff', href: '/competition-finance', key: 'nav-competition-finance' },
  { label: 'Validation des Résultats — Staff', href: '/match-result-validation', key: 'nav-match-result-validation' },
  { label: 'Générateur de Certificats — Staff', href: '/certificate-generator', key: 'nav-certificate-generator' },
  { label: '✦ Centre de Configuration Fédérale — Règlement, Grades Ceintures, Catégories Disciplines & Paramètres Arbitrage', href: '/federation-config-center', key: 'nav-federation-config-center' },
  { label: 'Configuration Système Fédéral', href: '/federation-system-config', key: 'nav-federation-system-config' },
  { label: 'Configuration Admin — Certifications, Scoring, Tatamis & Politiques', href: '/admin-federation-config', key: 'nav-admin-federation-config' },
  { label: '✦ Configuration Système Admin — Branding Fédéral, Préférences, Disciplines & Intégrations (Resend, Analytics)', href: '/admin-system-config', key: 'nav-admin-system-config' },
  { label: 'Paramètres Fédération', href: '/federation-settings', key: 'nav-federation-settings' },
  { label: 'Export Données Admin — Résultats & Inscriptions', href: '/admin-data-export', key: 'nav-admin-data-export' },
  { label: '✦ Dashboard Export Admin — Résultats Compétitions, Classements Athlètes, Logs Audit & Statistiques Fédérales (PDF/CSV)', href: '/admin-export-dashboard', key: 'nav-admin-export-dashboard' },
  { label: 'Tableau de Bord Staff — Temps Réel', href: '/staff-scoreboard', key: 'nav-staff-scoreboard' },
  { label: 'Gestion Staff Fédéral — Invitations & Accès', href: '/federation-staff-management', key: 'nav-federation-staff-management' },
  { label: 'Tutoriel Première Connexion', href: '/first-login-tutorial', key: 'nav-first-login-tutorial' },
  { label: 'Configuration Guidée — Nouveau Staff Fédéral', href: '/federation-staff-setup', key: 'nav-federation-staff-setup' },
  { label: 'Centre de Diffusion Fédéral', href: '/federation-broadcast-center', key: 'nav-federation-broadcast-center' },
  { label: 'Messagerie Directe Fédérale', href: '/federation-direct-messaging', key: 'nav-federation-direct-messaging' },
  { label: 'Mon Profil Personnel', href: '/personal-profile', key: 'nav-personal-profile' },
  { label: '✦ Mon Compte — Profil, Sécurité & Affiliation Fédérale (Staff)', href: '/personal-account', key: 'nav-personal-account' },
  { label: 'Vue Financière Fédérale', href: '/federation-payment-overview', key: 'nav-federation-payment-overview' },
  { label: 'Admin Vérification Paiements — Fédération', href: '/federation-payment-admin', key: 'nav-federation-payment-admin' },
  { label: 'Créer une Compétition', href: '/competition-setup', key: 'nav-competition-setup' },
  { label: 'Lancer une Compétition — Wizard Admin', href: '/admin-competition-launch', key: 'nav-admin-competition-launch' },
  { label: 'Inscription Compétition — Athlète', href: '/competition-enrollment', key: 'nav-competition-enrollment' },
  { label: 'Portail Inscription Compétitions', href: '/athlete-competition-portal', key: 'nav-athlete-competition-portal' },
  { label: 'Mon Espace Compétition — Athlète', href: '/athlete-competition-hub', key: 'nav-athlete-competition-hub' },
  { label: 'Mes Assignations d\'Événements — Athlète', href: '/athlete-event-assignments', key: 'nav-athlete-event-assignments' },
  { label: 'Compétitions — Parcourir & S\'inscrire', href: '/athlete-competition-browser', key: 'nav-athlete-competition-browser' },
  { label: 'Portail Inscription Club — Compétitions', href: '/clubs-competition-portal', key: 'nav-clubs-competition-portal' },
  { label: 'Portail Inscription Ligue — Compétitions', href: '/ligue-competition-portal', key: 'nav-ligue-competition-portal' },
  { label: 'Exécution Jour J — Compétition', href: '/competition-day-execution', key: 'nav-competition-day-execution' },
  { label: 'Inscriptions Athlètes — Fédération', href: '/federation-competition-registrations', key: 'nav-federation-competition-registrations' },
  { label: 'Publication Résultats Finaux — Fédération', href: '/federation-results-publisher', key: 'nav-federation-results-publisher' },
  { label: 'Classements Officiels — Publication & Gel par Catégorie', href: '/federation-standings-publication', key: 'nav-federation-standings-publication' },
  { label: 'Validation & Publication Résultats — Podiums & Classements', href: '/results-validation-publisher', key: 'nav-results-validation-publisher' },
  { label: 'Porte de Publication Officielle — Validation Directeur & Approbation Résultats Finaux', href: '/results-publication-gate', key: 'nav-results-publication-gate' },
  { label: 'Révision Officielle — Bouts Scorés, Avancements & Certificats', href: '/officials-bout-review', key: 'nav-officials-bout-review' },
  { label: 'Résultats Compétitions — Public', href: '/public-competition-results', key: 'nav-public-competition-results' },
  { label: 'Administration Maître', href: '/master-admin', key: 'nav-master-admin' },
  { label: 'Stages Techniques — Créations & Inscriptions', href: '/formations/stages', key: 'nav-formations-stages' },
  { label: 'Attestations de Stage — Génération & Envoi PDF', href: '/formations/certificates', key: 'nav-formations-certificates' },
{ label: 'Suivi des Formateurs — Disponibilités & Historique', href: '/formations/trainers', key: 'nav-formations-trainers' },
  { label: 'Analytique Multi-Saisons — Licences, Clubs & Compétitions', href: '/administration/multi-season-analytics', key: 'nav-multi-season-analytics' },
  { label: 'Notifications Expiration — Licences & Assurances', href: '/email-notifications', key: 'nav-email-notifications' },
  { label: 'Boîte de Notifications — Arbitres, Officiels & Coaches', href: '/central-notification-inbox', key: 'nav-central-notification-inbox' },
  { label: '✦ Boîte Unifiée — Résultats, Brackets, Inscriptions & Rôles (Toutes Disciplines)', href: '/unified-inbox', key: 'nav-unified-inbox' },
  { label: 'Gestion Comptes Staff — Rôles, Accès & Audit', href: '/federation-staff-account-management', key: 'nav-federation-staff-account-management' },
  { label: 'Mise en Scène Compétitions — Création, Config & Staging', href: '/federation-competition-staging', key: 'nav-federation-competition-staging' },
  { label: 'Suivi Live Matchs — Scores, Rounds & Tatamis (Coach)', href: '/coach-live-matchups', key: 'nav-coach-live-matchups' },
  { label: '✦ Suivi Tatamis Temps Réel — Assignations, Matchs Live & Progression (Kyorugi, Poomsae, Casse)', href: '/realtime-tatami-monitor', key: 'nav-realtime-tatami-monitor' },
];

const restoredNavLinks: typeof navLinks = [
  { label: 'Gestion du compte', href: '/account-management', key: 'nav-account-management' },
  { label: 'Profil du compte', href: '/account-profile', key: 'nav-account-profile' },
  { label: 'Historique des actions', href: '/activity-log', key: 'nav-activity-log' },
  { label: 'Modèles d’emails', href: '/admin-email-templates', key: 'nav-admin-email-templates' },
  { label: 'Rapports administrateur', href: '/admin-reporting-dashboard', key: 'nav-admin-reporting-dashboard' },
  { label: 'Gestion des utilisateurs', href: '/admin-users', key: 'nav-admin-users' },
  { label: 'Mes notifications', href: '/athlete-notifications', key: 'nav-athlete-notifications' },
  { label: 'Notation Casse — Juges', href: '/casse-judge-scoring', key: 'nav-casse-judge-scoring' },
  { label: 'Clubs & Ligues', href: '/clubs', key: 'nav-clubs' },
  { label: 'Désignations', href: '/designations', key: 'nav-designations' },
  { label: 'Référentiel documentaire', href: '/documents-repository', key: 'nav-documents-repository' },
  { label: 'Exports', href: '/exports', key: 'nav-exports' },
  { label: 'Comptes administrateurs fédéraux', href: '/federation-admin-users', key: 'nav-federation-admin-users' },
  { label: 'Indicateurs fédéraux', href: '/federation-kpis', key: 'nav-federation-kpis' },
  { label: 'Administration opérationnelle fédérale', href: '/federation-ops-admin', key: 'nav-federation-ops-admin' },
  { label: 'Staff fédéral', href: '/federation-staff', key: 'nav-federation-staff' },
  { label: 'Rôles du staff fédéral', href: '/federation-staff-roles', key: 'nav-federation-staff-roles' },
  { label: 'Gestion financière', href: '/finance', key: 'nav-finance' },
  { label: 'Formations', href: '/formations', key: 'nav-formations' },
  { label: 'Frais de participation', href: '/frais-participation', key: 'nav-frais-participation' },
  { label: 'Administration de la page d’accueil', href: '/landing-admin', key: 'nav-landing-admin' },
  { label: 'Membres', href: '/members', key: 'nav-members' },
  { label: 'Fil de notifications', href: '/notification-feed', key: 'nav-notification-feed' },
  { label: 'Boîte de notifications', href: '/notification-inbox', key: 'nav-notification-inbox' },
  { label: 'Factures & paiements', href: '/payment-invoices', key: 'nav-payment-invoices' },
  { label: 'Rapprochement des paiements', href: '/payment-reconciliation', key: 'nav-payment-reconciliation' },
  { label: 'Notation Poomsae — Juges', href: '/poomsae-judge-scoring', key: 'nav-poomsae-judge-scoring' },
  { label: 'Rapports', href: '/reports', key: 'nav-reports' },
  { label: 'Gestion des rôles', href: '/role-management', key: 'nav-role-management' },
  { label: 'Paramètres du compte', href: '/settings', key: 'nav-settings' },
  { label: 'Métriques des compétitions', href: '/staff-competition-metrics', key: 'nav-staff-competition-metrics' },
  { label: 'Métriques opérationnelles', href: '/staff-metrics', key: 'nav-staff-metrics' },
  { label: 'Profils du staff', href: '/staff-profile', key: 'nav-staff-profile' },
  { label: 'Création de comptes — Super administrateur', href: '/super-admin-account-gen', key: 'nav-super-admin-account-gen' },
  { label: 'Journal d’audit — Super administrateur', href: '/super-admin-audit-timeline', key: 'nav-super-admin-audit-timeline' },
  { label: 'Clubs & Ligues — Super administrateur', href: '/super-admin-clubs', key: 'nav-super-admin-clubs' },
  { label: 'Compétitions — Super administrateur', href: '/super-admin-competitions', key: 'nav-super-admin-competitions' },
  { label: 'Espace Super administrateur', href: '/super-admin-hub', key: 'nav-super-admin-hub' },
  { label: 'Rôles — Super administrateur', href: '/super-admin-roles', key: 'nav-super-admin-roles' },
  { label: 'Staff — Super administrateur', href: '/super-admin-staff', key: 'nav-super-admin-staff' },
  { label: 'Utilisateurs — Super administrateur', href: '/super-admin-users', key: 'nav-super-admin-users' },
  { label: 'Mon profil', href: '/user-profile', key: 'nav-user-profile' },
];

navLinks.push(...restoredNavLinks);
const navRoutePaths = new Set(navLinks.map((link) => link.href));
const navLinkByHref = new Map(navLinks.map((link) => [link.href, link]));

// Group nav links into categories for the dropdown panel
const navGroups = [
  {
    label: 'Espaces',
    icon: Home,
    color: 'text-blue-600',
    bg: 'bg-blue-50',
    links: navLinks.filter((l) =>
      ['nav-tkd365-landing', 'nav-dashboard', 'nav-athlete-dashboard', 'nav-athlete-portal', 'nav-athlete-competition-dashboard', 'nav-athlete-competition-hub', 'nav-athlete-event-assignments', 'nav-athlete-competition-browser', 'nav-athlete-my-profile', 'nav-athlete-personal-dashboard', 'nav-athlete-portal-dashboard', 'nav-athlete-self-service', 'nav-athlete-competition-self-registration', 'nav-competition-registration-submission', 'nav-athlete-license-renewal', 'nav-athlete-application-status', 'nav-athlete-registration-tracker', 'nav-athlete-competition-results', 'nav-member-dashboard', 'nav-coach-dashboard', 'nav-coach-personal-dashboard', 'nav-coach-team-dashboard', 'nav-coach-screen', 'nav-coach-competition-hub', 'nav-coach-portal', 'nav-coach-dedicated-portal', 'nav-coach-athlete-results', 'nav-coach-live-matchups', 'nav-coach-club-registrations', 'nav-coach-athlete-pool', 'nav-referee-dashboard', 'nav-referee-competition-hub', 'nav-club-dashboard', 'nav-club-manager', 'nav-club-overview', 'nav-coach-club-admin', 'nav-club-competition-hub', 'nav-club-staff-athletes', 'nav-staff-club-hub', 'nav-federation-landing', 'nav-athlete-registration-portal', 'nav-club-agenda', 'nav-club-documents', 'nav-club-summary-dashboard'].includes(l.key)
    ),
  },
  {
    label: 'Compétitions',
    icon: Trophy,
    color: 'text-orange-600',
    bg: 'bg-orange-50',
    links: navLinks.filter((l) =>
      ['nav-competition-wizard', 'nav-competitions', 'nav-competition-admin', 'nav-kyorugi', 'nav-kyorugi-manage', 'nav-kyorugi-registration-hub', 'nav-kyorugi-match-registration', 'nav-kyorugi-match-pairings', 'nav-kyorugi-bracket', 'nav-kyorugi-bracket-public', 'nav-kyorugi-final-results', 'nav-kyorugi-results-publisher', 'nav-kyorugi-final-spectator-view', 'nav-age-weight-categories', 'nav-poomsae', 'nav-poomsae-bracket-public', 'nav-poomsae-registration-management', 'nav-poomsae-match-registration', 'nav-poomsae-judge-scoring', 'nav-poomsae-final-results', 'nav-match-results', 'nav-match-outcomes', 'nav-competition-outcomes', 'nav-competition-results', 'nav-post-competition-recorder', 'nav-competition-archive', 'nav-designations', 'nav-bracket-generator', 'nav-tatami-scoring', 'nav-live-tatami-dashboard', 'nav-tatami-scheduling', 'nav-realtime-tatami-monitor', 'nav-feuille-de-match', 'nav-tirages-au-sort', 'nav-judge-management', 'nav-judge-staff', 'nav-scoreboard', 'nav-competition-scoreboard', 'nav-live-results', 'nav-competition-stream', 'nav-live-streaming', 'nav-live-stream-admin', 'nav-protests-claims', 'nav-rankings-leaderboards', 'nav-federation-rankings', 'nav-tv-ceremony', 'nav-pss-interface', 'nav-arbiter-management', 'nav-referee-assignment', 'nav-live-bracket-management', 'nav-live-bracket-view', 'nav-bracket-approval-gate', 'nav-draw-validation-director', 'nav-live-matches', 'nav-live-match-dashboard', 'nav-operations-dashboard', 'nav-competition-settings', 'nav-match-scoring-input', 'nav-staff-kyorugi-scoring', 'nav-staff-live-match-results', 'nav-referee-tournament-scoring', 'nav-arbiter-score-submission', 'nav-score-input', 'nav-referee-scoring', 'nav-arbitre-live-scoring', 'nav-event-orchestration', 'nav-federation-analytics', 'nav-tournament-brackets', 'nav-competition-management', 'nav-match-result-validation', 'nav-competition-setup', 'nav-admin-competition-launch', 'nav-competition-enrollment', 'nav-athlete-competition-portal', 'nav-clubs-competition-portal', 'nav-ligue-competition-portal', 'nav-competition-day-execution', 'nav-federation-competition-registrations', 'nav-federation-results-publisher', 'nav-federation-standings-publication', 'nav-results-validation-publisher', 'nav-results-publication-gate', 'nav-officials-bout-review', 'nav-public-competition-results', 'nav-federation-competitions', 'nav-staff-competition-scheduler', 'nav-arbiter-tatami-scoring', 'nav-federation-competition-staging', 'nav-casse-registration-management', 'nav-casse-match-registration', 'nav-casse-judge-scoring', 'nav-casse-final-results', 'nav-casse-spectator-view', 'nav-spectator-bracket-view'].includes(l.key)
    ),
  },
  {
    label: 'Athlètes & Membres',
    icon: Users,
    color: 'text-teal-600',
    bg: 'bg-teal-50',
    links: navLinks.filter((l) =>
      ['nav-athletes', 'nav-athlete-profile', 'nav-federation-athlete-management', 'nav-federation-athletes', 'nav-athlete-stats', 'nav-members', 'nav-grades', 'nav-passage-grades', 'nav-belt-progression', 'nav-belt-management', 'nav-belt-exam-scheduling', 'nav-exam-sessions', 'nav-exam-grade-scoring', 'nav-belt-exam-results', 'nav-exam-planner-tools', 'nav-staff-profile', 'nav-athlete-registration', 'nav-athlete-database', 'nav-athlete-profiles', 'nav-athlete-management', 'nav-weigh-in', 'nav-registration-management', 'nav-competition-registration-hub', 'nav-staff-athlete-import', 'nav-federation-csv-import', 'nav-athletes-directory'].includes(l.key)
    ),
  },
  {
    label: 'Événements & Docs',
    icon: Calendar,
    color: 'text-violet-600',
    bg: 'bg-violet-50',
    links: navLinks.filter((l) =>
      ['nav-events', 'nav-federation-events-management', 'nav-federation-event-scheduler', 'nav-events-publics', 'nav-event-checkin', 'nav-event-pointage', 'nav-unified-checkin', 'nav-accreditation-scan', 'nav-documents-repository', 'nav-exports', 'nav-reports', 'nav-federation-kpis', 'nav-officials-management', 'nav-admin-reporting-dashboard', 'nav-public-calendar', 'nav-federal-calendar', 'nav-federation-reporting', 'nav-federation-documents', 'nav-federation-repository', 'nav-federation-exports', 'nav-federation-competition-exports', 'nav-competition-exports-enhanced', 'nav-federation-reports', 'nav-report-builder'].includes(l.key)
    ),
  },
  {
    label: 'Clubs & Formations',
    icon: Building2,
    color: 'text-green-600',
    bg: 'bg-green-50',
    links: navLinks.filter((l) =>
      ['nav-clubs', 'nav-formations', 'nav-formations-stages', 'nav-formations-certificates', 'nav-formations-trainers', 'nav-frais-participation', 'nav-payment-invoices', 'nav-payment-reconciliation', 'nav-finance', 'nav-clubs-directory', 'nav-federation-profile', 'nav-club-competition-registration', 'nav-club-overview', 'nav-federation-payment-overview', 'nav-federation-payment-admin', 'nav-club-members-management', 'nav-club-finance', 'nav-club-subscription-billing', 'nav-staff-overdue-invoices', 'nav-club-agenda', 'nav-club-documents', 'nav-club-summary-dashboard'].includes(l.key)
    ),
  },
  {
    label: 'Administration',
    icon: Shield,
    color: 'text-red-600',
    bg: 'bg-red-50',
    links: navLinks.filter((l) =>
      ['nav-federation-admin-dashboard', 'nav-federation-admin', 'nav-federation-overview-dashboard', 'nav-staff-admin', 'nav-staff-administration', 'nav-oversight-dashboard', 'nav-federation-dossier-review', 'nav-staff-athlete-dossier-review', 'nav-staff-registration-review', 'nav-federation-registration-review', 'nav-federation-record-linking', 'nav-license-registry', 'nav-admin-users', 'nav-federation-admin-users', 'nav-federation-user-admin', 'nav-federation-league-club-admin', 'nav-federation-coach-management', 'nav-federation-competition-pairings', 'nav-federation-staff', 'nav-role-management', 'nav-federation-staff-roles', 'nav-federation-ops-admin', 'nav-federation-partners', 'nav-landing-admin', 'nav-super-admin-roles', 'nav-super-admin-competitions', 'nav-super-admin-staff', 'nav-super-admin-audit-timeline', 'nav-super-admin-account-gen', 'nav-super-admin-users', 'nav-super-admin-clubs', 'nav-super-admin-hub', 'nav-admin-email-templates', 'nav-super-admin-permissions', 'nav-admin-templates', 'nav-admin-content', 'nav-admin-audit-trail', 'nav-admin-audit-log', 'nav-staff-system-audit', 'nav-compliance-audit-log', 'nav-admin-data-populator', 'nav-staff-payment-reconciliation', 'nav-admin-payment-reconciliation', 'nav-staff-mobile-money-validation', 'nav-staff-competition-payment-review', 'nav-competition-payment-management', 'nav-federation-staff-accounts', 'nav-federation-admin-staff', 'nav-user-management', 'nav-admin-export-center', 'nav-staff-user-management', 'nav-competition-finance', 'nav-certificate-generator', 'nav-federation-config-center', 'nav-federation-system-config', 'nav-admin-federation-config', 'nav-admin-system-config', 'nav-admin-data-export', 'nav-admin-export-dashboard', 'nav-staff-scoreboard', 'nav-federation-staff-management', 'nav-federation-settings', 'nav-federation-broadcast-center', 'nav-federation-direct-messaging', 'nav-master-admin', 'nav-multi-season-analytics', 'nav-federation-staff-account-management', 'nav-federation-staff-workspace'].includes(l.key)
    ),
  },
  {
    label: 'Outils',
    icon: Wrench,
    color: 'text-slate-600',
    bg: 'bg-slate-50',
    links: navLinks.filter((l) =>
      ['nav-messaging', 'nav-messagerie', 'nav-notifications', 'nav-notifications-dashboard', 'nav-alert-preferences', 'nav-notification-feed', 'nav-notification-hub', 'nav-notification-inbox', 'nav-athlete-notifications', 'nav-activity-log', 'nav-settings', 'nav-account-management', 'nav-email-notifications', 'nav-user-profile', 'nav-account-profile', 'nav-federation-notifications', 'nav-federation-notification-hub', 'nav-account-settings', 'nav-first-login-tutorial', 'nav-federation-staff-setup', 'nav-personal-profile', 'nav-personal-account', 'nav-central-notification-inbox', 'nav-unified-inbox'].includes(l.key)
    ),
  },
  {
    label: 'Staff & Métriques',
    icon: BarChart2,
    color: 'text-indigo-600',
    bg: 'bg-indigo-50',
    links: navLinks.filter((l) =>
      ['nav-staff-metrics', 'nav-staff-competition-metrics', 'nav-staff-event-registration', 'nav-analytics-dashboard', 'nav-ai-performance-dashboard', 'nav-federation-analytics', 'nav-federation-metrics-dashboard'].includes(l.key)
    ),
  },
];

// Give every new destination an explicit category; never funnel unknown pages into Compétitions.
const supplementalNavKeysByGroup: Record<string, string[]> = {
  Espaces: [
    'nav-public-athlete-portal',
    'nav-athlete-central-hub',
    'nav-athlete-profile-self',
    'nav-athlete-private-dashboard',
    'nav-athlete-competition-enrollments',
    'nav-athlete-competition-search-register',
    'nav-athlete-coach-bracket-dashboard',
    'nav-coach-interface',
    'nav-coach-referee-interface',
    'nav-coach-workspace',
    'nav-coach-athlete-matching',
    'nav-coach-management-dashboard',
    'nav-coach-live-judging-dashboard',
    'nav-coach-athlete-dashboard',
  ],
  'Athlètes & Membres': [
    'nav-federation-clubs-athletes-management',
    'nav-federation-athlete-profiles',
    'nav-athlete-profile-management',
    'nav-enrolled-athletes-overview',
    'nav-athlete-career-stats',
    'nav-athlete-performance-history',
    'nav-athlete-match-results',
    'nav-athlete-registration-profile',
    'nav-athlete-competition-registration-form',
    'nav-athlete-analytics',
    'nav-athlete-comprehensive-profile',
    'nav-athlete-individual-record',
    'nav-athlete-registry',
    'nav-validation-centralisee',
  ],
  'Événements & Docs': [
    'nav-event-reports',
    'nav-competition-day-attendance',
    'nav-competition-interactive-calendar',
    'nav-competitions-publiques',
    'nav-event-details',
    'nav-event-showcase',
    'nav-federation-competition-calendar',
    'nav-public-registration',
  ],
  Compétitions: [
    'nav-arbiter-tatami-assignment',
    'nav-athlete-coach-live-scores',
    'nav-bout-scores-recorder',
    'nav-bracket-visual-editor',
    'nav-casse-pairings',
    'nav-category-leaderboard',
    'nav-club-medal-leaderboard',
    'nav-coach-score-dispute-review',
    'nav-competition-archive-gate',
    'nav-competition-command-center',
    'nav-competition-creation',
    'nav-competition-definition',
    'nav-competition-design',
    'nav-competition-director-dashboard',
    'nav-competition-entry',
    'nav-competition-final-dashboard',
    'nav-competition-instance-management',
    'nav-competition-registration-brackets',
    'nav-director-results-approval',
    'nav-federation-competition-creation',
    'nav-federation-competition-setup',
    'nav-federation-tournament-brackets',
    'nav-kyorugi-judge-spectator-view',
    'nav-kyorugi-multi-registration',
    'nav-kyorugi-pairings',
    'nav-kyorugi-spectator-view',
    'nav-kyorugi-tied-match-workflow',
    'nav-live-competition-results',
    'nav-live-match-countdown',
    'nav-live-match-score-recorder',
    'nav-official-competition-results',
    'nav-official-final-standings',
    'nav-poomsae-casse-match-pairings',
    'nav-poomsae-pairings',
    'nav-poomsae-spectator-view',
    'nav-public-spectator-view',
    'nav-push-competition-results',
    'nav-referee-interface',
    'nav-referee-judge-assignments',
    'nav-results-visibility-admin',
    'nav-staff-casse-scoring',
    'nav-staff-forfeit-management',
    'nav-staff-medical-incident',
    'nav-staff-poomsae-scoring',
    'nav-staff-precompetition-validation',
    'nav-staff-results-recorder',
    'nav-tirages-au-sort-approval',
    'nav-tournament-bracket-config',
    'nav-tournament-bracket-management',
    'nav-tournament-control-panel',
    'nav-tournament-live-hub',
    'nav-tournament-match-calendar',
    'nav-tournament-public-results',
    'nav-unified-competition-results',
  ],
  'Clubs & Formations': [
    'nav-club-manager-personal-dashboard',
    'nav-club-manager-interface',
  ],
  Outils: [
    'nav-staff-channel',
    'nav-member-invoices',
    'nav-post-match-feedback',
  ],
  'Staff & Métriques': [
    'nav-federation-executive-dashboard',
    'nav-competition-consolidated-stats',
    'nav-staff-reporting',
  ],
  Administration: [
    'nav-federation-dispute-review',
    'nav-federation-director-appeals',
    'nav-director-match-dispute-review',
    'nav-federation-director-admin',
    'nav-federation-staff-scheduler',
    'nav-staff-tatami-dashboard',
    'nav-staff-bracket-generator',
    'nav-federation-official-profiles',
    'nav-federation-staff-match-assignments',
    'nav-federation-management-panel',
    'nav-federation-admin-hub',
    'nav-staff-panel',
    'nav-registration-review-admin',
    'nav-admin-event-panel',
    'nav-admin-event-config',
    'nav-admin-control-panel',
    'nav-federation-audit',
  ],
};

const navGroupOwnerByKey = new Map<string, string>();
for (const group of navGroups) {
  for (const link of group.links) navGroupOwnerByKey.set(link.key, group.label);
}
const alreadyGroupedNavKeys = new Set(navGroupOwnerByKey.keys());
const completedNavGroups = navGroups.map((group) => {
  const existingLinks = group.links.filter((link) => navGroupOwnerByKey.get(link.key) === group.label);
  const existingKeys = new Set(existingLinks.map((link) => link.key));
  const additionalLinks = navLinks.filter((link) => {
    if (existingKeys.has(link.key)) return false;
    const assignedGroup = Object.entries(supplementalNavKeysByGroup).find(([, keys]) => keys.includes(link.key))?.[0];
    if (assignedGroup) return assignedGroup === group.label;
    return false;
  });
  return { ...group, links: [...existingLinks, ...additionalLinks] };
});
const newlyClassifiedNavKeys = new Set([
  ...restoredNavLinks.map((link) => link.key),
  ...Object.values(supplementalNavKeysByGroup).flat(),
]);

// Role-based nav group visibility
const roleNavGroups: Record<string, string[]> = {
  federation: ['Espaces', 'Administration', 'Compétitions', 'Athlètes & Membres', 'Clubs & Formations', 'Événements & Docs', 'Outils', 'Staff & Métriques'],
  ligue: ['Espaces', 'Administration', 'Compétitions', 'Athlètes & Membres', 'Clubs & Formations', 'Événements & Docs', 'Outils', 'Staff & Métriques'],
  club: ['Espaces', 'Compétitions', 'Athlètes & Membres', 'Clubs & Formations', 'Événements & Docs', 'Outils'],
  coach: ['Espaces', 'Compétitions', 'Athlètes & Membres', 'Outils'],
  arbitre: ['Espaces', 'Compétitions', 'Outils'],
  maitre: ['Espaces', 'Athlètes & Membres', 'Compétitions', 'Outils'],
  athlete: ['Espaces', 'Compétitions', 'Outils'],
};

// Links that require specific permissions
const linkPermissionMap: Record<string, keyof ReturnType<typeof getPermissions>> = {
  'nav-federation-partners': 'canManageStaff',
  'nav-admin-audit-log': 'canAccessAuditLogs',
  'nav-admin-audit-trail': 'canAccessAuditLogs',
  'nav-staff-system-audit': 'canAccessAuditLogs',
  'nav-federation-audit': 'canAccessAuditLogs',
  'nav-compliance-audit-log': 'canAccessAuditLogs',
  'nav-federation-exports': 'canAccessExports',
  'nav-federation-competition-exports': 'canAccessExports',
  'nav-competition-exports-enhanced': 'canAccessExports',
  'nav-admin-export-center': 'canAccessExports',
  'nav-exports': 'canAccessExports',
  'nav-staff-reporting': 'canAccessExports',
  'nav-user-management': 'canAccessUserManagement',
  'nav-federation-staff-accounts': 'canAccessUserManagement',
  'nav-admin-users': 'canAccessUserManagement',
  'nav-federation-admin-users': 'canAccessUserManagement',
  'nav-federation-user-admin': 'canAccessUserManagement',
  'nav-federation-league-club-admin': 'canAccessUserManagement',
  'nav-federation-coach-management': 'canAccessUserManagement',
  'nav-federation-competition-pairings': 'canCreateCompetitions',
  'nav-role-management': 'canManageRoles',
  'nav-super-admin-permissions': 'canManageRoles',
  'nav-super-admin-roles': 'canManageRoles',
  'nav-federation-staff-roles': 'canManageRoles',
  'nav-admin-data-populator': 'canDeleteRecords',
  'nav-payment-reconciliation': 'canViewFinancials',
  'nav-staff-payment-reconciliation': 'canViewFinancials',
  'nav-admin-payment-reconciliation': 'canViewFinancials',
  'nav-staff-mobile-money-validation': 'canViewFinancials',
  'nav-staff-competition-payment-review': 'canViewFinancials',
  'nav-competition-payment-management': 'canViewFinancials',
  'nav-payment-invoices': 'canViewFinancials',
  'nav-finance': 'canViewFinancials',
  'nav-frais-participation': 'canViewFinancials',
  'nav-federation-payment-overview': 'canViewFinancials',
  'nav-federation-payment-admin': 'canViewFinancials',
  'nav-competition-admin': 'canAccessCompetitionAdmin',
  'nav-competition-definition': 'canCreateCompetitions',
  'nav-competition-wizard': 'canCreateCompetitions',
  'nav-competition-creation': 'canCreateCompetitions',
  'nav-federation-competition-creation': 'canCreateCompetitions',
  'nav-federation-competition-setup': 'canCreateCompetitions',
  'nav-competition-setup': 'canCreateCompetitions',
  'nav-federation-competition-staging': 'canCreateCompetitions',
  'nav-competition-design': 'canCreateCompetitions',
  'nav-competition-settings': 'canEditCompetitions',
  'nav-competition-management': 'canEditCompetitions',
  'nav-bracket-generator': 'canEditCompetitions',
  'nav-bracket-approval-gate': 'canEditCompetitions',
  'nav-draw-validation-director': 'canEditCompetitions',
  'nav-results-publication-gate': 'canEditCompetitions',
  'nav-director-results-approval': 'canEditCompetitions',
  'nav-match-result-validation': 'canEditCompetitions',
  'nav-live-bracket-management': 'canEditCompetitions',
  'nav-competition-day-execution': 'canEditCompetitions',
  'nav-federation-competition-registrations': 'canAccessCompetitionAdmin',
  'nav-federation-results-publisher': 'canAccessCompetitionAdmin',
  'nav-federation-standings-publication': 'canAccessCompetitionAdmin',
  'nav-officials-bout-review': 'canAccessCompetitionAdmin',
  'nav-federation-competitions': 'canAccessCompetitionAdmin',
  'nav-post-competition-recorder': 'canEditCompetitions',
  'nav-referee-assignment': 'canAccessRefereeFeatures',
  'nav-referee-competition-hub': 'canAccessRefereeFeatures',
  'nav-officials-management': 'canAccessRefereeFeatures',
  'nav-judge-management': 'canAccessRefereeFeatures',
  'nav-judge-staff': 'canAccessRefereeFeatures',
  'nav-tatami-scoring': 'canAccessRefereeFeatures',
  'nav-live-tatami-dashboard': 'canAccessRefereeFeatures',
  'nav-tatami-scheduling': 'canEditCompetitions',
  'nav-feuille-de-match': 'canEditCompetitions',
  'nav-match-scoring-input': 'canScoreMatches',
  'nav-staff-kyorugi-scoring': 'canScoreMatches',
  'nav-staff-live-match-results': 'canScoreMatches',
  'nav-referee-tournament-scoring': 'canScoreMatches',
  'nav-arbiter-score-submission': 'canScoreMatches',
  'nav-score-input': 'canScoreMatches',
  'nav-referee-scoring': 'canScoreMatches',
  'nav-arbitre-live-scoring': 'canScoreMatches',
  'nav-arbiter-tatami-scoring': 'canScoreMatches',
  'nav-athlete-management': 'canAccessAthleteManagement',
  'nav-athlete-database': 'canAccessAthleteManagement',
  'nav-athlete-profiles': 'canAccessAthleteManagement',
  'nav-federation-athlete-management': 'canAccessAthleteManagement',
  'nav-federation-athletes': 'canAccessAthleteManagement',
  'nav-registration-management': 'canAccessAthleteManagement',
  'nav-weigh-in': 'canAccessAthleteManagement',
  'nav-belt-management': 'canManageBelts',
  'nav-formations': 'canManageFormations',
  'nav-formations-stages': 'canManageFormations',
  'nav-formations-certificates': 'canManageFormations',
'nav-formations-trainers': 'canManageFormations',
  'nav-email-notifications': 'canManageFormations',
  'nav-staff-admin': 'canManageStaff',
  'nav-staff-administration': 'canManageStaff',
  'nav-oversight-dashboard': 'canManageStaff',
  'nav-federation-dossier-review': 'canManageStaff',
  'nav-staff-athlete-dossier-review': 'canManageStaff',
  'nav-staff-registration-review': 'canManageStaff',
  'nav-federation-registration-review': 'canManageStaff',
  'nav-federation-record-linking': 'canManageStaff',
  'nav-license-registry': 'canManageStaff',
  'nav-federation-admin-dashboard': 'canAccessAdminGroup',
  'nav-federation-admin': 'canAccessAdminGroup',
  'nav-federation-overview-dashboard': 'canAccessAdminGroup',
  'nav-admin-control-panel': 'canAccessAdminGroup',
  'nav-super-admin-hub': 'canAccessAdminGroup',
  'nav-master-admin': 'canAccessAdminGroup',
  'nav-multi-season-analytics': 'canAccessAdminGroup',
  'nav-super-admin-audit-timeline': 'canAccessAuditLogs',
  'nav-super-admin-account-gen': 'canAccessAdminGroup',
  'nav-super-admin-users': 'canAccessAdminGroup',
  'nav-super-admin-clubs': 'canAccessAdminGroup',
  'nav-super-admin-staff': 'canAccessAdminGroup',
  'nav-super-admin-competitions': 'canAccessAdminGroup',
  'nav-analytics-dashboard': 'canAccessStaffMetrics',
  'nav-ai-performance-dashboard': 'canAccessStaffMetrics',
  'nav-staff-metrics': 'canAccessStaffMetrics',
  'nav-staff-competition-metrics': 'canAccessStaffMetrics',
  'nav-federation-analytics': 'canAccessStaffMetrics',
  'nav-federation-kpis': 'canAccessStaffMetrics',
  'nav-admin-reporting-dashboard': 'canAccessStaffMetrics',
  'nav-federation-metrics-dashboard': 'canAccessStaffMetrics',
  'nav-federation-reporting': 'canAccessFederationDocs',
  'nav-federation-documents': 'canAccessFederationDocs',
  'nav-federation-profile': 'canAccessFederationDocs',
  'nav-staff-channel': 'canManageStaff',
  'nav-staff-event-registration': 'canManageStaff',
  'nav-federation-settings': 'canAccessAdminGroup',
  'nav-club-competition-registration': 'canRegisterForCompetitions',
  'nav-competition-registration-hub': 'canRegisterForCompetitions',
  'nav-competition-entry': 'canRegisterForCompetitions',
  'nav-competition-enrollment': 'canRegisterForCompetitions',
  'nav-athlete-competition-portal': 'canRegisterForCompetitions',
  'nav-clubs-competition-portal': 'canRegisterForCompetitions',
};

const supplementalNavPermissionOverrides: Record<string, keyof ReturnType<typeof getPermissions>> = {
  'nav-account-management': 'canAccessUserManagement',
  'nav-activity-log': 'canAccessAuditLogs',
  'nav-admin-email-templates': 'canManageStaff',
  'nav-admin-control-panel': 'canAccessAdminGroup',
  'nav-athlete-competition-enrollments': 'canRegisterForCompetitions',
  'nav-athlete-competition-search-register': 'canRegisterForCompetitions',
  'nav-athlete-competition-registration-form': 'canRegisterForCompetitions',
  'nav-athlete-notifications': 'canAccessAthleteFeatures',
  'nav-athlete-profile-management': 'canAccessAthleteManagement',
  'nav-athlete-registry': 'canAccessAthleteManagement',
  'nav-casse-judge-scoring': 'canScoreMatches',
  'nav-club-manager-personal-dashboard': 'canAccessClubManagement',
  'nav-club-manager-interface': 'canAccessClubManagement',
  'nav-competition-command-center': 'canEditCompetitions',
  'nav-competition-archive-gate': 'canEditCompetitions',
  'nav-competition-consolidated-stats': 'canAccessStaffMetrics',
  'nav-competition-day-attendance': 'canManageStaff',
  'nav-competition-director-dashboard': 'canEditCompetitions',
  'nav-competition-final-dashboard': 'canAccessCompetitionAdmin',
  'nav-competition-instance-management': 'canCreateCompetitions',
  'nav-competition-interactive-calendar': 'canAccessPublicPages',
  'nav-competition-registration-brackets': 'canAccessCompetitionAdmin',
  'nav-designations': 'canEditCompetitions',
  'nav-documents-repository': 'canAccessFederationDocs',
  'nav-director-match-dispute-review': 'canEditCompetitions',
  'nav-event-reports': 'canAccessExports',
  'nav-federation-athlete-profiles': 'canAccessAthleteManagement',
  'nav-federation-clubs-athletes-management': 'canManageClubs',
  'nav-federation-competition-calendar': 'canAccessCompetitionAdmin',
  'nav-federation-director-admin': 'canManageStaff',
  'nav-federation-executive-dashboard': 'canAccessStaffMetrics',
  'nav-federation-management-panel': 'canManageStaff',
  'nav-federation-official-profiles': 'canAccessRefereeFeatures',
  'nav-federation-staff-match-assignments': 'canAccessRefereeFeatures',
  'nav-federation-staff-scheduler': 'canEditCompetitions',
  'nav-federation-competition-creation': 'canCreateCompetitions',
  'nav-federation-competition-setup': 'canCreateCompetitions',
  'nav-federation-ops-admin': 'canManageStaff',
  'nav-federation-staff': 'canManageStaff',
  'nav-federation-staff-roles': 'canManageRoles',
  'nav-federation-kpis': 'canAccessStaffMetrics',
  'nav-frais-participation': 'canViewFinancials',
  'nav-kyorugi-multi-registration': 'canRegisterForCompetitions',
  'nav-kyorugi-pairings': 'canEditCompetitions',
  'nav-kyorugi-spectator-view': 'canAccessPublicPages',
  'nav-kyorugi-judge-spectator-view': 'canAccessPublicPages',
  'nav-kyorugi-tied-match-workflow': 'canScoreMatches',
  'nav-landing-admin': 'canAccessAdminGroup',
  'nav-live-match-score-recorder': 'canScoreMatches',
  'nav-member-invoices': 'canAccessAthleteFeatures',
  'nav-poomsae-casse-match-pairings': 'canEditCompetitions',
  'nav-poomsae-judge-scoring': 'canScoreMatches',
  'nav-poomsae-pairings': 'canEditCompetitions',
  'nav-poomsae-spectator-view': 'canAccessPublicPages',
  'nav-post-match-feedback': 'canAccessAthleteFeatures',
  'nav-public-athlete-portal': 'canAccessAthleteFeatures',
  'nav-public-registration': 'canRegisterForCompetitions',
  'nav-public-spectator-view': 'canAccessPublicPages',
  'nav-referee-interface': 'canAccessRefereeFeatures',
  'nav-referee-judge-assignments': 'canAccessRefereeFeatures',
  'nav-registration-review-admin': 'canApproveAthletes',
  'nav-reports': 'canAccessExports',
  'nav-results-visibility-admin': 'canEditCompetitions',
  'nav-staff-bracket-generator': 'canEditCompetitions',
  'nav-staff-casse-scoring': 'canScoreMatches',
  'nav-staff-medical-incident': 'canManageStaff',
  'nav-staff-poomsae-scoring': 'canScoreMatches',
  'nav-staff-precompetition-validation': 'canEditCompetitions',
  'nav-validation-centralisee': 'canAccessAthleteManagement',
  'nav-staff-profile': 'canManageStaff',
  'nav-staff-results-recorder': 'canScoreMatches',
  'nav-staff-tatami-dashboard': 'canEditCompetitions',
  'nav-staff-forfeit-management': 'canEditCompetitions',
  'nav-staff-reporting': 'canAccessExports',
  'nav-tirages-au-sort-approval': 'canEditCompetitions',
  'nav-tournament-bracket-management': 'canEditCompetitions',
  'nav-tournament-bracket-config': 'canEditCompetitions',
  'nav-tournament-control-panel': 'canEditCompetitions',
  'nav-tournament-live-hub': 'canEditCompetitions',
  'nav-tournament-match-calendar': 'canEditCompetitions',
  'nav-tournament-public-results': 'canAccessPublicPages',
  'nav-unified-competition-results': 'canAccessPublicPages',
  'nav-push-competition-results': 'canAccessCompetitionAdmin',
};

function inferSupplementalNavPermission(
  link: (typeof navLinks)[number],
): keyof ReturnType<typeof getPermissions> | undefined {
  if (!newlyClassifiedNavKeys.has(link.key) || !isProtectedPath(link.href, navRoutePaths)) return undefined;
  const exactPermission = supplementalNavPermissionOverrides[link.key];
  if (exactPermission) return exactPermission;

  const key = link.key;
  if (key.startsWith('nav-athlete-')) return 'canAccessAthleteFeatures';
  if (key.startsWith('nav-coach-')) return 'canAccessCoachFeatures';
  if (key.startsWith('nav-club-manager-')) return 'canAccessClubManagement';
  if (key.includes('scoring') || key.includes('score-recorder') || key.includes('scores-recorder')) {
    return 'canScoreMatches';
  }
  if (key.startsWith('nav-referee-') || key.startsWith('nav-arbiter-')) return 'canAccessRefereeFeatures';
  if (key.startsWith('nav-super-admin-') || key.startsWith('nav-admin-')) return 'canAccessAdminGroup';
  if (key.startsWith('nav-federation-')) return 'canAccessAdminGroup';
  if (key.startsWith('nav-staff-')) return 'canManageStaff';
  if (key.startsWith('nav-tournament-') || key.startsWith('nav-bracket-') || key.endsWith('-pairings')) {
    return 'canEditCompetitions';
  }
  if (key.startsWith('nav-competition-') || key.startsWith('nav-kyorugi-') || key.startsWith('nav-poomsae-') || key.startsWith('nav-casse-')) {
    return 'canAccessCompetitionAdmin';
  }
  return undefined;
}

const roleColors: Record<string, string> = {
  federation: 'bg-blue-100 text-blue-700',
  ligue: 'bg-purple-100 text-purple-700',
  club: 'bg-green-100 text-green-700',
  coach: 'bg-yellow-100 text-yellow-700',
  arbitre: 'bg-orange-100 text-orange-700',
  maitre: 'bg-red-100 text-red-700',
  athlete: 'bg-teal-100 text-teal-700',
};

const roleLabels: Record<string, string> = {
  federation: 'Fédération',
  ligue: 'Ligue',
  club: 'Club',
  coach: 'Coach',
  arbitre: 'Arbitre',
  maitre: 'Maître',
  athlete: 'Athlète',
};

function normalizeNavigationSearch(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9/]+/g, ' ')
    .trim();
}

interface NavigationSubgroup {
  id: string;
  label: string;
  links: typeof navLinks;
}

const competitionSubgroupDefinitions = [
  { id: 'kyorugi', label: 'Kyorugi' },
  { id: 'poomsae', label: 'Poomsae' },
  { id: 'casse', label: 'Casse' },
  { id: 'results', label: 'Résultats' },
  { id: 'organisation', label: 'Organisation générale' },
] as const;

function getCompetitionSubgroupId(link: (typeof navLinks)[number]) {
  const searchable = normalizeNavigationSearch(`${link.key} ${link.href} ${link.label}`);
  if (/result|classement|ranking|standing|outcome|medal|medaille|podium|archive|publication|palmares|dispute|litige|appeal|appel/.test(searchable)) {
    return 'results';
  }
  const disciplines = ['kyorugi', 'poomsae', 'casse'].filter((discipline) => searchable.includes(discipline));

  if (disciplines.length === 1) return disciplines[0];
  if (disciplines.length > 1) return 'organisation';
  return 'organisation';
}

function groupCompetitionLinks(links: typeof navLinks): NavigationSubgroup[] {
  return competitionSubgroupDefinitions
    .map((definition) => ({
      ...definition,
      links: links.filter((link) => getCompetitionSubgroupId(link) === definition.id),
    }))
    .filter((subgroup) => subgroup.links.length > 0);
}


// Shared thematic submenus keep the same information architecture on desktop,
// tablet and mobile instead of presenting hundreds of flat destinations.
const thematicSubgroupDefinitions: Record<string, { id: string; label: string; pattern: RegExp }[]> = {
  Espaces: [
    { id: 'public', label: 'Découverte & accès publics', pattern: /public|landing|showcase|calendar/ },
    { id: 'athlete', label: 'Espace athlète & membre', pattern: /athlete|member/ },
    { id: 'coach', label: 'Espace coach', pattern: /coach/ },
    { id: 'official', label: 'Arbitres & officiels', pattern: /referee|arbiter|arbitre|judge/ },
    { id: 'club', label: 'Clubs & ligues', pattern: /club|ligue/ },
    { id: 'federation', label: 'Fédération & direction', pattern: /federation/ },
  ],
  'Athlètes & Membres': [
    { id: 'athletes', label: 'Athlètes & effectifs', pattern: /athlete|roster|enrolled/ },
    { id: 'members', label: 'Membres & adhésions', pattern: /member|license|licence|registry/ },
    { id: 'profiles', label: 'Profils & dossiers', pattern: /profile|dossier|database|directory|record/ },
    { id: 'grades', label: 'Grades & examens', pattern: /grade|belt|exam|ceinture/ },
    { id: 'registration', label: 'Inscriptions & suivi', pattern: /registration|inscription|enrollment|application/ },
  ],
  'Événements & Docs': [
    { id: 'calendar', label: 'Calendriers & planification', pattern: /calendar|agenda|scheduler|planning/ },
    { id: 'events', label: 'Événements & accueil', pattern: /event|competition-day|checkin|checkout|pointage/ },
    { id: 'documents', label: 'Documents & certificats', pattern: /document|certificate|repository/ },
    { id: 'exports', label: 'Exports & publications', pattern: /export|publication|publisher/ },
    { id: 'reports', label: 'Rapports & synthèses', pattern: /report|kpi|analytics/ },
  ],
  'Clubs & Formations': [
    { id: 'clubs', label: 'Clubs & affiliations', pattern: /club|ligue/ },
    { id: 'training', label: 'Formations & stages', pattern: /formation|stage|trainer|certificate/ },
    { id: 'members', label: 'Membres & gestion', pattern: /member|athlete|staff/ },
    { id: 'finance', label: 'Finances & facturation', pattern: /finance|payment|invoice|billing|frais|reconciliation/ },
  ],
  Administration: [
    { id: 'federation', label: 'Pilotage fédéral', pattern: /federation|director|federal/ },
    { id: 'accounts', label: 'Comptes, rôles & permissions', pattern: /user|account|role|permission|staff-account/ },
    { id: 'superadmin', label: 'Super-administration', pattern: /super-admin|master-admin/ },
    { id: 'audit', label: 'Sécurité, conformité & audit', pattern: /audit|compliance|security/ },
    { id: 'configuration', label: 'Configuration & outils système', pattern: /config|template|content|system|data/ },
    { id: 'finance', label: 'Contrôle financier', pattern: /finance|payment|invoice|reconciliation/ },
  ],
  Outils: [
    { id: 'notifications', label: 'Notifications & alertes', pattern: /notification|alert/ },
    { id: 'messages', label: 'Messagerie & échanges', pattern: /messag|channel|inbox/ },
    { id: 'account', label: 'Profil & préférences', pattern: /profile|account|settings|preference|tutorial/ },
    { id: 'activity', label: 'Activité & suivi', pattern: /activity|feedback/ },
  ],
  'Staff & Métriques': [
    { id: 'dashboards', label: 'Tableaux de bord', pattern: /dashboard|overview/ },
    { id: 'analytics', label: 'Analyses & indicateurs', pattern: /analytics|metric|kpi|stats|report/ },
    { id: 'operations', label: 'Suivi opérationnel', pattern: /staff|event|competition|operation/ },
  ],
};

function groupThematicLinks(groupLabel: string, links: typeof navLinks): NavigationSubgroup[] {
  const definitions = thematicSubgroupDefinitions[groupLabel] ?? [];
  const assigned = new Set<string>();
  const subgroups = definitions.map((definition) => {
    const subgroupLinks = links.filter((link) => {
      const searchable = normalizeNavigationSearch(`${link.key} ${link.href} ${link.label}`);
      return !assigned.has(link.key) && definition.pattern.test(searchable);
    });
    subgroupLinks.forEach((link) => assigned.add(link.key));
    return { id: `${groupLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${definition.id}`, label: definition.label, links: subgroupLinks };
  }).filter((subgroup) => subgroup.links.length > 0);
  const remaining = links.filter((link) => !assigned.has(link.key));
  if (remaining.length) subgroups.push({ id: `${groupLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-other`, label: 'Autres services', links: remaining });
  return subgroups;
}

interface LiveNotif {
  id: string;
  title: string;
  message: string;
  type: string;
  is_read: boolean;
  created_at: string;
}

function NavigationSubgroup({ subgroup, variant, onNavigate, isActive, searchActive }: {
  subgroup: NavigationSubgroup;
  variant: 'desktop' | 'mobile';
  onNavigate: () => void;
  isActive: (href: string) => boolean;
  searchActive: boolean;
}) {
  const [open, setOpen] = useState(() => subgroup.links.some((link) => isActive(link.href)));
  const panelId = `${variant}-navigation-subgroup-${subgroup.id}`;
  const isMobile = variant === 'mobile';

  useEffect(() => {
    if (searchActive) setOpen(true);
  }, [searchActive]);

  return (
    <section className={isMobile ? 'border-b border-navy-100 last:border-0' : 'rounded-lg border border-navy-100'}>
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        className={`flex w-full items-center justify-between gap-2 text-left transition-colors ${
          isMobile
            ? 'min-h-[44px] px-4 py-2 text-sm hover:bg-white'
            : 'min-h-[44px] px-2.5 py-2 text-xs hover:bg-navy-50'
        }`}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        data-testid={`button-navigation-subgroup-${variant}-${subgroup.id}`}
      >
        <span className="font-semibold text-navy-700">{subgroup.label}</span>
        <span className="ml-auto rounded-full bg-navy-100 px-1.5 py-0.5 text-[10px] font-semibold text-navy-500">
          {subgroup.links.length}
        </span>
        <ChevronDown size={13} className={`shrink-0 text-navy-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div id={panelId} className={isMobile ? 'bg-white pb-1' : 'px-1 pb-1'}>
          {subgroup.links.map((link) => {
            const active = isActive(link.href);
            return (
              <Link
                key={`subgroup-${variant}-${link.key}`}
                href={link.href}
                onClick={onNavigate}
                aria-current={active ? 'page' : undefined}
                title={link.label}
                data-testid={`link-navigation-${variant}-${subgroup.id}-${link.key}`}
                className={`block rounded-lg transition-colors ${
                  isMobile
                    ? `min-h-[42px] border-l-2 px-4 py-2 text-sm ${
                        active
                          ? 'border-primary-500 bg-primary-50 text-primary-700 font-semibold'
                          : 'border-transparent text-navy-600 hover:border-primary-300 hover:bg-navy-50 hover:text-primary-600'
                      }`
                    : `min-h-[44px] px-2.5 py-2 text-xs leading-5 line-clamp-2 ${
                        active
                          ? 'bg-primary-50 text-primary-700 font-semibold'
                          : 'text-navy-600 hover:bg-navy-50 hover:text-primary-600'
                      }`
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}

function DesktopNavigationGroup({
  label,
  links,
  subgroups,
  icon: GroupIcon,
  color,
  bg,
  onNavigate,
  isActive,
  searchActive,
}: {
  label: string;
  links: typeof navLinks;
  subgroups?: NavigationSubgroup[];
  icon: React.ElementType;
  color: string;
  bg: string;
  onNavigate: () => void;
  isActive: (href: string) => boolean;
  searchActive: boolean;
}) {
  const groupId = `desktop-nav-group-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  const [open, setOpen] = useState(() => links.some((link) => isActive(link.href)));

  useEffect(() => {
    if (searchActive) setOpen(true);
  }, [searchActive]);

  if (links.length === 0) return null;
  return (
    <section className="min-w-0 overflow-hidden rounded-xl border border-navy-100 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        className="flex min-h-[48px] w-full items-center gap-2.5 border-b border-navy-100/80 px-3 py-2 text-left transition-colors hover:bg-navy-50/70 focus-visible:bg-navy-50"
        aria-expanded={open}
        aria-controls={open ? groupId : undefined}
        data-testid={`button-navigation-group-${groupId}`}
      >
        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${bg}`}>
          <GroupIcon size={14} className={color} />
        </span>
        <span className="min-w-0 flex-1 truncate text-xs font-bold uppercase tracking-[0.08em] text-navy-700">
          {label}
        </span>
        <span className="rounded-full bg-navy-50 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-navy-500">
          {links.length}
        </span>
        <ChevronDown size={14} className={`shrink-0 text-navy-400 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div id={groupId} className="p-2">
          {subgroups?.length ? (
            <div className="space-y-1.5">
              {subgroups.map((subgroup) => (
                <NavigationSubgroup
                  key={subgroup.id}
                  subgroup={subgroup}
                  variant="desktop"
                  onNavigate={onNavigate}
                  isActive={isActive}
                  searchActive={searchActive}
                />
              ))}
            </div>
          ) : (
            <div className="max-h-[34vh] space-y-0.5 overflow-y-auto pr-1">
              {links.map((link) => {
                const active = isActive(link.href);
                return (
                  <Link
                    key={link.key}
                    href={link.href}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    data-testid={`link-navigation-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${link.key}`}
                    className={`block min-h-[36px] rounded-lg px-2.5 py-2 text-xs leading-[1.35rem] transition-colors ${
                      active
                        ? 'bg-primary-50 font-semibold text-primary-700'
                        : 'text-navy-600 hover:bg-navy-50 hover:text-primary-700'
                    }`}
                  >
                    {link.label}
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

// Collapsible group for the mobile drawer
function DrawerGroup({ label, links, subgroups, icon: GroupIcon, color, bg, onClose, isActive, searchActive }: {
  label: string;
  links: typeof navLinks;
  subgroups?: NavigationSubgroup[];
  icon: React.ElementType;
  color: string;
  bg: string;
  onClose: () => void;
  isActive: (href: string) => boolean;
  searchActive: boolean;
}) {
  const groupId = `mobile-nav-group-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  const [open, setOpen] = useState(() => links.some((link) => isActive(link.href)));
  useEffect(() => {
    if (searchActive) setOpen(true);
  }, [searchActive]);
  if (links.length === 0) return null;
  return (
    <div className="border-b border-navy-100 last:border-0">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between px-4 py-3 text-left min-h-[50px] hover:bg-navy-50/60 active:bg-navy-100 transition-colors"
        aria-expanded={open}
        aria-controls={open ? groupId : undefined}
        data-testid={`button-navigation-group-${groupId}`}
      >
        <div className="flex items-center gap-2.5">
          <span className={`w-7 h-7 rounded-lg ${bg} flex items-center justify-center shrink-0`}>
            <GroupIcon size={14} className={color} />
          </span>
          <span className="text-sm font-600 text-navy-700">{label}</span>
          <span className="text-xs text-navy-400 font-500">({links.length})</span>
        </div>
        <ChevronRight
          size={15}
          className={`text-navy-400 transition-transform duration-200 shrink-0 ${open ? 'rotate-90' : ''}`}
        />
      </button>
      {open && (
        <div id={groupId} className="pb-1 bg-navy-50/30">
          {subgroups?.length ? (
            <div className="pl-3">
              {subgroups.map((subgroup) => (
                <NavigationSubgroup
                  key={subgroup.id}
                  subgroup={subgroup}
                  variant="mobile"
                  onNavigate={onClose}
                  isActive={isActive}
                  searchActive={searchActive}
                />
              ))}
            </div>
          ) : (
            links.map((link) => {
              const active = isActive(link.href);
              return (
                <Link
                  key={`drawer-${link.key}`}
                  href={link.href}
                  onClick={onClose}
                  aria-current={active ? 'page' : undefined}
                  data-testid={`link-navigation-${groupId}-${link.key}`}
                  className={`flex items-center px-5 py-2.5 text-sm font-500 transition-colors min-h-[44px] border-l-2 ml-4 ${
                    active
                      ? 'border-primary-500 bg-primary-50 text-primary-700 font-600'
                      : 'border-transparent text-navy-600 hover:text-primary-600 hover:bg-white active:bg-navy-100 hover:border-primary-300'
                  }`}
                >
                  {link.label}
                </Link>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

export default function TopBar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [navigationQuery, setNavigationQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [liveNotifs, setLiveNotifs] = useState<LiveNotif[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [realtimePulse, setRealtimePulse] = useState(false);
  const [mounted, setMounted] = useState(false);
  const { user, profile, role, signOut, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const notifRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLDivElement>(null);
  const desktopNavTriggerRef = useRef<HTMLButtonElement>(null);
  const desktopNavSearchRef = useRef<HTMLInputElement>(null);
  const mobileNavSearchRef = useRef<HTMLInputElement>(null);

  const allowedGroupLabels = role
    ? (roleNavGroups[role] ?? completedNavGroups.map((group) => group.label))
    : completedNavGroups.map((group) => group.label);
  const perms = getPermissions(profile?.role, profile?.isSuperAdmin ?? false);

  // Keep the mobile drawer and desktop menu aligned to the same role and
  // permission filters so a restricted link does not reappear on mobile.
  const canShowNavLink = (link: (typeof navLinks)[number]) => {
    const protectedDestination = isProtectedPath(link.href, navRoutePaths);
    if (!user) return !protectedDestination;
    if (
      protectedDestination &&
      (!profile ||
        !canAccessProtectedPathForProfile(link.href, {
          role: profile.role,
          is_admin: profile.isAdmin,
          is_super_admin: profile.isSuperAdmin,
          is_active: profile.isActive,
          is_independent_organizer: profile.isIndependentOrganizer,
        }))
    ) {
      return false;
    }
    const permissionKey = linkPermissionMap[link.key] ?? inferSupplementalNavPermission(link);
    return !permissionKey || Boolean(perms[permissionKey]);
  };

  const visibleNavGroups = completedNavGroups
    .filter((group) => !user || allowedGroupLabels.includes(group.label))
    .map((group) => ({
      ...group,
      links: group.links
        .filter(canShowNavLink)
        .sort((a, b) => {
          const aActive = pathname === a.href || Boolean(pathname?.startsWith(`${a.href}/`));
          const bActive = pathname === b.href || Boolean(pathname?.startsWith(`${b.href}/`));
          if (aActive !== bActive) return aActive ? -1 : 1;
          return a.label
            .replace(/^✦\s*/, '')
            .localeCompare(b.label.replace(/^✦\s*/, ''), 'fr', { sensitivity: 'base', numeric: true });
        }),
    }))
    .filter((group) => group.links.length > 0)
    .sort((a, b) => allowedGroupLabels.indexOf(a.label) - allowedGroupLabels.indexOf(b.label));

  const groupedNavGroups = visibleNavGroups.map((group) => ({
    ...group,
    subgroups: group.label === 'Compétitions' ? groupCompetitionLinks(group.links) : groupThematicLinks(group.label, group.links),
  }));
  const navigationSearchTerms = normalizeNavigationSearch(navigationQuery)
    .split(/\s+/)
    .filter(Boolean);
  const filterNavigationGroups = (groups: typeof groupedNavGroups) => {
    if (navigationSearchTerms.length === 0) return groups;
    return groups.flatMap((group) => {
      const subgroupLabelByKey = new Map(
        group.subgroups?.flatMap((subgroup) => subgroup.links.map((link) => [link.key, subgroup.label] as const)) ?? [],
      );
      const matchingLinks = group.links.filter((link) => {
        const subgroupLabel = subgroupLabelByKey.get(link.key) ?? '';
        const searchableText = normalizeNavigationSearch(`${group.label} ${subgroupLabel} ${link.label} ${link.href}`);
        return navigationSearchTerms.every((term) => searchableText.includes(term));
      });
      if (matchingLinks.length === 0) return [];
      const matchingKeys = new Set(matchingLinks.map((link) => link.key));
      return [{
        ...group,
        links: matchingLinks,
        subgroups: group.subgroups
          ?.map((subgroup) => ({ ...subgroup, links: subgroup.links.filter((link) => matchingKeys.has(link.key)) }))
          .filter((subgroup) => subgroup.links.length > 0),
      }];
    });
  };
  const desktopNavGroups = filterNavigationGroups(groupedNavGroups);
  const mobileNavGroups = desktopNavGroups;
  const navigationSearchResultCount = desktopNavGroups.reduce((count, group) => count + group.links.length, 0);

  const isActive = (href: string) => pathname === href || pathname?.startsWith(href + '/');
  const activeNavigation = groupedNavGroups
    .flatMap((group) =>
      group.links
        .filter((link) => isActive(link.href))
        .map((link) => ({
          group: group.label,
          subgroup: group.subgroups?.find((item) => item.links.some((subgroupLink) => subgroupLink.key === link.key))?.label,
          href: link.href,
        })),
    )
    .sort((a, b) => b.href.length - a.href.length)[0] ?? null;

  const handleSkipToMainContent = (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    const target =
      document.getElementById('main-content') ??
      document.querySelector('main, [role="main"]') ??
      document.querySelector('h1');

    if (!(target instanceof HTMLElement)) return;
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
    target.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'start',
    });
  };

  useEffect(() => {
    if (mobileOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [mobileOpen]);

  useEffect(() => {
    if (!user) return;
    const supabase = createClient();

    const fetchNotifs = async () => {
      const { data } = await supabase
        .from('notifications')
        .select('id, title, message, type, is_read, created_at')
        .eq('user_id', user.id)
        .eq('is_dismissed', false)
        .order('created_at', { ascending: false })
        .limit(5);
      if (data) {
        setLiveNotifs(data);
        setUnreadCount(data.filter((n: LiveNotif) => !n.is_read).length);
      }
    };

    fetchNotifs();

    const channel = supabase
      .channel(`topbar-notifs:${user.id}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'notifications',
        filter: `user_id=eq.${user.id}`,
      }, () => {
        setRealtimePulse(true);
        setTimeout(() => setRealtimePulse(false), 2000);
        fetchNotifs();
      })
      .subscribe();

    const matchChannel = supabase
      .channel('topbar-matches')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'match_scores' }, () => {
        setRealtimePulse(true);
        setTimeout(() => setRealtimePulse(false), 2000);
      })
      .subscribe();

    const feeChannel = supabase
      .channel('topbar-fees')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'participation_fees' }, () => {
        setRealtimePulse(true);
        setTimeout(() => setRealtimePulse(false), 2000);
      })
      .subscribe();

    const regChannel = supabase
      .channel('topbar-registrations')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'event_registrations' }, () => {
        setRealtimePulse(true);
        setTimeout(() => setRealtimePulse(false), 2000);
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
      supabase.removeChannel(matchChannel);
      supabase.removeChannel(feeChannel);
      supabase.removeChannel(regChannel);
    };
  }, [user]);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!navOpen && !mobileOpen) {
      setNavigationQuery('');
      return;
    }

    const timer = window.setTimeout(() => {
      (navOpen ? desktopNavSearchRef : mobileNavSearchRef).current?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [navOpen, mobileOpen]);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) setUserMenuOpen(false);
      if (navRef.current && !navRef.current.contains(e.target as Node)) setNavOpen(false);
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  useEffect(() => {
    if (!mobileOpen && !navOpen && !notifOpen && !userMenuOpen) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (navOpen) {
        window.requestAnimationFrame(() => desktopNavTriggerRef.current?.focus());
      }
      setMobileOpen(false);
      setNavOpen(false);
      setNotifOpen(false);
      setUserMenuOpen(false);
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [mobileOpen, navOpen, notifOpen, userMenuOpen]);

  useEffect(() => {
    const handleGlobalSearchShortcut = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') return;
      if (event.altKey || event.shiftKey) return;
      if (
        event.target instanceof HTMLElement &&
        (event.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName))
      ) {
        return;
      }

      event.preventDefault();
      setSearchOpen(true);
      setMobileOpen(false);
      setNavOpen(false);
      setNotifOpen(false);
      setUserMenuOpen(false);
    };

    document.addEventListener('keydown', handleGlobalSearchShortcut);
    return () => document.removeEventListener('keydown', handleGlobalSearchShortcut);
  }, []);

  const handleSignOut = async () => {
    try {
      await signOut();
      setUserMenuOpen(false);
      setMobileOpen(false);
      router.push('/sign-up-login-screen');
      router.refresh();
    } catch {
      // ignore
    }
  };

  const markAllRead = async () => {
    if (!user || !liveNotifs.length) return;
    const supabase = createClient();
    const unreadIds = liveNotifs.filter((n) => !n.is_read).map((n) => n.id);
    if (unreadIds.length) {
      await supabase.from('notifications').update({ is_read: true }).in('id', unreadIds);
      setLiveNotifs((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);
    }
  };

  function timeAgo(iso: string) {
    const diff = Date.now() - new Date(iso).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'à l\'instant';
    if (mins < 60) return `il y a ${mins} min`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `il y a ${hrs}h`;
    return `il y a ${Math.floor(hrs / 24)} j`;
  }

  const quickLinks = [
    { href: '/home-dashboard', label: 'Accueil', icon: Home },
    { href: '/clubs', label: 'Clubs & Ligues', icon: Building2 },
    { href: '/athletes', label: 'Athlètes', icon: Users },
    { href: '/kyorugi-manage', label: 'Kyorugi', icon: Trophy },
    { href: '/bracket-generator', label: 'Tableaux', icon: Star },
    { href: '/competitions', label: 'Compétitions', icon: Calendar },
  ].filter(({ href }) => {
    const destination = navLinkByHref.get(href);
    return destination ? canShowNavLink(destination) : false;
  });
  const searchShortcutLabel =
    typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform) ? '⌘K' : 'Ctrl+K';

  // Return a stable skeleton on the server / before hydration to avoid
  // @dhiwise/component-tagger line-number attribute mismatches.
  if (!mounted) {
    return (
      <header className="sticky top-0 z-50 w-full border-b border-navy-200/70 bg-white/96 backdrop-blur-md shadow-sm h-16" aria-hidden="true" suppressHydrationWarning />
    );
  }

  return (
    <>
      <a
        href="#main-content"
        onClick={handleSkipToMainContent}
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:px-4 focus:py-2 focus:bg-primary-600 focus:text-white focus:rounded-lg focus:text-sm focus:font-600"
        suppressHydrationWarning
      >
        Aller au contenu principal
      </a>
      <header className="sticky top-0 z-50 w-full border-b-2 border-primary-200 bg-[#fffdf9]/95 shadow-[0_4px_18px_rgba(15,23,42,0.06)] backdrop-blur-md" suppressHydrationWarning>
        <div className="max-w-screen-2xl mx-auto px-4 lg:px-6 xl:px-10" suppressHydrationWarning>
          <div className="flex items-center h-16 gap-2 lg:gap-4" suppressHydrationWarning>

            {/* ── Logo ─────────────────────────────────────────────────── */}
            <Link
              href="/home-dashboard"
              className="flex items-center gap-2.5 shrink-0 group"
              aria-label="TKD365 pro — Accueil"
            >
              <AppLogo size={34} />
              <span className="font-display font-800 text-xl tracking-tight text-gradient-og hidden sm:block group-hover:opacity-80 transition-opacity">
                TKD365 pro
              </span>
            </Link>

            {/* ── Separator ────────────────────────────────────────────── */}
            <div className="hidden lg:block w-px h-6 bg-navy-200 shrink-0" />

            {activeNavigation && (
              <div
                className="hidden min-w-0 max-w-[180px] flex-col leading-tight xl:flex 2xl:hidden"
                role="group"
                aria-label="Emplacement dans les menus"
              >
                <span className="text-[10px] font-semibold uppercase tracking-wide text-navy-400">Rubrique active</span>
                <span className="mt-0.5 flex min-w-0 items-center gap-1 text-xs font-semibold text-navy-700">
                  <span className="truncate">{activeNavigation.group}</span>
                  {activeNavigation.subgroup && (
                    <>
                      <ChevronRight size={11} className="shrink-0 text-navy-400" aria-hidden="true" />
                      <span className="truncate">{activeNavigation.subgroup}</span>
                    </>
                  )}
                </span>
              </div>
            )}

            {/* ── Desktop Quick-Access Links ───────────────────────────── */}
            <nav className="hidden lg:flex items-center gap-0.5 flex-1 min-w-0" ref={navRef} aria-label="Navigation principale">
              {quickLinks.map(({ href, label, icon }) => {
                const QuickLinkIcon = icon;
                const active = mounted && isActive(href);
                return (
                  <Link
                    key={href}
                    href={href}
                    className={`hidden 2xl:flex shrink-0 items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-500 transition-all duration-150 ${
                      active
                        ? 'bg-primary-50 text-primary-700 font-600' :'text-navy-600 hover:text-primary-600 hover:bg-navy-50'
                    }`}
                    aria-current={active ? 'page' : undefined}
                    data-testid={`link-quick-navigation-desktop-${href.slice(1).replaceAll('/', '-')}`}
                  >
                    {QuickLinkIcon && <QuickLinkIcon size={14} className={active ? 'text-primary-600' : 'text-navy-400'} />}
                    <span>{label}</span>
                    {active && <span className="w-1 h-1 rounded-full bg-primary-500 shrink-0" />}
                  </Link>
                );
              })}

              {/* ── "Tout" mega-dropdown ─────────────────────────────── */}
              <div className="relative shrink-0 ml-1">
                <button
                  ref={desktopNavTriggerRef}
                  onClick={() => setNavOpen(!navOpen)}
                  className={`flex min-h-[44px] items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-500 transition-all duration-150 border focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 ${
                    navOpen
                      ? 'bg-primary-50 text-primary-700 border-primary-200' :'text-navy-600 hover:text-primary-600 hover:bg-navy-50 border-transparent hover:border-navy-200'
                  }`}
                  aria-expanded={navOpen}
                  aria-haspopup="true"
                  aria-controls={navOpen ? 'desktop-navigation-panel' : undefined}
                  data-testid="button-navigation-all"
                >
                  <LayoutGrid size={14} className={navOpen ? 'text-primary-600' : 'text-navy-400'} />
                  <span>Tout</span>
                  <ChevronDown size={12} className={`transition-transform duration-200 ${navOpen ? 'rotate-180 text-primary-600' : 'text-navy-400'}`} />
                </button>

                {navOpen && (
                  <div id="desktop-navigation-panel" className="fixed left-1/2 top-[4.5rem] z-[60] max-h-[calc(100dvh-5rem)] w-[min(1200px,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-2xl border border-navy-200 bg-[#fffdf9] shadow-[0_20px_60px_rgba(15,23,42,0.18)] animate-fade-in">
                    {/* Dropdown header */}
                    <div className="flex items-center justify-between border-b border-navy-100 bg-gradient-to-r from-orange-50/80 via-white to-white px-5 py-3">
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-primary-700">TKD365 pro · Navigation</p>
                        <p className="mt-0.5 text-sm font-semibold text-navy-800">Choisissez une rubrique</p>
                      </div>
                      <button
                        onClick={() => setNavOpen(false)}
                        className="p-1 rounded-lg hover:bg-navy-200 text-navy-400 transition-colors"
                        aria-label="Fermer"
                      >
                        <X size={14} />
                      </button>
                    </div>
                    <div className="px-4 pt-3">
                      <label htmlFor="desktop-navigation-search" className="sr-only">Rechercher une page dans les menus</label>
                      <div className="flex items-center gap-2 rounded-xl border border-navy-200 bg-white px-3 py-2 focus-within:border-primary-400 focus-within:ring-2 focus-within:ring-primary-100">
                        <Search size={16} className="shrink-0 text-navy-400" aria-hidden="true" />
                        <input
                          ref={desktopNavSearchRef}
                          id="desktop-navigation-search"
                          type="search"
                          value={navigationQuery}
                          onChange={(event) => setNavigationQuery(event.target.value)}
                          placeholder="Rechercher une page..."
                          autoComplete="off"
                          className="min-w-0 flex-1 bg-transparent text-sm text-navy-800 outline-none placeholder:text-navy-400"
                          data-testid="input-navigation-search-desktop"
                        />
                        {navigationQuery && (
                          <button
                            type="button"
                            onClick={() => setNavigationQuery('')}
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-navy-400 transition-colors hover:bg-navy-100 hover:text-navy-700"
                            aria-label="Effacer la recherche des pages"
                            data-testid="button-clear-navigation-search"
                          >
                            <X size={14} />
                          </button>
                        )}
                      </div>
                      <p className="sr-only" role="status" aria-live="polite">
                        {navigationSearchResultCount} {navigationSearchResultCount === 1 ? 'page trouvée' : 'pages trouvées'}
                      </p>
                    </div>
                    {/* Dropdown body */}
                      <div className="max-h-[calc(100dvh-10rem)] overflow-y-auto overscroll-contain p-4 lg:p-5">
                      {desktopNavGroups.length === 0 ? (
                        <p className="px-3 py-8 text-center text-sm text-navy-500" role="status" data-testid="text-navigation-search-empty">
                          Aucune page ne correspond à « {navigationQuery.trim()} ».
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                          {desktopNavGroups.map((group) => {
                            return (
                              <DesktopNavigationGroup
                                key={group.label}
                                label={group.label}
                                links={group.links}
                                subgroups={group.subgroups}
                                icon={group.icon}
                                color={group.color}
                                bg={group.bg}
                                onNavigate={() => setNavOpen(false)}
                                isActive={isActive}
                                searchActive={navigationSearchTerms.length > 0}
                              />
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </nav>

            {/* ── Right Actions ─────────────────────────────────────────── */}
            <div className="flex items-center gap-1.5 shrink-0 ml-auto lg:ml-0">

              {/* Search — desktop */}
              <button
                onClick={() => setSearchOpen(true)}
                className="hidden md:flex items-center gap-2 px-3 py-2 rounded-lg bg-navy-50 border border-navy-200/60 text-navy-500 text-sm hover:bg-navy-100 hover:border-navy-300 transition-all duration-150"
                aria-label="Rechercher"
              >
                <Search size={14} />
                <span className="hidden xl:inline text-navy-400">Rechercher...</span>
                <kbd className="hidden xl:inline text-[10px] font-600 px-1.5 py-0.5 rounded bg-white border border-navy-200 text-navy-400">{searchShortcutLabel}</kbd>
              </button>

              {/* Search — mobile */}
              <button
                onClick={() => setSearchOpen(true)}
                className="flex md:hidden items-center justify-center w-9 h-9 rounded-lg hover:bg-navy-50 text-navy-500 transition-all duration-150"
                aria-label="Rechercher"
              >
                <Search size={17} />
              </button>

              {/* Realtime pulse */}
              <div suppressHydrationWarning>
                {mounted && realtimePulse && (
                  <span className="hidden sm:flex items-center gap-1 px-2 py-1 rounded-full bg-green-100 text-green-700 text-xs font-600 border border-green-200 animate-pulse">
                    <span className="w-1.5 h-1.5 rounded-full bg-green-500 inline-block" />
                    Live
                  </span>
                )}
              </div>

              {/* Staff Notification Panel */}
              <div suppressHydrationWarning>
                {mounted && <StaffNotificationPanel />}
              </div>

              {/* Notifications */}
              <div className="relative" ref={notifRef}>
                <button
                  onClick={() => setNotifOpen(!notifOpen)}
                  className={`relative w-9 h-9 flex items-center justify-center rounded-lg transition-all duration-150 ${
                    notifOpen ? 'bg-primary-50 text-primary-600' : 'hover:bg-navy-50 text-navy-500'
                  }`}
                  aria-label={`Notifications${mounted && unreadCount > 0 ? ` (${unreadCount} non lues)` : ''}`}
                  aria-expanded={notifOpen}
                >
                  <Bell size={17} className={mounted && realtimePulse ? 'text-primary-600' : ''} />
                  {mounted && unreadCount > 0 && (
                    <span className="absolute top-1 right-1 min-w-[16px] h-4 px-0.5 bg-primary-500 rounded-full text-white text-[10px] font-700 flex items-center justify-center leading-none">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 top-full mt-2 w-80 bg-white rounded-2xl border border-navy-200 shadow-xl animate-fade-in z-50 overflow-hidden">
                    <div className="px-4 py-3 border-b border-navy-100 bg-navy-50/50 flex items-center justify-between">
                      <p className="text-sm font-700 text-navy-800 flex items-center gap-2">
                        Notifications
                        {unreadCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-primary-100 text-primary-700 text-xs font-700">{unreadCount}</span>
                        )}
                      </p>
                      <div className="flex items-center gap-1">
                        {unreadCount > 0 && (
                          <button
                            onClick={markAllRead}
                            className="p-1.5 rounded-lg hover:bg-navy-200 text-navy-400 hover:text-navy-600 transition-colors"
                            title="Tout marquer comme lu"
                          >
                            <CheckCheck size={14} />
                          </button>
                        )}
                        <Link
                          href="/notification-hub"
                          onClick={() => setNotifOpen(false)}
                          className="text-xs text-primary-600 hover:text-primary-700 font-600 px-2 py-1 rounded-lg hover:bg-primary-50 transition-colors"
                        >
                          Voir tout
                        </Link>
                      </div>
                    </div>
                    {liveNotifs.length === 0 ? (
                      <div className="px-4 py-8 text-center">
                        <Bell size={24} className="text-navy-300 mx-auto mb-2" />
                        <p className="text-sm text-navy-400">Aucune notification</p>
                      </div>
                    ) : (
                      <div className="divide-y divide-navy-50">
                        {liveNotifs.map((n) => (
                          <Link
                            key={n.id}
                            href="/notification-hub"
                            onClick={() => setNotifOpen(false)}
                            className={`flex items-start gap-3 px-4 py-3 hover:bg-navy-50 transition-colors ${!n.is_read ? 'bg-primary-50/30' : ''}`}
                          >
                            {!n.is_read && <span className="mt-2 w-1.5 h-1.5 rounded-full bg-primary-500 shrink-0" />}
                            <div className={`min-w-0 ${!n.is_read ? '' : 'pl-4'}`}>
                              <p className="text-sm font-600 text-navy-700 truncate">{n.title}</p>
                              <p className="text-xs text-navy-500 mt-0.5 truncate">{n.message}</p>
                              <p className="text-xs text-navy-400 mt-0.5" suppressHydrationWarning>{mounted ? timeAgo(n.created_at) : ''}</p>
                            </div>
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Separator */}
              <div className="hidden sm:block w-px h-6 bg-navy-200 mx-0.5" />

              {/* User menu / Login CTA — stable placeholder until mounted */}
              <div className="hidden sm:block" suppressHydrationWarning>
                {!mounted ? (
                  <div className="w-[88px] h-[34px]" aria-hidden="true" />
                ) : !loading && user ? (
                  <div className="relative" ref={userMenuRef}>
                    <button
                      onClick={() => setUserMenuOpen(!userMenuOpen)}
                      className={`hidden sm:flex items-center gap-2 px-2.5 py-1.5 rounded-xl border transition-all duration-150 ${
                        userMenuOpen
                          ? 'bg-navy-50 border-navy-300' :'border-navy-200 hover:bg-navy-50 hover:border-navy-300'
                      }`}
                      aria-expanded={userMenuOpen}
                      aria-haspopup="true"
                    >
                      <div className="w-7 h-7 rounded-full gradient-orange flex items-center justify-center shrink-0">
                        <User size={13} className="text-white" />
                      </div>
                      <div className="text-left hidden md:block max-w-[110px]">
                        <p className="text-xs font-600 text-navy-800 leading-tight truncate">
                          {profile?.fullName || profile?.tkdCode || user?.email?.split('@')[0]}
                        </p>
                        {role && (
                          <span className={`text-[10px] font-600 px-1.5 py-0.5 rounded-md ${roleColors[role]}`}>
                            {roleLabels[role]}
                          </span>
                        )}
                      </div>
                      <ChevronDown size={13} className={`text-navy-400 hidden md:block transition-transform duration-200 ${userMenuOpen ? 'rotate-180' : ''}`} />
                    </button>

                    {userMenuOpen && (
                      <div className="absolute right-0 top-full mt-2 w-60 bg-white rounded-2xl border border-navy-200 shadow-xl animate-fade-in z-50 overflow-hidden">
                        <div className="p-4 bg-gradient-to-br from-navy-50 to-white border-b border-navy-100">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full gradient-orange flex items-center justify-center shrink-0">
                              <User size={16} className="text-white" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-700 text-navy-800 truncate">
                                {profile?.fullName || user?.email}
                              </p>
                              <p className="text-xs text-navy-400 truncate">{user?.email}</p>
                              {role && (
                                <span className={`inline-block mt-1 text-xs font-600 px-2 py-0.5 rounded-md ${roleColors[role]}`}>
                                  {roleLabels[role]}
                                </span>
                              )}
                            </div>
                          </div>
                          {profile?.tkdCode && (
                            <p className="text-xs font-mono text-navy-500 mt-2 px-1">{profile.tkdCode}</p>
                          )}
                        </div>
                        <div className="p-2">
                          <Link
                            href="/settings"
                            onClick={() => setUserMenuOpen(false)}
                            className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm text-navy-600 hover:bg-navy-50 hover:text-navy-800 transition-colors"
                          >
                            <User size={15} className="text-navy-400" />
                            Mon profil
                          </Link>
                          <Link
                            href="/notification-hub"
                            onClick={() => setUserMenuOpen(false)}
                            className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm text-navy-600 hover:bg-navy-50 hover:text-navy-800 transition-colors"
                          >
                            <Bell size={15} className="text-navy-400" />
                            Notifications
                            {unreadCount > 0 && (
                              <span className="ml-auto px-1.5 py-0.5 rounded-full bg-primary-100 text-primary-700 text-xs font-700">{unreadCount}</span>
                            )}
                          </Link>
                          <Link
                            href="/account-settings"
                            onClick={() => setUserMenuOpen(false)}
                            className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm text-navy-600 hover:bg-navy-50 hover:text-navy-800 transition-colors"
                          >
                            <Settings size={15} className="text-navy-400" />
                            Paramètres
                          </Link>
                          <div className="my-1.5 border-t border-navy-100" />
                          <button
                            onClick={handleSignOut}
                            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm text-red-600 hover:bg-red-50 transition-colors"
                          >
                            <LogOut size={15} />
                            Se déconnecter
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : !loading ? (
                  <Link
                    href="/sign-up-login-screen"
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all duration-150 active:scale-95 shadow-sm"
                  >
                    <Shield size={14} />
                    Connexion
                  </Link>
                ) : (
                  <div className="w-[88px] h-[34px]" aria-hidden="true" />
                )}
              </div>

              {/* Mobile hamburger */}
              <button
                onClick={() => setMobileOpen(!mobileOpen)}
                className={`lg:hidden w-9 h-9 flex items-center justify-center rounded-lg transition-all duration-150 ${
                  mobileOpen ? 'bg-navy-100 text-navy-700' : 'hover:bg-navy-50 text-navy-500'
                }`}
                aria-label={mobileOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
                aria-expanded={mobileOpen}
                aria-controls={mobileOpen ? 'mobile-navigation-drawer' : undefined}
                aria-haspopup="dialog"
                data-testid="button-navigation-toggle"
              >
                {mobileOpen ? <X size={19} /> : <Menu size={19} />}
              </button>
            </div>
          </div>
        </div>
      </header>
      <RoleContextualTip pathname={pathname} />

      {/* ── Mobile Drawer ─────────────────────────────────────────────────── */}
      {mobileOpen && (
        <>
          <div
            className="lg:hidden fixed inset-0 z-40 bg-black/50 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />

          <div
            id="mobile-navigation-drawer"
            className="lg:hidden fixed left-0 top-0 z-50 flex h-[100dvh] w-[88vw] max-w-[440px] flex-col bg-[#fffdf9] shadow-2xl topbar-slide-in md:w-[55vw] md:max-w-[460px]"
            role="dialog"
            aria-modal="true"
            aria-label="Menu de navigation"
          >
            {/* Drawer header */}
            <div className="flex shrink-0 items-center justify-between border-b border-navy-100 bg-white px-4 py-3.5">
              <Link href="/home-dashboard" onClick={() => setMobileOpen(false)} className="flex items-center gap-2.5">
                <AppLogo size={30} />
                <span className="font-display font-800 text-lg tracking-tight text-gradient-og">TKD365 pro</span>
              </Link>
              <button
                onClick={() => setMobileOpen(false)}
                className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-navy-100 text-navy-500 transition-colors"
                aria-label="Fermer le menu"
              >
                <X size={18} />
              </button>
            </div>
            {activeNavigation && (
              <div className="border-b border-navy-100 bg-navy-50/60 px-4 py-2.5" role="status" aria-label="Emplacement dans les menus">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-navy-400">Page actuelle</p>
                <p className="mt-0.5 flex min-w-0 items-center gap-1 text-xs font-semibold text-navy-700">
                  <span className="truncate">{activeNavigation.group}</span>
                  {activeNavigation.subgroup && (
                    <>
                      <ChevronRight size={11} className="shrink-0 text-navy-400" aria-hidden="true" />
                      <span className="truncate">{activeNavigation.subgroup}</span>
                    </>
                  )}
                </p>
              </div>
            )}

            {/* User identity strip */}
            {mounted && user ? (
              <div className="px-4 py-3 bg-gradient-to-r from-navy-50 to-white border-b border-navy-100 shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full gradient-orange flex items-center justify-center shrink-0">
                    <User size={16} className="text-white" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-700 text-navy-800 truncate">
                      {profile?.fullName || user?.email?.split('@')[0]}
                    </p>
                    {role && (
                      <span className={`inline-block text-xs font-600 px-2 py-0.5 rounded-md mt-0.5 ${roleColors[role]}`}>
                        {roleLabels[role]}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ) : null}

            {/* Quick links */}
            {quickLinks.length > 0 && (
              <div className="shrink-0 border-b border-navy-100 bg-white px-3 pb-3 pt-3">
                <p className="text-[10px] font-700 uppercase tracking-widest text-navy-400 px-1 mb-2">Accès rapide</p>
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                  {quickLinks.map(({ href, label, icon }) => {
                    const QuickLinkIconMobile = icon;
                    const active = mounted && isActive(href);
                    return (
                      <Link
                        key={href}
                        href={href}
                        onClick={() => setMobileOpen(false)}
                        aria-current={active ? 'page' : undefined}
                        data-testid={`link-quick-navigation-mobile-${href.slice(1).replaceAll('/', '-')}`}
                        className={`flex flex-col items-center gap-1 px-2 py-2.5 rounded-xl text-xs font-600 transition-colors ${
                          active
                            ? 'bg-primary-50 text-primary-700' :'text-navy-600 hover:bg-navy-50'
                        }`}
                      >
                        {QuickLinkIconMobile && <QuickLinkIconMobile size={16} className={active ? 'text-primary-600' : 'text-navy-400'} />}
                        <span className="truncate w-full text-center">{label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Searchable navigation groups */}
            <nav className="min-h-0 flex-1 overflow-y-auto overscroll-contain" aria-label="Navigation mobile">
              <div className="sticky top-0 z-10 border-b border-navy-100 bg-[#fffdf9]/95 p-3 backdrop-blur-sm">
                <label htmlFor="mobile-navigation-search" className="sr-only">Rechercher une page dans les menus</label>
                <div className="flex items-center gap-2 rounded-xl border border-navy-200 bg-white px-3 py-2 focus-within:border-primary-400 focus-within:ring-2 focus-within:ring-primary-100">
                  <Search size={16} className="shrink-0 text-navy-400" aria-hidden="true" />
                  <input
                    ref={mobileNavSearchRef}
                    id="mobile-navigation-search"
                    type="search"
                    value={navigationQuery}
                    onChange={(event) => setNavigationQuery(event.target.value)}
                    placeholder="Rechercher une page..."
                    autoComplete="off"
                    className="min-w-0 flex-1 bg-transparent text-sm text-navy-800 outline-none placeholder:text-navy-400"
                    data-testid="input-navigation-search-mobile"
                  />
                  {navigationQuery && (
                    <button
                      type="button"
                      onClick={() => setNavigationQuery('')}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-navy-400 transition-colors hover:bg-navy-100 hover:text-navy-700"
                      aria-label="Effacer la recherche des pages"
                      data-testid="button-clear-navigation-search-mobile"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
                <p className="sr-only" role="status" aria-live="polite">
                  {navigationSearchResultCount} {navigationSearchResultCount === 1 ? 'page trouvée' : 'pages trouvées'}
                </p>
              </div>
              {mobileNavGroups.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-navy-500" role="status" data-testid="text-navigation-search-empty-mobile">
                  Aucune page ne correspond à « {navigationQuery.trim()} ».
                </p>
              ) : (
                mobileNavGroups.map((group) => (
                  <DrawerGroup
                    key={group.label}
                    label={group.label}
                    links={group.links}
                    subgroups={group.subgroups}
                    icon={group.icon}
                    color={group.color}
                    bg={group.bg}
                    onClose={() => {
                      setMobileOpen(false);
                      setNavigationQuery('');
                    }}
                    isActive={isActive}
                    searchActive={navigationSearchTerms.length > 0}
                  />
                ))
              )}
            </nav>

            {/* Drawer footer */}
            <div className="shrink-0 border-t border-navy-100 p-3 bg-white" suppressHydrationWarning>
              {mounted && user ? (
                <div className="space-y-1">
                  <Link
                    href="/settings"
                    onClick={() => setMobileOpen(false)}
                    className="flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-500 text-navy-600 hover:bg-navy-50 active:bg-navy-100 transition-colors min-h-[48px]"
                  >
                    <User size={16} className="text-navy-400 shrink-0" />
                    Mon profil
                  </Link>
                  <Link
                    href="/notification-hub"
                    onClick={() => setMobileOpen(false)}
                    className="flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-500 text-navy-600 hover:bg-navy-50 active:bg-navy-100 transition-colors min-h-[48px]"
                  >
                    <Bell size={16} className="text-navy-400 shrink-0" />
                    Notifications
                    {unreadCount > 0 && (
                      <span className="ml-auto px-2 py-0.5 rounded-full bg-primary-100 text-primary-700 text-xs font-700">{unreadCount}</span>
                    )}
                  </Link>
                  <button
                    onClick={handleSignOut}
                    className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-600 text-red-600 hover:bg-red-50 active:bg-red-100 transition-colors min-h-[48px]"
                  >
                    <LogOut size={16} className="shrink-0" />
                    Se déconnecter
                  </button>
                </div>
              ) : (
                <Link
                  href="/sign-up-login-screen"
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl gradient-orange text-white text-sm font-600 min-h-[52px] active:opacity-90 transition-opacity shadow-sm"
                >
                  <Shield size={16} />
                  Connexion
                </Link>
              )}
            </div>
          </div>
        </>
      )}

      <GlobalSearchModal isOpen={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  );
}