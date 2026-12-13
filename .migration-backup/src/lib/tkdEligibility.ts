/**
 * TKD Eligibility Validation — Business Rules Engine
 * Validates candidate eligibility for grade exams according to TKD federation rules.
 */

// ─── Belt Progression Order ───────────────────────────────────────────────────

export const BELT_PROGRESSION: string[] = [
  'blanche',
  'jaune',
  'orange',
  'verte',
  'bleue',
  'rouge',
  '1dan',
  '2dan',
  '3dan',
  '4dan',
  '5dan',
  '6dan',
];

// ─── TKD Minimum Time Rules (months between exams per belt level) ─────────────
// Based on standard WTF/WT federation guidelines

export const MIN_MONTHS_BY_TARGET_BELT: Record<string, number> = {
  jaune: 2,
  orange: 2,
  verte: 3,
  bleue: 3,
  rouge: 4,
  '1dan': 6,
  '2dan': 12,
  '3dan': 24,
  '4dan': 36,
  '5dan': 48,
  '6dan': 60,
};

// ─── TKD Minimum Age Rules by belt category ──────────────────────────────────

export const MIN_AGE_BY_BELT_CATEGORY: Record<string, number> = {
  couleur: 5,
  noire: 14,
};

// ─── Dan-specific minimum age requirements ────────────────────────────────────

export const MIN_AGE_BY_DAN: Record<string, number> = {
  '1dan': 14,
  '2dan': 16,
  '3dan': 18,
  '4dan': 22,
  '5dan': 27,
  '6dan': 33,
};

// ─── Types ────────────────────────────────────────────────────────────────────

export interface EligibilityInput {
  currentBelt: string;
  targetBelt: string;
  dateOfBirth: string | null;
  lastExamDate: string | null;
  examDate?: string | null; // date of the exam session (defaults to today)
  minMonthsOverride?: number | null; // session-level override
  minAgeOverride?: number | null;
  maxAgeOverride?: number | null;
}

export interface EligibilityCheckResult {
  // Individual criteria
  beltProgressionOk: boolean;
  beltProgressionDetail: string;

  timeOk: boolean;
  timeDetail: string;
  monthsSinceLastExam: number | null;
  requiredMonths: number;

  ageOk: boolean;
  ageDetail: string;
  ageAtExam: number | null;

  // Overall
  isEligible: boolean;
  eligibilityStatus: 'éligible' | 'inéligible' | 'en_attente_vérification';
  eligibilityNotes: string;
  failureReasons: string[];
  warnings: string[];
}

// ─── Core Validation Function ─────────────────────────────────────────────────

