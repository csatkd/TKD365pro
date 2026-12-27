/**
 * Centralized role-based permissions for TKD365 pro.
 *
 * Roles: super_admin (isSuperAdmin flag), federation, ligue, club, coach, arbitre, maitre, athlete
 * Spectator = unauthenticated user (null role)
 */

import type { FederationRole } from '@/contexts/AuthContext';
import { isScoreEntryPath } from './routeAccess';

export type AppRole = FederationRole | 'super_admin' | 'spectator';

// ─── Feature Flags ────────────────────────────────────────────────────────────

export interface FeaturePermissions {
  // Navigation groups
  canAccessAdminGroup: boolean;
  canAccessStaffMetrics: boolean;
  canAccessFederationDocs: boolean;
  canAccessFinance: boolean;
  canAccessAuditLogs: boolean;
  canAccessUserManagement: boolean;
  canAccessCompetitionAdmin: boolean;
  canAccessAthleteManagement: boolean;
  canAccessClubManagement: boolean;
  canAccessCoachFeatures: boolean;
  canAccessAthleteFeatures: boolean;
  canAccessRefereeFeatures: boolean;
  canAccessExports: boolean;
  canAccessLiveStream: boolean;
  canAccessPublicPages: boolean;

  // Actions
  canApproveAthletes: boolean;
  canCreateCompetitions: boolean;
  canEditCompetitions: boolean;
  canDeleteRecords: boolean;
  canExportData: boolean;
  canManageRoles: boolean;
  canManageStaff: boolean;
  canManageClubs: boolean;
  canViewAuditLog: boolean;
  canSendMessages: boolean;
  canScoreMatches: boolean;
  canRegisterForCompetitions: boolean;
  canViewOwnProfileOnly: boolean;
  canManageBelts: boolean;
  canViewFinancials: boolean;
  canManageFormations: boolean;

  // Data column visibility
  showAthleteContactInfo: boolean;
  showAthleteApprovalStatus: boolean;
  showAthleteClubDetails: boolean;
  showFinancialColumns: boolean;
  showAuditColumns: boolean;
  showStaffColumns: boolean;
  showInternalNotes: boolean;
  showRankingPoints: boolean;
  showMedicalInfo: boolean;
}

// ─── Permission Matrix ────────────────────────────────────────────────────────

const SUPER_ADMIN_PERMISSIONS: FeaturePermissions = {
  canAccessAdminGroup: true, canAccessStaffMetrics: true, canAccessFederationDocs: true,
  canAccessFinance: true, canAccessAuditLogs: true, canAccessUserManagement: true,
  canAccessCompetitionAdmin: true, canAccessAthleteManagement: true, canAccessClubManagement: true,
  canAccessCoachFeatures: true, canAccessAthleteFeatures: true, canAccessRefereeFeatures: true,
  canAccessExports: true, canAccessLiveStream: true, canAccessPublicPages: true,
  canApproveAthletes: true, canCreateCompetitions: true, canEditCompetitions: true,
  canDeleteRecords: true, canExportData: true, canManageRoles: true, canManageStaff: true,
  canManageClubs: true, canViewAuditLog: true, canSendMessages: true, canScoreMatches: true,
  canRegisterForCompetitions: true, canViewOwnProfileOnly: false, canManageBelts: true,
  canViewFinancials: true, canManageFormations: true,
  showAthleteContactInfo: true, showAthleteApprovalStatus: true, showAthleteClubDetails: true,
  showFinancialColumns: true, showAuditColumns: true, showStaffColumns: true,
  showInternalNotes: true, showRankingPoints: true, showMedicalInfo: true,
};

const FEDERATION_PERMISSIONS: FeaturePermissions = {
  canAccessAdminGroup: true, canAccessStaffMetrics: true, canAccessFederationDocs: true,
  canAccessFinance: true, canAccessAuditLogs: true, canAccessUserManagement: true,
  canAccessCompetitionAdmin: true, canAccessAthleteManagement: true, canAccessClubManagement: true,
  canAccessCoachFeatures: true, canAccessAthleteFeatures: true, canAccessRefereeFeatures: true,
  canAccessExports: true, canAccessLiveStream: true, canAccessPublicPages: true,
  canApproveAthletes: true, canCreateCompetitions: true, canEditCompetitions: true,
  canDeleteRecords: false, canExportData: true, canManageRoles: false, canManageStaff: true,
  canManageClubs: true, canViewAuditLog: true, canSendMessages: true, canScoreMatches: false,
  canRegisterForCompetitions: true, canViewOwnProfileOnly: false, canManageBelts: true,
  canViewFinancials: true, canManageFormations: true,
  showAthleteContactInfo: true, showAthleteApprovalStatus: true, showAthleteClubDetails: true,
  showFinancialColumns: true, showAuditColumns: true, showStaffColumns: true,
  showInternalNotes: true, showRankingPoints: true, showMedicalInfo: false,
};

