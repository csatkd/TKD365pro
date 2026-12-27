import { createClient } from '@/lib/supabase/client';
import { formatCurrencyXOF } from '@/lib/countryProfile';
import { COUNTRY_PROFILE } from '@/lib/countryProfile';
import { getSiteUrl } from '@/lib/siteUrl';

export type AlertType =
  | 'federation_event' |'formation_registration' |'designation_assignment' |'schedule_change'
  | 'athlete_certified'| 'grade_passage_approved' |'event_registration_confirmation' | 'match_assignment' | 'training_reminder' | 'roster_change' |'payment_receipt' | 'official_summons' |'dossier_approved' | 'dossier_rejected' | 'competition_registration_confirmation'
  | 'email_confirmation'| 'new_registration' | 'new_registration_admin' |'registration_approved' | 'bracket_published' | 'tatami_assigned' | 'match_result' | 'password_changed';

export interface EmailAlertPayload {
  alertType: AlertType;
  subject: string;
  title: string;
  body: string;
  details?: Record<string, string>;
  recipientEmail?: string;
  recipientName?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  // Dossier-specific
  complianceScore?: number;
  feedbackSummary?: string;
  rejectionReason?: string;
  nextSteps?: string[];
  complianceBreakdown?: Record<string, number>;
}

/**
 * Sends a role-based email alert via the Supabase Edge Function.
 * Silently swallows errors so UI actions are never blocked by email failures.
 */
export async function sendEmailAlert(payload: EmailAlertPayload): Promise<void> {
  try {
    const supabase = createClient();
    const { error } = await supabase.functions.invoke('send-email-alert', {
      body: payload,
    });
    if (error) {
      console.warn('[EmailAlert] Failed to send alert:', error.message);
    }
  } catch (err) {
    console.warn('[EmailAlert] Unexpected error:', err);
  }
}

// ─── Convenience helpers ──────────────────────────────────────────────────────

/** Fired when a new federation event / competition is created */
export function alertFederationEvent(params: {
  eventName: string;
  eventType: string;
  date: string;
  location: string;
  organizer: string;
}) {
  return sendEmailAlert({
    alertType: 'federation_event',
    subject: `[TKD] Nouvel événement : ${params.eventName}`,
    title: 'Nouvel événement fédéral',
    body: `Un nouvel événement a été créé sur la plateforme TKD. Veuillez consulter les détails ci-dessous.`,
    details: {
      'Événement':    params.eventName,
      'Type':         params.eventType,
      'Date':         params.date,
      'Lieu':         params.location,
      'Organisateur': params.organizer,
    },
  });
}

/** Fired when an athlete / coach / arbitre registers for a formation */
export function alertFormationRegistration(params: {
  formationTitle: string;
  formationType: string;
  startDate: string;
  endDate: string;
  location: string;
  registrantName: string;
  registrantEmail?: string;
}) {
  return sendEmailAlert({
    alertType: 'formation_registration',
    subject: `[TKD] Nouvelle inscription : ${params.formationTitle}`,
    title: 'Inscription à une formation',
    body: `Une nouvelle inscription a été soumise pour la formation suivante.`,
    details: {
      'Formation':   params.formationTitle,
      'Type':        params.formationType,
      'Début':       params.startDate,
      'Fin':         params.endDate,
      'Lieu':        params.location,
      'Inscrit':     params.registrantName,
    },
  });
}

/** Fired when an arbitre is assigned to a competition */
export function alertDesignationAssignment(params: {
  arbitreName: string;
  arbitreEmail?: string;
  competition: string;
  role: string;
  date: string;
  location: string;
  assignedBy: string;
}) {
  return sendEmailAlert({
    alertType: 'designation_assignment',
    subject: `[TKD] Désignation : ${params.competition}`,
    title: 'Désignation d\'arbitre',
    body: `Une désignation d'arbitre a été effectuée pour la compétition suivante.`,
    details: {
      'Arbitre':      params.arbitreName,
      'Compétition':  params.competition,
      'Rôle':         params.role,
      'Date':         params.date,
      'Lieu':         params.location,
      'Assigné par':  params.assignedBy,
    },
    recipientEmail: params.arbitreEmail,
    recipientName:  params.arbitreName,
  });
}