export function validateEligibility(input: EligibilityInput): EligibilityCheckResult {
  const failureReasons: string[] = [];
  const warnings: string[] = [];

  const examDate = input.examDate ? new Date(input.examDate) : new Date();

  // ── 1. Belt Progression Check ──────────────────────────────────────────────
  const currentIdx = BELT_PROGRESSION.indexOf(input.currentBelt);
  const targetIdx = BELT_PROGRESSION.indexOf(input.targetBelt);

  let beltProgressionOk = false;
  let beltProgressionDetail = '';

  if (currentIdx < 0) {
    beltProgressionDetail = `Ceinture actuelle inconnue : "${input.currentBelt}"`;
    failureReasons.push(beltProgressionDetail);
  } else if (targetIdx < 0) {
    beltProgressionDetail = `Ceinture cible inconnue : "${input.targetBelt}"`;
    failureReasons.push(beltProgressionDetail);
  } else if (targetIdx !== currentIdx + 1) {
    if (targetIdx <= currentIdx) {
      beltProgressionDetail = `Régression non autorisée (${input.currentBelt} → ${input.targetBelt})`;
    } else {
      beltProgressionDetail = `Saut de grade non autorisé — passage de ${currentIdx + 1} à ${targetIdx + 1} (écart de ${targetIdx - currentIdx - 1} grade(s))`;
    }
    failureReasons.push(beltProgressionDetail);
  } else {
    beltProgressionOk = true;
    beltProgressionDetail = `Progression valide (${input.currentBelt} → ${input.targetBelt})`;
  }

  // ── 2. Time Since Last Exam Check ─────────────────────────────────────────
  const requiredMonths =
    input.minMonthsOverride != null
      ? input.minMonthsOverride
      : (MIN_MONTHS_BY_TARGET_BELT[input.targetBelt] ?? 3);

  let timeOk = false;
  let timeDetail = '';
  let monthsSinceLastExam: number | null = null;

  if (!input.lastExamDate) {
    // No previous exam — only valid for white belt (first exam)
    if (input.currentBelt === 'blanche') {
      timeOk = true;
      timeDetail = 'Premier examen — aucun délai requis';
    } else {
      timeOk = false;
      timeDetail = 'Date du dernier examen manquante';
      warnings.push('Date du dernier examen non renseignée — vérification manuelle requise');
    }
  } else {
    const lastExam = new Date(input.lastExamDate);
    const diffMs = examDate.getTime() - lastExam.getTime();
    const diffMonths = diffMs / (1000 * 60 * 60 * 24 * 30.44);
    monthsSinceLastExam = Math.floor(diffMonths);

    if (monthsSinceLastExam < 0) {
      timeOk = false;
      timeDetail = `Date du dernier examen postérieure à la date d'examen`;
      failureReasons.push(timeDetail);
    } else if (monthsSinceLastExam < requiredMonths) {
      timeOk = false;
      timeDetail = `Délai insuffisant : ${monthsSinceLastExam} mois (minimum requis : ${requiredMonths} mois)`;
      failureReasons.push(timeDetail);
    } else {
      timeOk = true;
      timeDetail = `Délai respecté : ${monthsSinceLastExam} mois (minimum : ${requiredMonths} mois)`;
    }
  }

  // ── 3. Age Check ──────────────────────────────────────────────────────────
  let ageOk = true;
  let ageDetail = '';
  let ageAtExam: number | null = null;

  if (!input.dateOfBirth) {
    ageOk = true; // Cannot validate — treat as OK but warn
    ageDetail = 'Date de naissance non renseignée';
    warnings.push('Date de naissance manquante — vérification de l\'âge impossible');
  } else {
    const dob = new Date(input.dateOfBirth);
    const ageDiff = examDate.getTime() - dob.getTime();
    const ageDate = new Date(ageDiff);
    ageAtExam = Math.abs(ageDate.getUTCFullYear() - 1970);

    // Determine effective min/max age
    let effectiveMinAge: number | null = input.minAgeOverride ?? null;
    let effectiveMaxAge: number | null = input.maxAgeOverride ?? null;

    // Apply Dan-specific minimum age if no override
    if (effectiveMinAge === null && MIN_AGE_BY_DAN[input.targetBelt] != null) {
      effectiveMinAge = MIN_AGE_BY_DAN[input.targetBelt];
    }

    // Apply belt category minimum age if no override and no Dan rule
    if (effectiveMinAge === null) {
      const isDan = targetIdx >= BELT_PROGRESSION.indexOf('1dan');
      effectiveMinAge = isDan ? MIN_AGE_BY_BELT_CATEGORY['noire'] : MIN_AGE_BY_BELT_CATEGORY['couleur'];
    }

    const ageViolations: string[] = [];

    if (effectiveMinAge !== null && ageAtExam < effectiveMinAge) {
      ageOk = false;
      ageViolations.push(`âge insuffisant : ${ageAtExam} ans (minimum : ${effectiveMinAge} ans)`);
    }
    if (effectiveMaxAge !== null && ageAtExam > effectiveMaxAge) {
      ageOk = false;
      ageViolations.push(`âge dépassé : ${ageAtExam} ans (maximum : ${effectiveMaxAge} ans)`);
    }

    if (ageViolations.length > 0) {
      ageDetail = `Condition d'âge non remplie — ${ageViolations.join(', ')}`;
      failureReasons.push(ageDetail);
    } else {
      ageDetail = `Âge valide : ${ageAtExam} ans${effectiveMinAge != null ? ` (min. ${effectiveMinAge})` : ''}${effectiveMaxAge != null ? ` (max. ${effectiveMaxAge})` : ''}`;
    }
  }

  // ── 4. Overall Result ─────────────────────────────────────────────────────
  const isEligible = beltProgressionOk && timeOk && ageOk;

  let eligibilityStatus: 'éligible' | 'inéligible' | 'en_attente_vérification';
  if (warnings.length > 0 && isEligible) {
    eligibilityStatus = 'en_attente_vérification';
  } else if (isEligible) {
    eligibilityStatus = 'éligible';
  } else {
    eligibilityStatus = 'inéligible';
  }

  const eligibilityNotes =
    failureReasons.length > 0
      ? failureReasons.join('. ')
      : warnings.length > 0
      ? `À vérifier : ${warnings.join('. ')}`
      : 'Toutes les conditions sont remplies';

  return {
    beltProgressionOk,
    beltProgressionDetail,
    timeOk,
    timeDetail,
    monthsSinceLastExam,
    requiredMonths,
    ageOk,
    ageDetail,
    ageAtExam,
    isEligible,
    eligibilityStatus,
    eligibilityNotes,
    failureReasons,
    warnings,
  };
}