const LIGUE_PERMISSIONS: FeaturePermissions = {
  canAccessAdminGroup: true, canAccessStaffMetrics: true, canAccessFederationDocs: true,
  canAccessFinance: true, canAccessAuditLogs: false, canAccessUserManagement: false,
  canAccessCompetitionAdmin: true, canAccessAthleteManagement: true, canAccessClubManagement: true,
  canAccessCoachFeatures: true, canAccessAthleteFeatures: true, canAccessRefereeFeatures: true,
  canAccessExports: true, canAccessLiveStream: true, canAccessPublicPages: true,
  canApproveAthletes: true, canCreateCompetitions: true, canEditCompetitions: true,
  canDeleteRecords: false, canExportData: true, canManageRoles: false, canManageStaff: false,
  canManageClubs: true, canViewAuditLog: false, canSendMessages: true, canScoreMatches: false,
  canRegisterForCompetitions: true, canViewOwnProfileOnly: false, canManageBelts: true,
  canViewFinancials: true, canManageFormations: true,
  showAthleteContactInfo: true, showAthleteApprovalStatus: true, showAthleteClubDetails: true,
  showFinancialColumns: true, showAuditColumns: false, showStaffColumns: false,
  showInternalNotes: false, showRankingPoints: true, showMedicalInfo: false,
};

const CLUB_PERMISSIONS: FeaturePermissions = {
  canAccessAdminGroup: false, canAccessStaffMetrics: false, canAccessFederationDocs: false,
  canAccessFinance: true, canAccessAuditLogs: false, canAccessUserManagement: false,
  canAccessCompetitionAdmin: false, canAccessAthleteManagement: true, canAccessClubManagement: true,
  canAccessCoachFeatures: false, canAccessAthleteFeatures: true, canAccessRefereeFeatures: false,
  canAccessExports: false, canAccessLiveStream: true, canAccessPublicPages: true,
  canApproveAthletes: false, canCreateCompetitions: false, canEditCompetitions: false,
  canDeleteRecords: false, canExportData: false, canManageRoles: false, canManageStaff: false,
  canManageClubs: true, canViewAuditLog: false, canSendMessages: true, canScoreMatches: false,
  canRegisterForCompetitions: true, canViewOwnProfileOnly: false, canManageBelts: false,
  canViewFinancials: true, canManageFormations: false,
  showAthleteContactInfo: true, showAthleteApprovalStatus: false, showAthleteClubDetails: true,
  showFinancialColumns: true, showAuditColumns: false, showStaffColumns: false,
  showInternalNotes: false, showRankingPoints: true, showMedicalInfo: false,
};

const COACH_PERMISSIONS: FeaturePermissions = {
  canAccessAdminGroup: false, canAccessStaffMetrics: false, canAccessFederationDocs: false,
  canAccessFinance: false, canAccessAuditLogs: false, canAccessUserManagement: false,
  canAccessCompetitionAdmin: false, canAccessAthleteManagement: true, canAccessClubManagement: false,
  canAccessCoachFeatures: true, canAccessAthleteFeatures: true, canAccessRefereeFeatures: false,
  canAccessExports: false, canAccessLiveStream: true, canAccessPublicPages: true,
  canApproveAthletes: false, canCreateCompetitions: false, canEditCompetitions: false,
  canDeleteRecords: false, canExportData: false, canManageRoles: false, canManageStaff: false,
  canManageClubs: false, canViewAuditLog: false, canSendMessages: true, canScoreMatches: false,
  canRegisterForCompetitions: true, canViewOwnProfileOnly: false, canManageBelts: false,
  canViewFinancials: false, canManageFormations: false,
  showAthleteContactInfo: true, showAthleteApprovalStatus: false, showAthleteClubDetails: true,
  showFinancialColumns: false, showAuditColumns: false, showStaffColumns: false,
  showInternalNotes: false, showRankingPoints: true, showMedicalInfo: false,
};