/** Fired when a competition date / location is modified */
export function alertScheduleChange(params: {
  competitionName: string;
  changeType: string;
  oldValue: string;
  newValue: string;
  updatedBy: string;
}) {
  return sendEmailAlert({
    alertType: 'schedule_change',
    subject: `[TKD] Modification calendrier : ${params.competitionName}`,
    title: 'Modification du calendrier',
    body: `Le calendrier d'une compétition a été modifié. Veuillez prendre note des changements.`,
    details: {
      'Compétition':    params.competitionName,
      'Modification':   params.changeType,
      'Ancienne valeur': params.oldValue,
      'Nouvelle valeur': params.newValue,
      'Modifié par':    params.updatedBy,
    },
  });
}

/** Fired when an athlete is certified for a new belt rank */
export function alertAthleteCertified(params: {
  athleteName: string;
  licenseNo: string;
  club: string;
  previousBelt: string;
  newBelt: string;
  examDate: string;
  certifiedBy: string;
}) {
  return sendEmailAlert({
    alertType: 'athlete_certified',
    subject: `[TKD] Certification ceinture : ${params.athleteName}`,
    title: 'Certification d\'athlète',
    body: `Un athlète vient d'être certifié pour un nouveau grade de ceinture.`,
    details: {
      'Athlète':          params.athleteName,
      'Licence':          params.licenseNo,
      'Club':             params.club,
      'Ceinture précédente': params.previousBelt,
      'Nouvelle ceinture': params.newBelt,
      'Date d\'examen':   params.examDate || '—',
      'Certifié par':     params.certifiedBy || '—',
    },
  });
}

/** Fired when a grade passage is approved */
export function alertGradePassageApproved(params: {
  candidateName: string;
  licenseNo: string;
  club: string;
  currentBelt: string;
  targetBelt: string;
  examDate: string;
  approvedBy: string;
}) {
  return sendEmailAlert({
    alertType: 'grade_passage_approved',
    subject: `[TKD] Passage de grade approuvé : ${params.candidateName}`,
    title: 'Passage de grade approuvé',
    body: `Un passage de grade a été approuvé dans le workflow fédéral.`,
    details: {
      'Candidat':         params.candidateName,
      'Licence':          params.licenseNo,
      'Club':             params.club,
      'Ceinture actuelle': params.currentBelt,
      'Ceinture visée':   params.targetBelt,
      'Date d\'examen':   params.examDate,
      'Approuvé par':     params.approvedBy,
    },
  });
}

// ─── New notification helpers ─────────────────────────────────────────────────

/** Fired when an athlete/club submits an event registration — confirmation sent to registrant */
export function alertEventRegistrationConfirmation(params: {
  registrantName: string;
  registrantEmail: string;
  eventName: string;
  eventType: string;
  eventDate: string;
  eventLocation: string;
  registrantType: 'athlete' | 'club';
  licenseNumber?: string;
  clubName?: string;
}) {
  return sendEmailAlert({
    alertType: 'event_registration_confirmation',
    subject: `[TKD] Confirmation d'inscription : ${params.eventName}`,
    title: 'Inscription reçue',
    body: `Votre demande d'inscription a bien été reçue. Elle sera traitée par les organisateurs et vous recevrez une confirmation définitive prochainement.`,
    details: {
      'Événement':          params.eventName,
      'Type':               params.eventType,
      'Date':               params.eventDate,
      'Lieu':               params.eventLocation,
      'Inscrit':            params.registrantName,
      'Type d\'inscription': params.registrantType === 'athlete' ? 'Athlète individuel' : 'Club / Équipe',
      ...(params.licenseNumber ? { 'N° Licence': params.licenseNumber } : {}),
      ...(params.clubName ? { 'Club': params.clubName } : {}),
      'Statut':             'En attente de validation',
    },
    recipientEmail: params.registrantEmail,
    recipientName:  params.registrantName,
  });
}

/** Fired when a payment is confirmed — sends receipt to athlete/club */
export function alertPaymentReceipt(params: {
  recipientName: string;
  recipientEmail: string;
  receiptNumber: string;
  label: string;
  amount: number;
  paymentMethod: string;
  paidDate: string;
  eventName?: string;
  clubName?: string;
}) {
  return sendEmailAlert({
    alertType: 'payment_receipt',
    subject: `[TKD] Reçu de paiement N°${params.receiptNumber}`,
    title: 'Reçu de paiement',
    body: `Votre paiement a été enregistré avec succès. Veuillez conserver cet email comme preuve de paiement.`,
    details: {
      'N° Reçu':          params.receiptNumber,
      'Libellé':          params.label,
      'Montant':          formatCurrencyXOF(params.amount),
      'Mode de paiement': params.paymentMethod,
      'Date de paiement': params.paidDate,
      ...(params.eventName ? { 'Événement': params.eventName } : {}),
      ...(params.clubName ? { 'Club': params.clubName } : {}),
      'Bénéficiaire':     params.recipientName,
    },
    recipientEmail: params.recipientEmail,
    recipientName:  params.recipientName,
  });
}

