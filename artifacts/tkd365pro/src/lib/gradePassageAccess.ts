export type GradePassageRoleLabel =
  | 'Fédération'
  | 'Ligue'
  | 'Club'
  | 'Coach'
  | 'Arbitre'
  | 'Maître';

export interface GradePassagePermissions {
  canCreate: boolean;
  canApprove: boolean;
  canReject: boolean;
  canView: boolean;
  canEdit: boolean;
  canRecordResult: boolean;
  approvalLabel: string;
}

export const GRADE_PASSAGE_GUARD_ROLES: Array<'federation' | 'ligue' | 'maitre' | 'club' | 'coach'> = [
  'federation',
  'ligue',
  'maitre',
  'club',
  'coach',
];

const ROLE_LABELS: Record<string, GradePassageRoleLabel> = {
  federation: 'Fédération',
  ligue: 'Ligue',
  club: 'Club',
  coach: 'Coach',
  arbitre: 'Arbitre',
  maitre: 'Maître',
};

const READ_ONLY_PERMISSIONS: GradePassagePermissions = {
  canCreate: false,
  canApprove: false,
  canReject: false,
  canView: true,
  canEdit: false,
  canRecordResult: false,
  approvalLabel: 'Lecture seule',
};

const NO_ACCESS_PERMISSIONS: GradePassagePermissions = {
  ...READ_ONLY_PERMISSIONS,
  canView: false,
  approvalLabel: 'Aucun accès',
};

export function getGradePassageRoleLabel(role: string | null | undefined, isSuperAdmin = false): GradePassageRoleLabel {
  if (isSuperAdmin || role === 'federation') return 'Fédération';
  return ROLE_LABELS[role ?? ''] ?? 'Arbitre';
}

export function isOfficialGradePassageStaff(role: string | null | undefined, isSuperAdmin = false): boolean {
  return isSuperAdmin || role === 'federation' || role === 'ligue' || role === 'maitre';
}

export function canAccessGradePassagePage({
  role,
  isActive,
  clubId,
  isSuperAdmin = false,
}: {
  role: string | null | undefined;
  isActive: boolean;
  clubId: string | null | undefined;
  isSuperAdmin?: boolean;
}): boolean {
  if (!isActive) return false;
  if (isSuperAdmin || role === 'federation' || role === 'ligue' || role === 'maitre') return true;
  return (role === 'club' || role === 'coach') && Boolean(clubId?.trim());
}

export function getGradePassagePermissions(
  role: string | null | undefined,
  isSuperAdmin = false,
): GradePassagePermissions {
  if (isSuperAdmin) {
    return {
      canCreate: true,
      canApprove: true,
      canReject: true,
      canView: true,
      canEdit: true,
      canRecordResult: true,
      approvalLabel: 'Super Administrateur',
    };
  }

  switch (role) {
    case 'federation':
      return {
        canCreate: true,
        canApprove: true,
        canReject: true,
        canView: true,
        canEdit: true,
        canRecordResult: true,
        approvalLabel: 'Validation fédérale',
      };
    case 'ligue':
      return {
        canCreate: true,
        canApprove: true,
        canReject: true,
        canView: true,
        canEdit: true,
        canRecordResult: true,
        approvalLabel: 'Validation ligue',
      };
    case 'maitre':
      return {
        canCreate: true,
        canApprove: true,
        canReject: false,
        canView: true,
        canEdit: true,
        canRecordResult: true,
        approvalLabel: 'Recommandation maître',
      };
    case 'club':
      return {
        ...READ_ONLY_PERMISSIONS,
        canCreate: true,
        approvalLabel: 'Soumission club',
      };
    case 'coach':
      return {
        ...READ_ONLY_PERMISSIONS,
        canCreate: true,
        approvalLabel: 'Proposition coach',
      };
    default:
      return NO_ACCESS_PERMISSIONS;
  }
}