const ARBITRE_PERMISSIONS: FeaturePermissions = {
  canAccessAdminGroup: false, canAccessStaffMetrics: false, canAccessFederationDocs: false,
  canAccessFinance: false, canAccessAuditLogs: false, canAccessUserManagement: false,
  canAccessCompetitionAdmin: false, canAccessAthleteManagement: false, canAccessClubManagement: false,
  canAccessCoachFeatures: false, canAccessAthleteFeatures: false, canAccessRefereeFeatures: true,
  canAccessExports: false, canAccessLiveStream: true, canAccessPublicPages: true,
  canApproveAthletes: false, canCreateCompetitions: false, canEditCompetitions: false,
  canDeleteRecords: false, canExportData: false, canManageRoles: false, canManageStaff: false,
  canManageClubs: false, canViewAuditLog: false, canSendMessages: true, canScoreMatches: true,
  canRegisterForCompetitions: false, canViewOwnProfileOnly: true, canManageBelts: false,
  canViewFinancials: false, canManageFormations: false,
  showAthleteContactInfo: false, showAthleteApprovalStatus: false, showAthleteClubDetails: true,
  showFinancialColumns: false, showAuditColumns: false, showStaffColumns: false,
  showInternalNotes: false, showRankingPoints: true, showMedicalInfo: false,
};

const MAITRE_PERMISSIONS: FeaturePermissions = {
  canAccessAdminGroup: false, canAccessStaffMetrics: false, canAccessFederationDocs: false,
  canAccessFinance: false, canAccessAuditLogs: false, canAccessUserManagement: false,
  canAccessCompetitionAdmin: false, canAccessAthleteManagement: true, canAccessClubManagement: false,
  canAccessCoachFeatures: true, canAccessAthleteFeatures: true, canAccessRefereeFeatures: false,
  canAccessExports: false, canAccessLiveStream: true, canAccessPublicPages: true,
  canApproveAthletes: false, canCreateCompetitions: false, canEditCompetitions: false,
  canDeleteRecords: false, canExportData: false, canManageRoles: false, canManageStaff: false,
  canManageClubs: false, canViewAuditLog: false, canSendMessages: true, canScoreMatches: false,
  canRegisterForCompetitions: false, canViewOwnProfileOnly: false, canManageBelts: true,
  canViewFinancials: false, canManageFormations: true,
  showAthleteContactInfo: true, showAthleteApprovalStatus: false, showAthleteClubDetails: true,
  showFinancialColumns: false, showAuditColumns: false, showStaffColumns: false,
  showInternalNotes: false, showRankingPoints: true, showMedicalInfo: false,
};

const ATHLETE_PERMISSIONS: FeaturePermissions = {
  canAccessAdminGroup: false, canAccessStaffMetrics: false, canAccessFederationDocs: false,
  canAccessFinance: false, canAccessAuditLogs: false, canAccessUserManagement: false,
  canAccessCompetitionAdmin: false, canAccessAthleteManagement: false, canAccessClubManagement: false,
  canAccessCoachFeatures: false, canAccessAthleteFeatures: true, canAccessRefereeFeatures: false,
  canAccessExports: false, canAccessLiveStream: true, canAccessPublicPages: true,
  canApproveAthletes: false, canCreateCompetitions: false, canEditCompetitions: false,
  canDeleteRecords: false, canExportData: false, canManageRoles: false, canManageStaff: false,
  canManageClubs: false, canViewAuditLog: false, canSendMessages: true, canScoreMatches: false,
  canRegisterForCompetitions: true, canViewOwnProfileOnly: true, canManageBelts: false,
  canViewFinancials: false, canManageFormations: false,
  showAthleteContactInfo: false, showAthleteApprovalStatus: false, showAthleteClubDetails: true,
  showFinancialColumns: false, showAuditColumns: false, showStaffColumns: false,
  showInternalNotes: false, showRankingPoints: true, showMedicalInfo: false,
};

const SPECTATOR_PERMISSIONS: FeaturePermissions = {
  canAccessAdminGroup: false, canAccessStaffMetrics: false, canAccessFederationDocs: false,
  canAccessFinance: false, canAccessAuditLogs: false, canAccessUserManagement: false,
  canAccessCompetitionAdmin: false, canAccessAthleteManagement: false, canAccessClubManagement: false,
  canAccessCoachFeatures: false, canAccessAthleteFeatures: false, canAccessRefereeFeatures: false,
  canAccessExports: false, canAccessLiveStream: true, canAccessPublicPages: true,
  canApproveAthletes: false, canCreateCompetitions: false, canEditCompetitions: false,
  canDeleteRecords: false, canExportData: false, canManageRoles: false, canManageStaff: false,
  canManageClubs: false, canViewAuditLog: false, canSendMessages: false, canScoreMatches: false,
  canRegisterForCompetitions: false, canViewOwnProfileOnly: false, canManageBelts: false,
  canViewFinancials: false, canManageFormations: false,
  showAthleteContactInfo: false, showAthleteApprovalStatus: false, showAthleteClubDetails: false,
  showFinancialColumns: false, showAuditColumns: false, showStaffColumns: false,
  showInternalNotes: false, showRankingPoints: true, showMedicalInfo: false,
};