/** Fired when an official is summoned to a competition */
export function alertOfficialSummons(params: {
  officialName: string;
  officialEmail: string;
  officialRole: string;
  competitionName: string;
  competitionDate: string;
  competitionLocation: string;
  reportTime: string;
  assignedTatami?: number;
  assignedSession?: string;
  assignedBy?: string;
}) {
  return sendEmailAlert({
    alertType: 'official_summons',
    subject: `[TKD] Convocation officielle : ${params.competitionName}`,
    title: 'Convocation officielle',
    body: `Vous êtes convoqué(e) en tant qu'officiel pour la compétition suivante. Veuillez confirmer votre présence.`,
    details: {
      'Officiel':          params.officialName,
      'Rôle':              params.officialRole,
      'Compétition':       params.competitionName,
      'Date':              params.competitionDate,
      'Lieu':              params.competitionLocation,
      'Heure de rapport':  params.reportTime,
      ...(params.assignedTatami ? { 'Tatami assigné': `Tatami ${params.assignedTatami}` } : {}),
      ...(params.assignedSession ? { 'Session': params.assignedSession } : {}),
      ...(params.assignedBy ? { 'Convoqué par': params.assignedBy } : {}),
    },
    recipientEmail: params.officialEmail,
    recipientName:  params.officialName,
  });
}

/** Fired when a match score/winner is recorded — notifies coaches and federation */
export function alertMatchAssignment(params: {
  competitionName: string;
  category: string;
  stage: string;
  athleteRedName: string;
  athleteBlueName: string;
  scoreRed: number;
  scoreBlue: number;
  winnerName?: string;
  recordedBy?: string;
}) {
  return sendEmailAlert({
    alertType: 'match_assignment',
    subject: `[TKD] Résultat de match : ${params.competitionName} — ${params.category}`,
    title: 'Résultat de match enregistré',
    body: `Un résultat de match a été enregistré pour la compétition suivante.`,
    details: {
      'Compétition':  params.competitionName,
      'Catégorie':    params.category,
      'Phase':        params.stage,
      'Athlète Rouge': `${params.athleteRedName} — ${params.scoreRed} pts`,
      'Athlète Bleu':  `${params.athleteBlueName} — ${params.scoreBlue} pts`,
      ...(params.winnerName ? { 'Vainqueur': params.winnerName } : {}),
      ...(params.recordedBy ? { 'Enregistré par': params.recordedBy } : {}),
    },
  });
}

/** Fired to remind coaches and athletes of an upcoming training session */
export function alertTrainingReminder(params: {
  formationTitle: string;
  formationType: string;
  startDate: string;
  location: string;
  instructor: string;
  daysUntil: number;
  recipientEmail?: string;
  recipientName?: string;
}) {
  return sendEmailAlert({
    alertType: 'training_reminder',
    subject: `[TKD] Rappel : ${params.formationTitle} dans ${params.daysUntil} jour(s)`,
    title: 'Rappel d\'entraînement',
    body: `Rappel : une session de formation/entraînement approche. Veuillez confirmer votre présence si ce n'est pas encore fait.`,
    details: {
      'Formation':     params.formationTitle,
      'Type':          params.formationType,
      'Date de début': params.startDate,
      'Lieu':          params.location,
      'Formateur':     params.instructor,
      'Dans':          `${params.daysUntil} jour(s)`,
    },
    recipientEmail: params.recipientEmail,
    recipientName:  params.recipientName,
  });
}

/** Fired when an athlete's club or status changes — notifies federation, ligue, club, coach */
export function alertRosterChange(params: {
  athleteName: string;
  licenseNo: string;
  changeType: 'transfer' | 'status_change' | 'belt_update';
  previousValue: string;
  newValue: string;
  effectiveDate: string;
  updatedBy: string;
}) {
  const changeLabels: Record<string, string> = {
    transfer:      'Transfert de club',
    status_change: 'Changement de statut',
    belt_update:   'Mise à jour de ceinture',
  };
  return sendEmailAlert({
    alertType: 'roster_change',
    subject: `[TKD] Modification effectif : ${params.athleteName} — ${changeLabels[params.changeType]}`,
    title: 'Modification de l\'effectif',
    body: `Une modification a été effectuée dans l'effectif fédéral. Veuillez prendre note des changements ci-dessous.`,
    details: {
      'Athlète':          params.athleteName,
      'Licence':          params.licenseNo,
      'Type de modification': changeLabels[params.changeType],
      'Valeur précédente': params.previousValue,
      'Nouvelle valeur':  params.newValue,
      'Date d\'effet':    params.effectiveDate,
      'Modifié par':      params.updatedBy,
    },
  });
}