// ─── Batch Validation ─────────────────────────────────────────────────────────

export interface CandidateForValidation {
  id: string;
  currentBelt: string;
  dateOfBirth: string | null;
  lastExamDate: string | null;
}

export interface BatchValidationResult {
  candidateId: string;
  result: EligibilityCheckResult;
}

export function validateBatch(
  candidates: CandidateForValidation[],
  targetBelt: string,
  sessionConfig: {
    minMonthsOverride?: number | null;
    minAgeOverride?: number | null;
    maxAgeOverride?: number | null;
    examDate?: string | null;
  }
): BatchValidationResult[] {
  return candidates.map(c => ({
    candidateId: c.id,
    result: validateEligibility({
      currentBelt: c.currentBelt,
      targetBelt,
      dateOfBirth: c.dateOfBirth,
      lastExamDate: c.lastExamDate,
      examDate: sessionConfig.examDate,
      minMonthsOverride: sessionConfig.minMonthsOverride,
      minAgeOverride: sessionConfig.minAgeOverride,
      maxAgeOverride: sessionConfig.maxAgeOverride,
    }),
  }));
}

// ─── Summary Stats ────────────────────────────────────────────────────────────

export interface EligibilitySummary {
  total: number;
  eligible: number;
  ineligible: number;
  pendingVerification: number;
  beltProgressionFailures: number;
  timeFailures: number;
  ageFailures: number;
  eligibilityRate: number; // 0–100
}

export function computeEligibilitySummary(results: EligibilityCheckResult[]): EligibilitySummary {
  const total = results.length;
  const eligible = results.filter(r => r.eligibilityStatus === 'éligible').length;
  const ineligible = results.filter(r => r.eligibilityStatus === 'inéligible').length;
  const pendingVerification = results.filter(r => r.eligibilityStatus === 'en_attente_vérification').length;
  const beltProgressionFailures = results.filter(r => !r.beltProgressionOk).length;
  const timeFailures = results.filter(r => !r.timeOk).length;
  const ageFailures = results.filter(r => !r.ageOk).length;
  const eligibilityRate = total > 0 ? Math.round(((eligible + pendingVerification) / total) * 100) : 0;

  return {
    total,
    eligible,
    ineligible,
    pendingVerification,
    beltProgressionFailures,
    timeFailures,
    ageFailures,
    eligibilityRate,
  };
}