const INDEPENDENT_ORGANIZER_PERMISSIONS: FeaturePermissions = {
  ...SPECTATOR_PERMISSIONS,
  canViewOwnProfileOnly: true,
};

const PERMISSION_MAP: Record<AppRole, FeaturePermissions> = {
  super_admin: SUPER_ADMIN_PERMISSIONS,
  federation: FEDERATION_PERMISSIONS,
  ligue: LIGUE_PERMISSIONS,
  club: CLUB_PERMISSIONS,
  coach: COACH_PERMISSIONS,
  arbitre: ARBITRE_PERMISSIONS,
  maitre: MAITRE_PERMISSIONS,
  athlete: ATHLETE_PERMISSIONS,
  organisateur: INDEPENDENT_ORGANIZER_PERMISSIONS,
  spectator: SPECTATOR_PERMISSIONS,
};

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Returns the permission set for a given role.
 * Pass isSuperAdmin=true to get full super-admin permissions regardless of role.
 */
export function getPermissions(
  role: FederationRole | null | undefined,
  isSuperAdmin: boolean = false
): FeaturePermissions {
  if (isSuperAdmin) return PERMISSION_MAP['super_admin'];
  if (!role) return PERMISSION_MAP['spectator'];
  return PERMISSION_MAP[role] ?? PERMISSION_MAP['spectator'];
}

/**
 * Check a single permission for a role.
 */
export function can(
  permission: keyof FeaturePermissions,
  role: FederationRole | null | undefined,
  isSuperAdmin: boolean = false
): boolean {
  return getPermissions(role, isSuperAdmin)[permission] as boolean;
}

// ─── Role Display Helpers ─────────────────────────────────────────────────────

export const ROLE_LABELS: Record<AppRole, string> = {
  super_admin: 'Super Administrateur',
  federation: 'Fédération',
  ligue: 'Ligue',
  club: 'Club',
  coach: 'Coach',
  arbitre: 'Arbitre',
  maitre: 'Maître',
  athlete: 'Athlète',
  organisateur: 'Organisateur indépendant',
  spectator: 'Spectateur',
};

export const ROLE_BADGE_COLORS: Record<AppRole, { bg: string; text: string; border: string }> = {
  super_admin: { bg: 'bg-red-50',     text: 'text-red-700',     border: 'border-red-200' },
  federation:  { bg: 'bg-primary-50', text: 'text-primary-700', border: 'border-primary-200' },
  ligue:       { bg: 'bg-blue-50',    text: 'text-blue-700',    border: 'border-blue-200' },
  club:        { bg: 'bg-teal-50',    text: 'text-teal-700',    border: 'border-teal-200' },
  coach:       { bg: 'bg-purple-50',  text: 'text-purple-700',  border: 'border-purple-200' },
  arbitre:     { bg: 'bg-amber-50',   text: 'text-amber-700',   border: 'border-amber-200' },
  maitre:      { bg: 'bg-rose-50',    text: 'text-rose-700',    border: 'border-rose-200' },
  athlete:     { bg: 'bg-green-50',   text: 'text-green-700',   border: 'border-green-200' },
  organisateur:{ bg: 'bg-amber-50',   text: 'text-amber-800',   border: 'border-amber-200' },
  spectator:   { bg: 'bg-slate-50',   text: 'text-slate-600',   border: 'border-slate-200' },
};

/**
 * Returns the effective AppRole string for display/permission lookup.
 */
export function getEffectiveRole(
  role: FederationRole | null | undefined,
  isSuperAdmin: boolean
): AppRole {
  if (isSuperAdmin) return 'super_admin';
  if (!role) return 'spectator';
  return role as AppRole;
}

// ─── Module-Specific Access Rules ────────────────────────────────────────────
//
// These interfaces and helpers enforce fine-grained, context-dependent access
// beyond the flat FeaturePermissions matrix.  They are evaluated at runtime
// with the actual resource identifiers (tatami, athlete list, club id) so that
// the same role can have different visibility depending on the data being
// accessed.

// ── Arbiter (arbitre) ────────────────────────────────────────────────────────

/**
 * Describes the scoring scope that is granted to an arbiter for a given
 * competition day.  An arbiter may only read/write scores for the tatami(s)
 * they have been officially assigned to.
 */