/** Fired when an athlete self-registers for a public competition — sends TKD code + category details + deadline reminder */
export function alertCompetitionRegistrationConfirmation(params: {
  athleteName: string;
  athleteEmail: string;
  competitionName: string;
  competitionType: string;
  competitionDate: string;
  competitionCity?: string;
  categoryName: string;
  beltGrade?: string;
  weight?: string;
  clubName?: string;
  confirmationCode: string;
  registrationDeadline?: string;
  entryFee?: number;
}) {
  return sendEmailAlert({
    alertType: 'competition_registration_confirmation',
    subject: `[TKD365 pro] Confirmation d'inscription — ${params.confirmationCode}`,
    title: 'Inscription compétition confirmée',
    body: `Votre inscription à la compétition a bien été reçue. Conservez votre code TKD ci-dessous — il vous sera demandé lors de la vérification sur place.`,
    details: {
      'Code TKD':         params.confirmationCode,
      'Compétition':      params.competitionName,
      'Discipline':       params.competitionType,
      'Date':             params.competitionDate,
      ...(params.competitionCity ? { 'Lieu': params.competitionCity } : {}),
      'Catégorie':        params.categoryName,
      ...(params.beltGrade ? { 'Grade': params.beltGrade } : {}),
      ...(params.weight ? { 'Poids déclaré': `${params.weight} kg` } : {}),
      ...(params.clubName ? { 'Club': params.clubName } : {}),
      ...(params.registrationDeadline ? { 'Clôture inscriptions': params.registrationDeadline } : {}),
      ...(params.entryFee && params.entryFee > 0 ? { 'Frais d\'inscription': `${params.entryFee} FCFA` } : {}),
      'Statut':           'En attente de validation fédérale',
    },
    recipientEmail: params.athleteEmail,
    recipientName:  params.athleteName,
    ctaLabel: 'Voir mes inscriptions',
    ctaUrl: getSiteUrl('/event-showcase'),
  });
}

// ─── Dossier review email helpers ─────────────────────────────────────────────

/** Fired when a club dossier is approved by federation staff */
export function alertDossierApproved(params: {
  contactName: string;
  contactEmail: string;
  clubName: string;
  competitionName: string;
  complianceScore: number;
  feedback?: string;
  complianceBreakdown?: Record<string, number>;
  reviewedBy?: string;
}) {
  const nextSteps = [
    'Vérifiez votre espace club pour consulter le détail de la validation.',
    'Assurez-vous que tous les paiements restants sont réglés avant la date limite.',
    'Préparez vos athlètes et encadrants pour la compétition.',
    `Contactez la fédération en cas de question : ${COUNTRY_PROFILE.federation.email}`,
  ];

  return sendEmailAlert({
    alertType: 'dossier_approved',
    subject: `[TKD] ✅ Dossier approuvé — ${params.competitionName}`,
    title: 'Dossier de participation approuvé',
    body: `Bonjour ${params.contactName},\n\nNous avons le plaisir de vous informer que le dossier de participation du club ${params.clubName} pour la compétition "${params.competitionName}" a été examiné et validé par la fédération.`,
    details: {
      'Club':          params.clubName,
      'Compétition':   params.competitionName,
      'Score global':  `${params.complianceScore}%`,
      'Décision':      '✅ Approuvé',
      ...(params.reviewedBy ? { 'Examiné par': params.reviewedBy } : {}),
    },
    recipientEmail: params.contactEmail,
    recipientName:  params.contactName,
    complianceScore: params.complianceScore,
    feedbackSummary: params.feedback,
    complianceBreakdown: params.complianceBreakdown,
    nextSteps,
    ctaLabel: 'Accéder à mon espace club',
    ctaUrl: getSiteUrl('/club-overview'),
  });
}

