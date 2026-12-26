export type ValidationQueueSource = 'registration' | 'payment' | 'grade' | 'club_event';
export type ValidationQueuePriority = 'urgent' | 'high' | 'normal';

export interface ValidationQueueAccessProfile {
  role?: string | null;
  clubId?: string | null;
  isActive?: boolean;
  isAdmin?: boolean;
  isSuperAdmin?: boolean;
}

export interface ValidationQueueAccess {
  authorized: boolean;
  clubId: string | null;
  canReadRegistrations: boolean;
  canReadPayments: boolean;
  canReadGrades: boolean;
  canReadClubEvents: boolean;
  canReadCompetitionWorkflow: boolean;
}

export interface RegistrationCheckRow {
  id: string;
  athlete_id: string | null;
  competition_id: string | null;
  discipline: string | null;
  category_name: string | null;
  weight_category: string | null;
  entry_status: string | null;
  admin_approval_status: string | null;
  licence_url: string | null;
  licence_status: string | null;
  medical_cert_url: string | null;
  medical_cert_status: string | null;
  payment_proof_url: string | null;
  payment_proof_status: string | null;
}

export interface GradeCheckRow {
  id: string;
  athlete_id: string | null;
  target_belt: string | null;
  exam_result: string | null;
  approved_at?: string | null;
  rejected_at: string | null;
}

export function getValidationQueueAccess(
  profile: ValidationQueueAccessProfile | null,
): ValidationQueueAccess {
  const noAccess: ValidationQueueAccess = {
    authorized: false,
    clubId: null,
    canReadRegistrations: false,
    canReadPayments: false,
    canReadGrades: false,
    canReadClubEvents: false,
    canReadCompetitionWorkflow: false,
  };
  if (!profile || profile.isActive !== true) return noAccess;

  const isSuperAdmin = profile.isSuperAdmin === true;
  const isStaff =
    isSuperAdmin ||
    profile.isAdmin === true ||
    ['federation', 'ligue', 'maitre'].includes(profile.role ?? '');
  if (isStaff) {
    const canReviewPayments =
      isSuperAdmin ||
      profile.isAdmin === true ||
      ['federation', 'ligue'].includes(profile.role ?? '');
    return {
      authorized: true,
      clubId: null,
      canReadRegistrations: true,
      canReadPayments: canReviewPayments,
      canReadGrades: true,
      canReadClubEvents: isSuperAdmin,
      canReadCompetitionWorkflow: isSuperAdmin || ['federation', 'ligue'].includes(profile.role ?? ''),
    };
  }

  const clubId = profile.clubId?.trim() || null;
  const isClubScope = ['club', 'coach'].includes(profile.role ?? '') && !!clubId;
  if (!isClubScope) return noAccess;

  return {
    authorized: true,
    clubId,
    canReadRegistrations: true,
    canReadPayments: false,
    canReadGrades: true,
    canReadClubEvents: profile.role === 'club',
    canReadCompetitionWorkflow: false,
  };
}

export function getRegistrationReviewIssues(row: RegistrationCheckRow): string[] {
  const issues: string[] = [];
  const documents = [
    { label: 'Licence fédérale', url: row.licence_url, status: row.licence_status },
    { label: 'Certificat médical', url: row.medical_cert_url, status: row.medical_cert_status },
    { label: 'Preuve de paiement', url: row.payment_proof_url, status: row.payment_proof_status },
  ];

  for (const document of documents) {
    if (!document.url || document.status === 'rejected') {
      const adjective = document.status === 'rejected'
        ? document.label === 'Certificat médical' ? 'rejeté' : 'rejetée'
        : document.label === 'Certificat médical' ? 'manquant' : 'manquante';
      issues.push(`${document.label} ${adjective}`);
    } else if (document.status !== 'approved') {
      issues.push(`${document.label} à vérifier`);
    }
  }

  if (
    row.admin_approval_status === 'pending' &&
    ['approved', 'confirmed'].includes((row.entry_status ?? '').toLowerCase())
  ) {
    issues.push('Statut incohérent : entrée approuvée, demande encore en attente');
  } else if (
    row.admin_approval_status === 'approved' &&
    ['pending', 'submitted'].includes((row.entry_status ?? '').toLowerCase())
  ) {
    issues.push('Statut incohérent : approbation acquise, entrée encore en attente');
  }
  return issues;
}

export function findDuplicateRegistrationIds<T extends RegistrationCheckRow>(rows: T[]): Set<string> {
  const groups = new Map<string, string[]>();
  for (const row of rows) {
    if (!row.athlete_id || !row.competition_id) continue;
    const category = row.category_name || row.weight_category || '';
    const key = [
      row.athlete_id,
      row.competition_id,
      (row.discipline ?? '').trim().toLowerCase(),
      category.trim().toLowerCase(),
    ].join('|');
    groups.set(key, [...(groups.get(key) ?? []), row.id]);
  }

  return new Set([...groups.values()].filter((ids) => ids.length > 1).flat());
}

export function findDuplicateGradeIds<T extends GradeCheckRow>(rows: T[]): Set<string> {
  const groups = new Map<string, string[]>();
  for (const row of rows) {
    if (!row.athlete_id || !row.target_belt || row.rejected_at) continue;
    const key = `${row.athlete_id}|${row.target_belt}`;
    groups.set(key, [...(groups.get(key) ?? []), row.id]);
  }
  return new Set([...groups.values()].filter((ids) => ids.length > 1).flat());
}

export function getQueuePriority(createdAt: string | null, now = Date.now()): ValidationQueuePriority {
  if (!createdAt) return 'normal';
  const created = new Date(createdAt).getTime();
  if (Number.isNaN(created)) return 'normal';
  const ageInDays = Math.max(0, now - created) / (24 * 60 * 60 * 1000);
  if (ageInDays >= 7) return 'urgent';
  if (ageInDays >= 3) return 'high';
  return 'normal';
}