export interface ArbiterScopeContext {
  /** Tatami numbers the arbiter is assigned to for the current competition. */
  assignedTatamiNumbers: number[];
  /** Competition id the assignment belongs to. */
  competitionId: string;
}

/**
 * Scoring actions an arbiter is allowed to perform, derived from their scope.
 */
export interface ArbiterModulePermissions {
  /** Can read match scores on the assigned tatami(s). */
  canReadTatamiScores: boolean;
  /** Can submit / update scores on the assigned tatami(s). */
  canSubmitTatamiScores: boolean;
  /** Can view the full schedule for the assigned tatami(s). */
  canViewTatamiSchedule: boolean;
  /** Can view scores on tatami(s) they are NOT assigned to (read-only overview). */
  canViewOtherTatamiScores: boolean;
  /** Can manage (create/edit/delete) scores on any tatami — reserved for super-admins. */
  canManageAllTatamiScores: boolean;
}

/**
 * Evaluates arbiter module permissions for a specific tatami resource.
 *
 * @param role           - The user's federation role.
 * @param isSuperAdmin   - Whether the user has super-admin privileges.
 * @param scope          - The arbiter's assignment context (may be null if not assigned).
 * @param targetTatami   - The tatami number of the resource being accessed.
 */
export function getArbiterModulePermissions(
  role: FederationRole | null | undefined,
  isSuperAdmin: boolean,
  scope: ArbiterScopeContext | null,
  targetTatami: number | null = null
): ArbiterModulePermissions {
  // Super-admins can write; federation/league staff retain read and scheduling access.
  if (isSuperAdmin || role === 'federation' || role === 'ligue') {
    return {
      canReadTatamiScores: true,
      canSubmitTatamiScores: isSuperAdmin,
      canViewTatamiSchedule: true,
      canViewOtherTatamiScores: true,
      canManageAllTatamiScores: isSuperAdmin,
    };
  }

  if (role !== 'arbitre') {
    return {
      canReadTatamiScores: false,
      canSubmitTatamiScores: false,
      canViewTatamiSchedule: false,
      canViewOtherTatamiScores: false,
      canManageAllTatamiScores: false,
    };
  }

  // Arbitre: access is limited to assigned tatami(s).
  const isAssignedToTarget =
    scope !== null &&
    targetTatami !== null &&
    scope.assignedTatamiNumbers.includes(targetTatami);

  const hasAnyAssignment = scope !== null && scope.assignedTatamiNumbers.length > 0;

  return {
    canReadTatamiScores: isAssignedToTarget,
    canSubmitTatamiScores: isAssignedToTarget,
    canViewTatamiSchedule: hasAnyAssignment,
    // Arbitres may view other tatami scores in read-only mode (e.g. live overview)
    // but only during an active competition they are assigned to.
    canViewOtherTatamiScores: hasAnyAssignment && !isAssignedToTarget,
    canManageAllTatamiScores: false,
  };
}

/**
 * Quick guard: returns true only when the arbiter is allowed to score on the
 * given tatami.  Use this for row-level / button-level guards in scoring UIs.
 */
export function arbiterCanScoreTatami(
  role: FederationRole | null | undefined,
  isSuperAdmin: boolean,
  scope: ArbiterScopeContext | null,
  targetTatami: number
): boolean {
  return getArbiterModulePermissions(role, isSuperAdmin, scope, targetTatami)
    .canSubmitTatamiScores;
}

// ── Coach ─────────────────────────────────────────────────────────────────────

/**
 * The set of athlete ids (or athlete user_profile ids) that a coach is
 * responsible for.  Populated from the `coach_athlete_assignments` table or
 * equivalent.
 */
export interface CoachScopeContext {
  /** IDs of athletes directly coached by this coach. */
  athleteIds: string[];
  /** Optional: club id the coach belongs to (for club-level filtering). */
  clubId?: string;
}

/**
 * Matchup / competition access permissions for a coach, scoped to their
 * athlete roster.
 */
export interface CoachModulePermissions {
  /** Can view matchup details (bracket position, opponent, tatami, time). */
  canViewAthleteMatchups: boolean;
  /** Can view match scores for their athletes. */
  canViewAthleteScores: boolean;
  /** Can view matchups / scores for athletes outside their roster. */
  canViewOtherAthletesMatchups: boolean;
  /** Can submit or edit any score (never true for a plain coach). */
  canSubmitScores: boolean;
  /** Can export their athletes' competition results. */
  canExportAthleteResults: boolean;
  /** Can register their athletes for competitions. */
  canRegisterAthletes: boolean;
}