/** Fired when a club dossier is rejected by federation staff */
export function alertDossierRejected(params: {
  contactName: string;
  contactEmail: string;
  clubName: string;
  competitionName: string;
  complianceScore: number;
  feedback?: string;
  rejectionReason?: string;
  complianceBreakdown?: Record<string, number>;
  reviewedBy?: string;
}) {
  const nextSteps = [
    'Consultez attentivement les motifs de rejet indiqués dans cet email.',
    'Corrigez les points de non-conformité identifiés (documents manquants, participants, frais).',
    'Soumettez un dossier corrigé depuis votre espace club avant la date limite.',
    `Pour toute question, contactez la fédération : ${COUNTRY_PROFILE.federation.email}`,
  ];

  return sendEmailAlert({
    alertType: 'dossier_rejected',
    subject: `[TKD] ❌ Dossier rejeté — ${params.competitionName}`,
    title: 'Dossier de participation rejeté',
    body: `Bonjour ${params.contactName},\n\nNous vous informons que le dossier de participation du club ${params.clubName} pour la compétition "${params.competitionName}" n'a pas pu être validé en l'état. Veuillez consulter les détails ci-dessous et soumettre un dossier corrigé.`,
    details: {
      'Club':          params.clubName,
      'Compétition':   params.competitionName,
      'Score global':  `${params.complianceScore}%`,
      'Décision':      '❌ Rejeté',
      ...(params.reviewedBy ? { 'Examiné par': params.reviewedBy } : {}),
    },
    recipientEmail: params.contactEmail,
    recipientName:  params.contactName,
    complianceScore: params.complianceScore,
    feedbackSummary: params.feedback,
    rejectionReason: params.rejectionReason,
    complianceBreakdown: params.complianceBreakdown,
    nextSteps,
    ctaLabel: 'Corriger mon dossier',
    ctaUrl: getSiteUrl('/club-competition-registration'),
  });
}

// ─── Bracket Approval email helpers ──────────────────────────────────────────

/** Fired when a bracket / results table is approved by federation staff */
export function alertBracketApproved(params: {
  competitionName: string;
  discipline: string;
  category: string;
  reviewedBy: string;
  publishedAt: string;
  recipientEmail?: string;
  recipientName?: string;
}) {
  return sendEmailAlert({
    alertType: 'dossier_approved',
    subject: `[TKD] ✅ Tableau approuvé — ${params.competitionName} · ${params.category}`,
    title: 'Tableau de résultats approuvé',
    body: `Le tableau de résultats pour la compétition ci-dessous a été examiné et approuvé. Les résultats sont désormais officiels et publiés.`,
    details: {
      'Compétition':  params.competitionName,
      'Discipline':   params.discipline,
      'Catégorie':    params.category,
      'Décision':     '✅ Approuvé & Publié',
      'Approuvé par': params.reviewedBy,
      'Date':         params.publishedAt,
    },
    recipientEmail: params.recipientEmail,
    recipientName:  params.recipientName,
    ctaLabel: 'Voir les résultats',
    ctaUrl: getSiteUrl('/competition-results'),
  });
}

/** Fired when a bracket / results table is rejected by federation staff */
export function alertBracketRejected(params: {
  competitionName: string;
  discipline: string;
  category: string;
  reviewedBy: string;
  notes?: string;
  recipientEmail?: string;
  recipientName?: string;
}) {
  return sendEmailAlert({
    alertType: 'dossier_rejected',
    subject: `[TKD] ❌ Tableau rejeté — ${params.competitionName} · ${params.category}`,
    title: 'Tableau de résultats rejeté',
    body: `Le tableau de résultats pour la compétition ci-dessous a été examiné et rejeté. Veuillez corriger les anomalies signalées et soumettre à nouveau.`,
    details: {
      'Compétition':  params.competitionName,
      'Discipline':   params.discipline,
      'Catégorie':    params.category,
      'Décision':     '❌ Rejeté',
      'Rejeté par':   params.reviewedBy,
      ...(params.notes ? { 'Motif': params.notes } : {}),
    },
    recipientEmail: params.recipientEmail,
    recipientName:  params.recipientName,
    ctaLabel: 'Accéder à la validation',
    ctaUrl: getSiteUrl('/bracket-approval-gate'),
  });
}

