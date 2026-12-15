// ─── TKD Platform — Shared Validation Library ─────────────────────────────────

export interface ValidationError {
  field: string;
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

function err(field: string, message: string): ValidationError {
  return { field, message };
}

// ─── Generic helpers ──────────────────────────────────────────────────────────

export function required(value: unknown, label: string): ValidationError | null {
  if (value === null || value === undefined || String(value).trim() === '') {
    return err('', `${label} est obligatoire`);
  }
  return null;
}

export function minLength(value: string, min: number, label: string): ValidationError | null {
  if (value && value.trim().length < min) {
    return err('', `${label} doit contenir au moins ${min} caractères`);
  }
  return null;
}

export function maxLength(value: string, max: number, label: string): ValidationError | null {
  if (value && value.trim().length > max) {
    return err('', `${label} ne peut pas dépasser ${max} caractères`);
  }
  return null;
}

export function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function isPositiveInt(value: unknown): boolean {
  const n = Number(value);
  return Number.isInteger(n) && n > 0;
}

export function isNonNegativeInt(value: unknown): boolean {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0;
}

export function isValidDate(value: string): boolean {
  if (!value) return false;
  const d = new Date(value);
  return !isNaN(d.getTime());
}

export function isFutureDate(value: string): boolean {
  if (!isValidDate(value)) return false;
  return new Date(value) > new Date();
}

export function isPastOrToday(value: string): boolean {
  if (!isValidDate(value)) return false;
  const d = new Date(value);
  const today = new Date();
  today.setHours(23, 59, 59, 999);
  return d <= today;
}

// ─── Registration form validation ─────────────────────────────────────────────

export interface RegistrationFormData {
  athlete_name?: string;
  license_no?: string;
  club_name?: string;
  gender?: string;
  birth_date?: string;
  weight?: number | null;
  belt_grade?: string;
  category_name?: string;
  competition_id?: string;
  fee_amount?: number;
  email?: string;
}

export function validateRegistrationForm(data: RegistrationFormData): ValidationResult {
  const errors: Record<string, string> = {};

  const athleteName = data.athlete_name?.trim() ?? '';
  if (!athleteName) {
    errors.athlete_name = 'Le nom de l\'athlète est obligatoire';
  } else if (athleteName.length < 2) {
    errors.athlete_name = 'Le nom doit contenir au moins 2 caractères';
  } else if (athleteName.length > 100) {
    errors.athlete_name = 'Le nom ne peut pas dépasser 100 caractères';
  }

  const licenseNo = data.license_no?.trim() ?? '';
  if (!licenseNo) {
    errors.license_no = 'Le numéro de licence est obligatoire';
  } else if (!/^[A-Z0-9\-]{3,20}$/i.test(licenseNo)) {
    errors.license_no = 'Format de licence invalide (3-20 caractères alphanumériques)';
  }

  if (!data.club_name?.trim()) {
    errors.club_name = 'Le club est obligatoire';
  }

  if (!data.gender) {
    errors.gender = 'Le genre est obligatoire';
  }

  if (!data.birth_date) {
    errors.birth_date = 'La date de naissance est obligatoire';
  } else if (!isPastOrToday(data.birth_date)) {
    errors.birth_date = 'La date de naissance ne peut pas être dans le futur';
  } else {
    const age = new Date().getFullYear() - new Date(data.birth_date).getFullYear();
    if (age < 5 || age > 80) {
      errors.birth_date = 'L\'âge doit être compris entre 5 et 80 ans';
    }
  }

  if (data.weight !== null && data.weight !== undefined) {
    if (data.weight < 20 || data.weight > 200) {
      errors.weight = 'Le poids doit être compris entre 20 et 200 kg';
    }
  }

  if (!data.belt_grade?.trim()) {
    errors.belt_grade = 'La ceinture est obligatoire';
  }

  if (!data.category_name?.trim()) {
    errors.category_name = 'La catégorie est obligatoire';
  }

  if (!data.competition_id) {
    errors.competition_id = 'La compétition est obligatoire';
  }

  if (data.fee_amount !== undefined && data.fee_amount !== null) {
    if (!isNonNegativeInt(data.fee_amount)) {
      errors.fee_amount = 'Le montant doit être un entier positif (FCFA)';
    } else if (data.fee_amount > 10_000_000) {
      errors.fee_amount = 'Le montant semble trop élevé';
    }
  }

  if (data.email && !isEmail(data.email)) {
    errors.email = 'Format d\'email invalide';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

// ─── Payment / Invoice form validation ────────────────────────────────────────

export interface InvoiceFormData {
  label?: string;
  amount_due?: number;
  fee_type?: string;
  due_date?: string;
  email?: string;
}

export function validateInvoiceForm(data: InvoiceFormData): ValidationResult {
  const errors: Record<string, string> = {};

  const label = data.label?.trim() ?? '';
  if (!label) {
    errors.label = 'Le libellé est obligatoire';
  } else if (label.length > 200) {
    errors.label = 'Le libellé ne peut pas dépasser 200 caractères';
  }

  if (data.amount_due === undefined || data.amount_due === null || String(data.amount_due) === '') {
    errors.amount_due = 'Le montant est obligatoire';
  } else if (!isNonNegativeInt(data.amount_due)) {
    errors.amount_due = 'Le montant doit être un entier positif (FCFA)';
  } else if (data.amount_due > 100_000_000) {
    errors.amount_due = 'Le montant semble trop élevé';
  }

  if (!data.fee_type) {
    errors.fee_type = 'Le type de frais est obligatoire';
  }

  if (data.due_date && !isValidDate(data.due_date)) {
    errors.due_date = 'Date d\'échéance invalide';
  }

  if (data.email && !isEmail(data.email)) {
    errors.email = 'Format d\'email invalide';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

// ─── Tatami / Scoring session validation ──────────────────────────────────────

export interface TatamiSessionFormData {
  tatami_number?: number;
  tatami_name?: string;
  competition_id?: string;
  red_athlete?: string;
  blue_athlete?: string;
  round_number?: number;
  time_remaining_secs?: number;
  referee_name?: string;
}

export function validateTatamiSessionForm(data: TatamiSessionFormData): ValidationResult {
  const errors: Record<string, string> = {};

  if (!data.competition_id) {
    errors.competition_id = 'La compétition est obligatoire';
  }

  if (!data.tatami_number || data.tatami_number < 1 || data.tatami_number > 50) {
    errors.tatami_number = 'Le numéro de tatami doit être entre 1 et 50';
  }

  if (!data.tatami_name?.trim()) {
    errors.tatami_name = 'Le nom du tatami est obligatoire';
  }

  if (!data.red_athlete?.trim()) {
    errors.red_athlete = 'L\'athlète rouge est obligatoire';
  }

  if (!data.blue_athlete?.trim()) {
    errors.blue_athlete = 'L\'athlète bleu est obligatoire';
  }

  if (data.red_athlete && data.blue_athlete && data.red_athlete.trim() === data.blue_athlete.trim()) {
    errors.blue_athlete = 'Les deux athlètes doivent être différents';
  }

  if (!data.round_number || data.round_number < 1 || data.round_number > 5) {
    errors.round_number = 'Le numéro de round doit être entre 1 et 5';
  }

  if (data.time_remaining_secs !== undefined) {
    if (data.time_remaining_secs < 0 || data.time_remaining_secs > 600) {
      errors.time_remaining_secs = 'Le temps doit être entre 0 et 600 secondes';
    }
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

// ─── Bracket form validation ───────────────────────────────────────────────────

export interface BracketFormData {
  competition_id?: string;
  category_name?: string;
  bracket_type?: string;
  participants_count?: number;
}

export function validateBracketForm(data: BracketFormData): ValidationResult {
  const errors: Record<string, string> = {};

  if (!data.competition_id) {
    errors.competition_id = 'La compétition est obligatoire';
  }

  if (!data.category_name?.trim()) {
    errors.category_name = 'La catégorie est obligatoire';
  } else if (data.category_name.trim().length > 100) {
    errors.category_name = 'La catégorie ne peut pas dépasser 100 caractères';
  }

  if (!data.bracket_type) {
    errors.bracket_type = 'Le type de tableau est obligatoire';
  }

  if (data.participants_count !== undefined) {
    if (!isPositiveInt(data.participants_count)) {
      errors.participants_count = 'Le nombre de participants doit être un entier positif';
    } else if (data.participants_count < 2) {
      errors.participants_count = 'Il faut au moins 2 participants';
    } else if (data.participants_count > 256) {
      errors.participants_count = 'Le nombre de participants ne peut pas dépasser 256';
    }
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

// ─── Referee assignment validation ────────────────────────────────────────────

export interface RefereeAssignmentFormData {
  competition_id?: string;
  referee_name?: string;
  referee_role?: string;
  tatami_number?: number | null;
  session_label?: string;
}

export function validateRefereeAssignmentForm(data: RefereeAssignmentFormData): ValidationResult {
  const errors: Record<string, string> = {};

  if (!data.competition_id) {
    errors.competition_id = 'La compétition est obligatoire';
  }

  if (!data.referee_name?.trim()) {
    errors.referee_name = 'Le nom de l\'arbitre est obligatoire';
  } else if (data.referee_name.trim().length < 2) {
    errors.referee_name = 'Le nom doit contenir au moins 2 caractères';
  }

  if (!data.referee_role) {
    errors.referee_role = 'Le rôle est obligatoire';
  }

  if (data.tatami_number !== null && data.tatami_number !== undefined) {
    if (!isPositiveInt(data.tatami_number) || data.tatami_number > 50) {
      errors.tatami_number = 'Le numéro de tatami doit être entre 1 et 50';
    }
  }

  if (!data.session_label?.trim()) {
    errors.session_label = 'La session est obligatoire';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

// ─── Officials / Summons validation ───────────────────────────────────────────

export interface SummonsFormData {
  competition_id?: string;
  official_name?: string;
  official_role?: string;
  email?: string;
  phone?: string;
  report_time?: string;
}

export function validateSummonsForm(data: SummonsFormData): ValidationResult {
  const errors: Record<string, string> = {};

  if (!data.competition_id) {
    errors.competition_id = 'La compétition est obligatoire';
  }

  if (!data.official_name?.trim()) {
    errors.official_name = 'Le nom de l\'officiel est obligatoire';
  } else if (data.official_name.trim().length < 2) {
    errors.official_name = 'Le nom doit contenir au moins 2 caractères';
  }

  if (!data.official_role?.trim()) {
    errors.official_role = 'Le rôle est obligatoire';
  }

  if (data.email && !isEmail(data.email)) {
    errors.email = 'Format d\'email invalide';
  }

  if (data.phone && !/^[\d\s\+\-\(\)]{6,20}$/.test(data.phone)) {
    errors.phone = 'Format de téléphone invalide';
  }

  if (data.report_time && !isValidDate(data.report_time)) {
    errors.report_time = 'Date/heure de convocation invalide';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

// ─── Protest / Claim validation ────────────────────────────────────────────────

export interface ProtestFormData {
  competition_id?: string;
  match_reference?: string;
  protesting_club?: string;
  protest_reason?: string;
  protest_details?: string;
}

export function validateProtestForm(data: ProtestFormData): ValidationResult {
  const errors: Record<string, string> = {};

  if (!data.competition_id) {
    errors.competition_id = 'La compétition est obligatoire';
  }

  if (!data.match_reference?.trim()) {
    errors.match_reference = 'La référence du match est obligatoire';
  }

  if (!data.protesting_club?.trim()) {
    errors.protesting_club = 'Le club réclamant est obligatoire';
  }

  if (!data.protest_reason?.trim()) {
    errors.protest_reason = 'La raison de la réclamation est obligatoire';
  }

  if (!data.protest_details?.trim()) {
    errors.protest_details = 'Les détails sont obligatoires';
  } else if (data.protest_details.trim().length < 20) {
    errors.protest_details = 'Veuillez fournir plus de détails (au moins 20 caractères)';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

// ─── Inline field error component helper ──────────────────────────────────────

export function getFieldError(errors: Record<string, string>, field: string): string | undefined {
  return errors[field];
}

// ─── TKD-specific patterns ─────────────────────────────────────────────────────

/**
 * TKD licence / member code: TKD- followed by 4-10 alphanumeric chars
 * Examples: TKD-1234, TKD-AB12, TKD-123456
 */
export function isTkdCode(value: string): boolean {
  return /^TKD-[A-Z0-9]{4,10}$/i.test(value.trim());
}

/**
 * Ligue code: 2-3 uppercase letters optionally followed by dash + 1-3 digits
 * Examples: LIG, LIG-01, LN, LN-2
 */
export function isLigueCode(value: string): boolean {
  return /^[A-Z]{2,4}(-\d{1,3})?$/i.test(value.trim());
}

/**
 * Club code: 2-5 uppercase letters optionally followed by dash + 1-4 alphanumeric chars
 * Examples: CLB-01, TKD-TUN, CLUB1
 */
export function isClubCode(value: string): boolean {
  return /^[A-Z]{2,5}(-[A-Z0-9]{1,4})?$/i.test(value.trim());
}

/**
 * Phone: international or local format, 8-20 digits, spaces/dashes/parens allowed
 * Examples: +225 XX XX XX XX XX or a local number
 */
export function isPhone(value: string): boolean {
  return /^[\d\s\+\-\(\)\.]{8,20}$/.test(value.trim()) && /\d{6,}/.test(value.replace(/\D/g, ''));
}

// ─── Belt rank progression ─────────────────────────────────────────────────────

/**
 * Ordered belt ranks from lowest to highest.
 * Used to validate that a new belt is a valid progression from the current belt.
 */
export const BELT_RANK_ORDER = [
  'blanche',
  'jaune',
  'orange',
  'verte',
  'bleue',
  'rouge',
  '1er dan',
  '2e dan',
  '3e dan',
  '4e dan',
  '5e dan',
  '6e dan',
  '7e dan',
  '8e dan',
  '9e dan',
  // Aliases used in forms
  'noire',
  'noire_2',
  'noire_3',
  'noire_4',
  'noire_5',
] as const;

export type BeltRank = (typeof BELT_RANK_ORDER)[number];

/** Normalise a belt string to lowercase for comparison */
function normaliseBelt(belt: string): string {
  return belt.trim().toLowerCase();
}

/**
 * Returns the numeric rank index for a belt value (case-insensitive).
 * Returns -1 if not found.
 */
export function getBeltRankIndex(belt: string): number {
  const normalised = normaliseBelt(belt);
  return BELT_RANK_ORDER.findIndex(b => b === normalised);
}

/**
 * Returns true if `newBelt` is a valid progression from `currentBelt`.
 * A belt is valid if it is strictly higher than the current belt.
 * If either belt is unknown, returns true (permissive for unknown values).
 */
export function isBeltProgression(currentBelt: string, newBelt: string): boolean {
  const currentIdx = getBeltRankIndex(currentBelt);
  const newIdx = getBeltRankIndex(newBelt);
  if (currentIdx === -1 || newIdx === -1) return true; // unknown belt — allow
  return newIdx > currentIdx;
}

// ─── Date range validation ─────────────────────────────────────────────────────

/**
 * Returns true if endDate is strictly after startDate.
 */
export function isDateRangeValid(startDate: string, endDate: string): boolean {
  if (!isValidDate(startDate) || !isValidDate(endDate)) return false;
  return new Date(endDate) > new Date(startDate);
}

/**
 * Returns true if deadlineDate is before or equal to startDate.
 */
export function isDeadlineBeforeStart(deadlineDate: string, startDate: string): boolean {
  if (!isValidDate(deadlineDate) || !isValidDate(startDate)) return false;
  return new Date(deadlineDate) <= new Date(startDate);
}

// ─── Ligue form validation ─────────────────────────────────────────────────────

export interface LigueFormData {
  name?: string;
  code?: string;
  region?: string;
  president?: string;
  phone?: string;
  email?: string;
}

export function validateLigueForm(data: LigueFormData): ValidationResult {
  const errors: Record<string, string> = {};

  const name = data.name?.trim() ?? '';
  if (!name) {
    errors.name = 'Le nom de la ligue est obligatoire';
  } else if (name.length < 3) {
    errors.name = 'Le nom doit contenir au moins 3 caractères';
  } else if (name.length > 100) {
    errors.name = 'Le nom ne peut pas dépasser 100 caractères';
  }

  const code = data.code?.trim() ?? '';
  if (!code) {
    errors.code = 'Le code est obligatoire';
  } else if (!isLigueCode(code)) {
    errors.code = 'Format de code invalide (ex: LIG, LIG-01, LN-2)';
  }

  if (data.phone && data.phone.trim() && !isPhone(data.phone)) {
    errors.phone = 'Format de téléphone invalide (ex: +225 XX XX XX XX XX)';
  }

  if (data.email && data.email.trim() && !isEmail(data.email)) {
    errors.email = 'Format d\'email invalide';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

// ─── Club form validation ──────────────────────────────────────────────────────

export interface ClubFormData {
  name?: string;
  code?: string;
  phone?: string;
  email?: string;
  founded?: string;
}

export function validateClubForm(data: ClubFormData): ValidationResult {
  const errors: Record<string, string> = {};

  const name = data.name?.trim() ?? '';
  if (!name) {
    errors.name = 'Le nom du club est obligatoire';
  } else if (name.length < 2) {
    errors.name = 'Le nom doit contenir au moins 2 caractères';
  } else if (name.length > 100) {
    errors.name = 'Le nom ne peut pas dépasser 100 caractères';
  }

  const code = data.code?.trim() ?? '';
  if (!code) {
    errors.code = 'Le code est obligatoire';
  } else if (!isClubCode(code)) {
    errors.code = 'Format de code invalide (ex: CLB-01, TKD-TUN)';
  }

  if (data.phone && data.phone.trim() && !isPhone(data.phone)) {
    errors.phone = 'Format de téléphone invalide (ex: +225 XX XX XX XX XX)';
  }

  if (data.email && data.email.trim() && !isEmail(data.email)) {
    errors.email = 'Format d\'email invalide';
  }

  if (data.founded && data.founded.trim()) {
    const year = parseInt(data.founded.trim(), 10);
    const currentYear = new Date().getFullYear();
    if (isNaN(year) || year < 1900 || year > currentYear) {
      errors.founded = `L'année de fondation doit être entre 1900 et ${currentYear}`;
    }
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

// ─── Member / Athlete profile form validation ──────────────────────────────────

export interface MemberFormData {
  full_name?: string;
  email?: string;
  tkd_code?: string;
  phone?: string;
}

export function validateMemberForm(data: MemberFormData): ValidationResult {
  const errors: Record<string, string> = {};

  const fullName = data.full_name?.trim() ?? '';
  if (!fullName) {
    errors.full_name = 'Le nom complet est obligatoire';
  } else if (fullName.length < 2) {
    errors.full_name = 'Le nom doit contenir au moins 2 caractères';
  } else if (fullName.length > 100) {
    errors.full_name = 'Le nom ne peut pas dépasser 100 caractères';
  }

  const email = data.email?.trim() ?? '';
  if (!email) {
    errors.email = 'L\'email est obligatoire';
  } else if (!isEmail(email)) {
    errors.email = 'Format d\'email invalide';
  }

  if (data.tkd_code && data.tkd_code.trim()) {
    if (!isTkdCode(data.tkd_code)) {
      errors.tkd_code = 'Format de code TKD invalide (ex: TKD-1234, TKD-AB12)';
    }
  }

  if (data.phone && data.phone.trim() && !isPhone(data.phone)) {
    errors.phone = 'Format de téléphone invalide (ex: +225 XX XX XX XX XX)';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

// ─── Competition form validation ───────────────────────────────────────────────

export interface CompetitionFormData {
  name?: string;
  date_start?: string;
  date_end?: string;
  registration_deadline?: string;
  max_participants?: string | number;
  contact_email?: string;
  contact_phone?: string;
}

export function validateCompetitionForm(data: CompetitionFormData): ValidationResult {
  const errors: Record<string, string> = {};

  const name = data.name?.trim() ?? '';
  if (!name) {
    errors.name = 'Le nom de la compétition est obligatoire';
  } else if (name.length < 3) {
    errors.name = 'Le nom doit contenir au moins 3 caractères';
  } else if (name.length > 200) {
    errors.name = 'Le nom ne peut pas dépasser 200 caractères';
  }

  if (!data.date_start) {
    errors.date_start = 'La date de début est obligatoire';
  } else if (!isValidDate(data.date_start)) {
    errors.date_start = 'Date de début invalide';
  }

  if (data.date_end && data.date_end.trim()) {
    if (!isValidDate(data.date_end)) {
      errors.date_end = 'Date de fin invalide';
    } else if (data.date_start && isValidDate(data.date_start) && !isDateRangeValid(data.date_start, data.date_end)) {
      errors.date_end = 'La date de fin doit être après la date de début';
    }
  }

  if (data.registration_deadline && data.registration_deadline.trim()) {
    if (!isValidDate(data.registration_deadline)) {
      errors.registration_deadline = 'Date limite d\'inscription invalide';
    } else if (data.date_start && isValidDate(data.date_start) && !isDeadlineBeforeStart(data.registration_deadline, data.date_start)) {
      errors.registration_deadline = 'La date limite d\'inscription doit être avant la date de début';
    }
  }

  if (data.max_participants !== undefined && data.max_participants !== null && String(data.max_participants).trim() !== '') {
    const n = Number(data.max_participants);
    if (!Number.isInteger(n) || n < 2) {
      errors.max_participants = 'Le nombre de participants doit être un entier ≥ 2';
    } else if (n > 10000) {
      errors.max_participants = 'Le nombre de participants semble trop élevé (max 10 000)';
    }
  }

  if (data.contact_email && data.contact_email.trim() && !isEmail(data.contact_email)) {
    errors.contact_email = 'Format d\'email invalide';
  }

  if (data.contact_phone && data.contact_phone.trim() && !isPhone(data.contact_phone)) {
    errors.contact_phone = 'Format de téléphone invalide (ex: +225 XX XX XX XX XX)';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

// ─── User profile personal info validation ────────────────────────────────────

export interface UserProfileFormData {
  full_name?: string;
  phone?: string;
}

export function validateUserProfileForm(data: UserProfileFormData): ValidationResult {
  const errors: Record<string, string> = {};

  const fullName = data.full_name?.trim() ?? '';
  if (!fullName) {
    errors.full_name = 'Le nom complet est obligatoire';
  } else if (fullName.length < 2) {
    errors.full_name = 'Le nom doit contenir au moins 2 caractères';
  } else if (fullName.length > 100) {
    errors.full_name = 'Le nom ne peut pas dépasser 100 caractères';
  }

  if (data.phone && data.phone.trim() && !isPhone(data.phone)) {
    errors.phone = 'Format de téléphone invalide (ex: +225 XX XX XX XX XX)';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}