/**
 * Evaluates coach module permissions for a specific athlete resource.
 *
 * @param role          - The user's federation role.
 * @param isSuperAdmin  - Whether the user has super-admin privileges.
 * @param scope         - The coach's athlete roster context.
 * @param targetAthleteId - The athlete id of the resource being accessed.
 */
export function getCoachModulePermissions(
  role: FederationRole | null | undefined,
  isSuperAdmin: boolean,
  scope: CoachScopeContext | null,
  targetAthleteId: string | null = null
): CoachModulePermissions {
  // Super-admin and federation/ligue have full visibility.
  if (isSuperAdmin || role === 'federation' || role === 'ligue') {
    return {
      canViewAthleteMatchups: true,
      canViewAthleteScores: true,
      canViewOtherAthletesMatchups: true,
      canSubmitScores: false,
      canExportAthleteResults: true,
      canRegisterAthletes: true,
    };
  }

  if (role !== 'coach' && role !== 'maitre') {
    return {
      canViewAthleteMatchups: false,
      canViewAthleteScores: false,
      canViewOtherAthletesMatchups: false,
      canSubmitScores: false,
      canExportAthleteResults: false,
      canRegisterAthletes: false,
    };
  }

  // Coach / Maître: access restricted to their own athletes.
  const isOwnAthlete =
    scope !== null &&
    targetAthleteId !== null &&
    scope.athleteIds.includes(targetAthleteId);

  const hasRoster = scope !== null && scope.athleteIds.length > 0;

  return {
    canViewAthleteMatchups: isOwnAthlete,
    canViewAthleteScores: isOwnAthlete,
    // Coaches may not browse other athletes' matchup details.
    canViewOtherAthletesMatchups: false,
    canSubmitScores: false,
    canExportAthleteResults: isOwnAthlete,
    canRegisterAthletes: hasRoster,
  };
}

/**
 * Quick guard: returns true only when the coach is allowed to view the
 * matchup for the given athlete.
 */
export function coachCanViewMatchup(
  role: FederationRole | null | undefined,
  isSuperAdmin: boolean,
  scope: CoachScopeContext | null,
  targetAthleteId: string
): boolean {
  return getCoachModulePermissions(role, isSuperAdmin, scope, targetAthleteId)
    .canViewAthleteMatchups;
}

// ── Club Manager (club) ───────────────────────────────────────────────────────

/**
 * The club context that scopes a club manager's data access.
 */
export interface ClubManagerScopeContext {
  /** The club id this manager administers. */
  managedClubId: string;
}

/**
 * Data access permissions for a club manager, scoped to their own club.
 */
export interface ClubManagerModulePermissions {
  /** Can view athlete profiles belonging to their club. */
  canViewClubAthletes: boolean;
  /** Can edit athlete profiles belonging to their club. */
  canEditClubAthletes: boolean;
  /** Can view financial records (invoices, payments) for their club. */
  canViewClubFinancials: boolean;
  /** Can manage competition registrations for their club. */
  canManageClubRegistrations: boolean;
  /** Can view documents scoped to their club. */
  canViewClubDocuments: boolean;
  /** Can upload / manage documents for their club. */
  canManageClubDocuments: boolean;
  /** Can view data belonging to other clubs. */
  canViewOtherClubData: boolean;
  /** Can export data for their club. */
  canExportClubData: boolean;
}

/**
 * Evaluates club manager module permissions for a specific club resource.
 *
 * @param role          - The user's federation role.
 * @param isSuperAdmin  - Whether the user has super-admin privileges.
 * @param scope         - The club manager's club context.
 * @param targetClubId  - The club id of the resource being accessed.
 */
export function getClubManagerModulePermissions(
  role: FederationRole | null | undefined,
  isSuperAdmin: boolean,
  scope: ClubManagerScopeContext | null,
  targetClubId: string | null = null
): ClubManagerModulePermissions {
  // Super-admin and federation/ligue have cross-club visibility.
  if (isSuperAdmin || role === 'federation' || role === 'ligue') {
    return {
      canViewClubAthletes: true,
      canEditClubAthletes: true,
      canViewClubFinancials: true,
      canManageClubRegistrations: true,
      canViewClubDocuments: true,
      canManageClubDocuments: true,
      canViewOtherClubData: true,
      canExportClubData: true,
    };
  }

  if (role !== 'club') {
    return {
      canViewClubAthletes: false,
      canEditClubAthletes: false,
      canViewClubFinancials: false,
      canManageClubRegistrations: false,
      canViewClubDocuments: false,
      canManageClubDocuments: false,
      canViewOtherClubData: false,
      canExportClubData: false,
    };
  }

  // Club manager: access restricted to their own club.
  const isOwnClub =
    scope !== null &&
    targetClubId !== null &&
    scope.managedClubId === targetClubId;

  return {
    canViewClubAthletes: isOwnClub,
    canEditClubAthletes: isOwnClub,
    canViewClubFinancials: isOwnClub,
    canManageClubRegistrations: isOwnClub,
    canViewClubDocuments: isOwnClub,
    canManageClubDocuments: isOwnClub,
    // Club managers must never see data from other clubs.
    canViewOtherClubData: false,
    canExportClubData: isOwnClub,
  };
}