/** Fired when a new competition event is created — notifies clubs, coaches, athletes */
export function alertCompetitionNotification(params: {
  competitionName: string;
  competitionType: string;
  date: string;
  location: string;
  registrationDeadline?: string;
  organizer: string;
  recipientEmail?: string;
  recipientName?: string;
}) {
  return sendEmailAlert({
    alertType: 'federation_event',
    subject: `[TKD365 pro] Nouvelle compétition : ${params.competitionName}`,
    title: 'Nouvelle compétition annoncée',
    body: `Une nouvelle compétition vient d'être publiée sur la plateforme TKD365 pro. Consultez les détails ci-dessous et inscrivez-vous avant la date limite.`,
    details: {
      'Compétition':  params.competitionName,
      'Type':         params.competitionType,
      'Date':         params.date,
      'Lieu':         params.location,
      ...(params.registrationDeadline ? { 'Clôture inscriptions': params.registrationDeadline } : {}),
      'Organisateur': params.organizer,
    },
    recipientEmail: params.recipientEmail,
    recipientName:  params.recipientName,
    ctaLabel: 'Voir les compétitions',
    ctaUrl: getSiteUrl('/competitions-publiques'),
  });
}

// ─── Email Confirmation & New Registration helpers ────────────────────────────

/**
 * Sends an email confirmation link to a newly registered member.
 * Called after Supabase auth.signUp() — the verificationUrl is the Supabase magic link.
 */
export function alertEmailConfirmation(params: {
  memberName: string;
  memberEmail: string;
  memberRole?: string;
  verificationUrl?: string;
}) {
  return sendEmailAlert({
    alertType: 'email_confirmation',
    subject: `[TKD365 pro] ✉️ Confirmez votre adresse e-mail`,
    title: 'Confirmation d\'adresse e-mail',
    body: `Bonjour ${params.memberName},\n\nMerci de vous être inscrit(e) sur la plateforme TKD365 pro. Veuillez confirmer votre adresse e-mail pour activer votre compte.`,
    recipientEmail: params.memberEmail,
    recipientName: params.memberName,
    memberRole: params.memberRole,
    verificationUrl: params.verificationUrl ?? getSiteUrl('/auth/callback'),
    ctaLabel: 'Confirmer mon adresse e-mail',
    ctaUrl: params.verificationUrl ?? getSiteUrl('/auth/callback'),
  } as any);
}

/** Fired after the account owner successfully changes their password */
export function alertPasswordChanged(params: {
  recipientEmail: string;
}) {
  return sendEmailAlert({
    alertType: 'password_changed',
    subject: '[TKD365 pro] Votre mot de passe a été modifié',
    title: 'Modification du mot de passe',
    body: "Le mot de passe associé à votre compte TKD365 pro vient d’être modifié. Si vous n’êtes pas à l’origine de cette action, contactez immédiatement l’administration pour sécuriser votre compte.",
    recipientEmail: params.recipientEmail,
    ctaLabel: 'Accéder à mon compte',
    ctaUrl: getSiteUrl('/sign-up-login-screen'),
  });
}

/**
 * Sends a welcome / registration confirmation email to a new member.
 * Also notifies the federation admin about the new registration.
 */
export async function alertNewRegistration(params: {
  memberName: string;
  memberEmail: string;
  memberRole: string;
  clubName?: string;
  notifyAdmin?: boolean;
}): Promise<void> {
  try {
    await fetch('/api/email/registration-welcome', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        memberName: params.memberName,
        memberEmail: params.memberEmail,
        memberRole: params.memberRole,
        clubName: params.clubName,
        notifyAdmin: params.notifyAdmin ?? true,
      }),
    });
  } catch (err) {
    console.warn('[EmailAlert] alertNewRegistration failed:', err);
  }
}

// ─── Medalist result notification ─────────────────────────────────────────────

/**
 * Fired after competition_final_results are published.
 * Sends a personalised medal result email to a medalist athlete (rank 1, 2, 3).
 * Uses the /api/email/competition-notification route in 'medalist' mode.
 */
export async function alertMedalistResult(params: {
  athleteName: string;
  athleteEmail?: string;
  competitionName: string;
  categoryName: string;
  eventType: string;
  finalRank: number;
  medal: 'gold' | 'silver' | 'bronze';
  rankingPointsAwarded?: number;
  competitionDate?: string;
}): Promise<void> {
  try {
    await fetch('/api/email/competition-notification', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'medalist',
        athleteName: params.athleteName,
        athleteEmail: params.athleteEmail,
        competitionName: params.competitionName,
        categoryName: params.categoryName,
        eventType: params.eventType,
        finalRank: params.finalRank,
        medal: params.medal,
        rankingPointsAwarded: params.rankingPointsAwarded,
        competitionDate: params.competitionDate,
      }),
    });
  } catch (err) {
    console.warn('[EmailAlert] alertMedalistResult failed:', err);
  }
}
