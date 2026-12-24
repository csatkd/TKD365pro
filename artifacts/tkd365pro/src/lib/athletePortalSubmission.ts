import { formatCurrencyXOF } from '@/lib/countryProfile';

export type PortalDiscipline = 'Kyorugi' | 'Poomsae' | 'Casse';
export type PortalStep = 'discipline' | 'competitions' | 'category' | 'review' | 'success';

export interface PortalCompetition {
  id: string;
  name: string;
  discipline: PortalDiscipline;
  date_start: string;
  venue: string;
  city: string;
}

export interface PortalCompetitionCategory {
  id: string;
  name: string;
  entry_fee: number;
  weight_class?: string;
}

export interface PortalAthleteProfile {
  id: string;
  licence_valid: boolean;
  medical_cert_valid: boolean;
}

export interface PortalInsertResult {
  data: { id?: string | null } | null;
  error: { message?: string } | null;
}

export interface PortalSubmissionClient {
  from: (table: 'athlete_competition_entries') => {
    insert: (payload: Record<string, unknown>) => {
      select: (columns: 'id') => {
        single: () => PromiseLike<PortalInsertResult>;
      };
    };
  };
}

export interface PortalSubmissionCallbacks {
  setSubmitting: (submitting: boolean) => void;
  setEnrollmentRef: (ref: string | null) => void;
  setStep: (step: PortalStep) => void;
  showToast: (message: string, type: 'success' | 'error') => void;
}

export interface SubmitAthletePortalRegistrationParams {
  supabase: PortalSubmissionClient;
  athleteProfile: PortalAthleteProfile | null;
  selectedComp: PortalCompetition | null;
  selectedCategory: PortalCompetitionCategory | null;
  selectedWeight: string;
  selectedForm: string;
  submittedByRole?: string | null;
  submittedByUserId?: string | null;
  callbacks: PortalSubmissionCallbacks;
  now?: () => string;
}

export type PortalSubmissionOutcome =
  | {
      ok: true;
      step: 'success';
      enrollmentRef: string;
      errorMessage: null;
    }
  | {
      ok: false;
      step: 'review';
      enrollmentRef: null;
      errorMessage: string | null;
    };

export const MISSING_ATHLETE_PROFILE_MESSAGE =
  "Aucun profil athlète n'est associé à votre compte. Créez votre profil athlète avant de vous inscrire.";

export const MISSING_ROW_ID_MESSAGE =
  "L'inscription n'a pas pu être enregistrée. Veuillez réessayer.";

export const GENERIC_SUBMISSION_ERROR_MESSAGE =
  "Erreur lors de l'inscription. Veuillez réessayer.";

export function calcPortalRegistrationFees(cat: Pick<PortalCompetitionCategory, 'entry_fee'>) {
  const parsedBase = Number(cat.entry_fee);
  const base = Number.isFinite(parsedBase) ? parsedBase : 0;
  const levy = Math.round(base * 0.1);
  return { base, levy, total: base + levy };
}

export async function submitAthletePortalRegistration({
  supabase,
  athleteProfile,
  selectedComp,
  selectedCategory,
  selectedWeight,
  selectedForm,
  submittedByRole,
  submittedByUserId,
  callbacks,
  now = () => new Date().toISOString(),
}: SubmitAthletePortalRegistrationParams): Promise<PortalSubmissionOutcome> {
  if (!athleteProfile) {
    callbacks.showToast(MISSING_ATHLETE_PROFILE_MESSAGE, 'error');
    return {
      ok: false,
      step: 'review',
      enrollmentRef: null,
      errorMessage: MISSING_ATHLETE_PROFILE_MESSAGE,
    };
  }

  if (!selectedComp || !selectedCategory) {
    return {
      ok: false,
      step: 'review',
      enrollmentRef: null,
      errorMessage: null,
    };
  }

  callbacks.setSubmitting(true);
  try {
    const fees = calcPortalRegistrationFees(selectedCategory);
    const totalFee = Number.isFinite(fees.total) ? fees.total : 0;
    const weightCategory =
      selectedComp.discipline === 'Kyorugi' && selectedWeight
        ? selectedWeight
        : selectedCategory.weight_class || selectedCategory.name;
    const notesParts = [
      totalFee > 0 ? `Frais: ${formatCurrencyXOF(totalFee)}` : null,
      selectedComp.discipline === 'Poomsae' && selectedForm ? `Forme: ${selectedForm}` : null,
    ].filter(Boolean);

    const { data, error } = await supabase
      .from('athlete_competition_entries')
      .insert({
        athlete_id: athleteProfile.id,
        competition_id: selectedComp.id,
        competition_name: selectedComp.name,
        competition_type: selectedComp.discipline,
        discipline: selectedComp.discipline,
        competition_date: selectedComp.date_start,
        location: [selectedComp.city, selectedComp.venue].filter(Boolean).join(' — '),
        category_id: selectedCategory.id,
        category: selectedCategory.name,
        category_name: selectedCategory.name,
        weight_category: weightCategory,
        entry_status: 'pending',
        admin_approval_status: 'pending',
        payment_status: 'unpaid',
        entry_fee: totalFee,
        fee_amount: totalFee,
        licence_valid: athleteProfile.licence_valid,
        medical_cert_valid: athleteProfile.medical_cert_valid,
        submitted_by_role: submittedByRole || 'athlete',
        submitted_by_user_id: submittedByUserId ?? null,
        submitted_at: now(),
        notes: notesParts.length > 0 ? notesParts.join(' · ') : null,
      })
      .select('id')
      .single();

    if (error) throw error;
    const returnedId = typeof data?.id === 'string' ? data.id.trim() : '';
    if (!returnedId) {
      throw new Error(MISSING_ROW_ID_MESSAGE);
    }

    callbacks.setEnrollmentRef(returnedId);
    callbacks.setStep('success');
    callbacks.showToast('Inscription soumise avec succès !', 'success');
    return {
      ok: true,
      step: 'success',
      enrollmentRef: returnedId,
      errorMessage: null,
    };
  } catch (err: unknown) {
    const message =
      err &&
      typeof err === 'object' &&
      'message' in err &&
      typeof (err as { message?: unknown }).message === 'string' &&
      (err as { message: string }).message.trim()
        ? (err as { message: string }).message.trim()
        : GENERIC_SUBMISSION_ERROR_MESSAGE;
    callbacks.showToast(message, 'error');
    return {
      ok: false,
      step: 'review',
      enrollmentRef: null,
      errorMessage: message,
    };
  } finally {
    callbacks.setSubmitting(false);
  }
}