/**
 * Quick guard: returns true only when the club manager is allowed to access
 * data for the given club id.
 */
export function clubManagerCanAccessClub(
  role: FederationRole | null | undefined,
  isSuperAdmin: boolean,
  scope: ClubManagerScopeContext | null,
  targetClubId: string
): boolean {
  return getClubManagerModulePermissions(role, isSuperAdmin, scope, targetClubId)
    .canViewClubAthletes;
}

// ── Unified Module Access Resolver ────────────────────────────────────────────

/**
 * Aggregated context passed to the unified resolver.  Only the fields relevant
 * to the user's role need to be populated.
 */
export interface ModuleAccessContext {
  arbiterScope?: ArbiterScopeContext | null;
  coachScope?: CoachScopeContext | null;
  clubManagerScope?: ClubManagerScopeContext | null;
  /** Tatami number being accessed (for arbiter checks). */
  targetTatami?: number | null;
  /** Athlete id being accessed (for coach checks). */
  targetAthleteId?: string | null;
  /** Club id being accessed (for club manager checks). */
  targetClubId?: string | null;
}

/**
 * Returns all module-specific permissions for a user in a single call.
 * Useful for components that need to evaluate multiple scopes at once.
 */
export function getModulePermissions(
  role: FederationRole | null | undefined,
  isSuperAdmin: boolean,
  ctx: ModuleAccessContext
): {
  arbiter: ArbiterModulePermissions;
  coach: CoachModulePermissions;
  clubManager: ClubManagerModulePermissions;
} {
  return {
    arbiter: getArbiterModulePermissions(
      role,
      isSuperAdmin,
      ctx.arbiterScope ?? null,
      ctx.targetTatami ?? null
    ),
    coach: getCoachModulePermissions(
      role,
      isSuperAdmin,
      ctx.coachScope ?? null,
      ctx.targetAthleteId ?? null
    ),
    clubManager: getClubManagerModulePermissions(
      role,
      isSuperAdmin,
      ctx.clubManagerScope ?? null,
      ctx.targetClubId ?? null
    ),
  };
}

// ── Role-Based Route Access ───────────────────────────────────────────────────

/**
 * Route prefixes accessible by each restricted role.
 * Staff roles (federation, ligue, maitre, arbitre, club, super_admin) have
 * unrestricted access and are NOT listed here.
 *
 * coach  → athlete pool + match/competition views
 * athlete → own profile + results/competition views
 */
export const COACH_ALLOWED_ROUTES: string[] = [
  '/coach-athlete-pool',
  '/coach-athlete-results',
  '/coach-athlete-matching',
  '/coach-competition-hub',
  '/coach-club-admin',
  '/coach-club-registrations',
  '/coach-dashboard',
  '/coach-dedicated-portal',
  '/coach-live-matchups',
  '/coach-portal',
  '/coach-score-dispute-review',
  '/coach-screen',
  '/coach-team-dashboard',
  '/coach-workspace',
  '/live-matches',
  '/live-match-countdown',
  '/live-match-dashboard',
  '/live-bracket-view',
  '/live-competition-results',
  '/live-results',
  '/live-leaderboard',
  '/match-results',
  '/match-outcomes',
  '/competition-results',
  '/competition-outcomes',
  '/competition-interactive-calendar',
  '/competition-scoreboard',
  '/competition-stream',
  '/results-rankings',
  '/rankings-leaderboards',
  '/federation-rankings',
  '/scoreboard',
  '/athlete-competition-hub',
  '/athlete-competition-portal',
  '/athlete-competition-dashboard',
  '/athlete-competition-results',
  '/athlete-analytics',
  '/athlete-notifications',
  '/athlete-profiles',
  '/athlete-my-profile',
  '/athlete-personal-dashboard',
  '/athlete-stats',
  '/athlete-career-stats',
  '/athlete-individual-record',
  '/athlete-performance-history',
  '/athlete-comprehensive-profile',
  '/athlete-coach-live-scores',
  '/notifications',
  '/alert-preferences',
  '/notification-feed',
  '/notification-hub',
  '/notification-inbox',
  '/central-notification-inbox',
  '/unified-inbox',
  '/messaging',
  '/messagerie',
  '/personal-account',
  '/account-settings',
  '/account-profile',
  '/personal-profile',
  '/user-profile',
  '/settings',
];

export const ATHLETE_ALLOWED_ROUTES: string[] = [
  '/athlete-dashboard',
  '/athlete-my-profile',
  '/athlete-personal-dashboard',
  '/athlete-private-dashboard',
  '/athlete-portal',
  '/athlete-portal-dashboard',
  '/athlete-self-service',
  '/athlete-stats',
  '/athlete-career-stats',
  '/athlete-individual-record',
  '/athlete-performance-history',
  '/athlete-comprehensive-profile',
  '/athlete-competition-hub',
  '/athlete-competition-portal',
  '/athlete-competition-dashboard',
  '/athlete-competition-results',
  '/athlete-competition-registration-form',
  '/athlete-competition-self-registration',
  '/athlete-competition-search-register',
  '/athlete-competition-browser',
  '/athlete-registration',
  '/athlete-registration-portal',
  '/athlete-registration-profile',
  '/athlete-application-status',
  '/athlete-analytics',
  '/athlete-notifications',
  '/athlete-license-renewal',
  '/competition-results',
  '/competition-outcomes',
  '/competition-interactive-calendar',
  '/competition-scoreboard',
  '/competition-stream',
  '/competition-enrollment',
  '/competition-entry',
  '/competition-registration-hub',
  '/competition-registration-submission',
  '/results-rankings',
  '/rankings-leaderboards',
  '/federation-rankings',
  '/live-results',
  '/live-leaderboard',
  '/live-bracket-view',
  '/live-competition-results',
  '/live-matches',
  '/live-match-countdown',
  '/match-results',
  '/match-outcomes',
  '/scoreboard',
  '/notifications',
  '/alert-preferences',
  '/notification-feed',
  '/notification-hub',
  '/notification-inbox',
  '/central-notification-inbox',
  '/unified-inbox',
  '/messaging',
  '/messagerie',
  '/personal-account',
  '/account-settings',
  '/account-profile',
  '/personal-profile',
  '/user-profile',
  '/settings',
  '/belt-progression',
  '/passage-grades',
  '/grades',
  '/payment-invoices',
  '/member-invoices',
  '/frais-participation',
  '/event-checkout',
  '/events',
  '/event-checkin',
];

/**
 * Returns the default dashboard path for a given role.
 * Used by guard hooks and middleware to redirect unauthorized users.
 */
export function getRoleDefaultDashboard(
  role: FederationRole | null | undefined,
  isSuperAdmin: boolean = false
): string {
  if (isSuperAdmin) return '/super-admin-hub';
  switch (role) {
    case 'federation': case'ligue':
      return '/federation-admin-dashboard';
    case 'club':
      return '/club-dashboard';
    case 'coach': case'maitre':
      return '/coach-dashboard';
    case 'arbitre':
      return '/referee-dashboard';
    case 'athlete':
      return '/athlete-dashboard';
    case 'organisateur':
      return '/home-dashboard';
    default:
      return '/home-dashboard';
  }
}

/**
 * Returns true if the given pathname is accessible by the role.
 * Dedicated score screens are restricted; other staff routes keep existing behavior.
 * This role-only helper does not verify profile activation; routeAccess does.
 */
export function isRouteAllowedForRole(
  pathname: string,
  role: FederationRole | null | undefined,
  isSuperAdmin: boolean = false
): boolean {
  if (isSuperAdmin) return true;
  if (isScoreEntryPath(pathname)) return role === 'arbitre';
  if (!role) return false;

  // Staff roles: full access
  if (['federation', 'ligue', 'maitre', 'arbitre', 'club'].includes(role)) return true;

  // Always allow shared/common routes
  const sharedPrefixes = [
    '/home-dashboard',
    '/notifications',
    '/alert-preferences',
    '/notification-feed',
    '/notification-hub',
    '/notification-inbox',
    '/central-notification-inbox',
    '/unified-inbox',
    '/messaging',
    '/messagerie',
    '/personal-account',
    '/account-settings',
    '/account-profile',
    '/personal-profile',
    '/user-profile',
    '/settings',
  ];
  if (sharedPrefixes.some((p) => pathname.startsWith(p))) return true;

  if (role === 'coach') {
    return COACH_ALLOWED_ROUTES.some((p) => pathname.startsWith(p));
  }

  if (role === 'athlete') {
    return ATHLETE_ALLOWED_ROUTES.some((p) => pathname.startsWith(p));
  }

  return false;
}
