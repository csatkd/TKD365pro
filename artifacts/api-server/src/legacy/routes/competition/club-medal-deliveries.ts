import { randomUUID } from 'node:crypto';

const DELIVERY_TABLE = 'competition_notification_deliveries';
const CLAIM_TABLE = 'competition_notification_claims';
const DELIVERY_TYPE = 'club_medal_summary';
const CLAIM_LEASE_MS = 5 * 60 * 1000;
const EMAIL_ATTEMPTS_PER_RUN = 2;

type EmailInvokeResult = {
  data?: { success?: boolean; message?: string; emailId?: string } | null;
  error?: unknown;
};

export interface ClubMedalDeliveryInput {
  recipientUserId: string;
  recipientEmail?: string | null;
  inAppPayload: Record<string, unknown>;
  emailPayload?: Record<string, unknown> | null;
}

interface DeliveryRow {
  id: string;
  competition_id: string;
  recipient_user_id: string;
  recipient_email: string | null;
  channel: 'in_app' | 'email';
  payload: Record<string, unknown>;
}

class EmailDeliveryError extends Error {
  constructor(message: string, readonly attempts: number) {
    super(message);
    this.name = 'EmailDeliveryError';
  }
}

export interface ClubMedalDeliveryResult {
  inAppSent: number;
  inAppFailed: number;
  emailsSent: number;
  emailsFailed: number;
  emailsRetried: number;
  didWork: boolean;
  alreadySent: boolean;
  inProgress: boolean;
  skippedLegacyMarker: boolean;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return 'Erreur inconnue pendant la livraison';
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function invokeEmailWithRetry(
  invoke: (payload: Record<string, unknown>) => Promise<EmailInvokeResult>,
  payload: Record<string, unknown>,
  wait: (ms: number) => Promise<void> = delay,
): Promise<{ attempts: number; emailId: string | null }> {
  let lastError: unknown = new Error('Le service email n’a pas confirmé la livraison');

  for (let attempt = 1; attempt <= EMAIL_ATTEMPTS_PER_RUN; attempt++) {
    try {
      const result = await invoke(payload);
      if (result.error) throw result.error;
      if (result.data?.success !== true) {
        throw new Error(result.data?.message ?? 'Le service email a refusé la livraison');
      }
      return { attempts: attempt, emailId: result.data.emailId ?? null };
    } catch (error) {
      lastError = error;
      if (attempt < EMAIL_ATTEMPTS_PER_RUN) await wait(250);
    }
  }

  throw new EmailDeliveryError(errorMessage(lastError), EMAIL_ATTEMPTS_PER_RUN);
}

function toDeliveryRows(competitionId: string, deliveries: ClubMedalDeliveryInput[]) {
  const rows = [];
  for (const delivery of deliveries) {
    rows.push({
      competition_id: competitionId,
      recipient_user_id: delivery.recipientUserId,
      recipient_email: null,
      notification_type: DELIVERY_TYPE,
      channel: 'in_app',
      payload: delivery.inAppPayload,
      status: 'pending',
    });
    if (delivery.recipientEmail && delivery.emailPayload) {
      rows.push({
        competition_id: competitionId,
        recipient_user_id: delivery.recipientUserId,
        recipient_email: delivery.recipientEmail,
        notification_type: DELIVERY_TYPE,
        channel: 'email',
        payload: delivery.emailPayload,
        status: 'pending',
      });
    }
  }
  return rows;
}

export async function ensureClubMedalDeliveryJournal(supabase: any, competitionId: string): Promise<void> {
  for (const table of [DELIVERY_TABLE, CLAIM_TABLE]) {
    const { error } = await supabase
      .from(table)
      .select('competition_id')
      .eq('competition_id', competitionId)
      .eq('notification_type', DELIVERY_TYPE)
      .limit(1);
    if (error) {
      throw new Error(`Le journal ou la réservation des notifications de médailles est indisponible. Appliquez le correctif SQL Supabase : ${error.message}`);
    }
  }
}

async function reserveClubMedalSummary(supabase: any, competitionId: string) {
  const now = new Date();
  const claimedAt = now.toISOString();
  const claimToken = randomUUID();
  const leaseExpiresAt = new Date(now.getTime() + CLAIM_LEASE_MS).toISOString();

  const { error: reservationError } = await supabase
    .from(CLAIM_TABLE)
    .upsert(
      {
        competition_id: competitionId,
        notification_type: DELIVERY_TYPE,
        status: 'pending',
      },
      {
        onConflict: 'competition_id,notification_type',
        ignoreDuplicates: true,
      },
    );
  if (reservationError) throw new Error(`Impossible de préparer la réservation du bilan : ${reservationError.message}`);

  const claimFields = {
    status: 'sending',
    claim_token: claimToken,
    lease_expires_at: leaseExpiresAt,
    last_error: null,
    updated_at: claimedAt,
  };
  const { data: readyClaims, error: readyClaimError } = await supabase
    .from(CLAIM_TABLE)
    .update(claimFields)
    .eq('competition_id', competitionId)
    .eq('notification_type', DELIVERY_TYPE)
    .in('status', ['pending', 'failed'])
    .select('status, claim_token');
  if (readyClaimError) throw new Error(`Impossible de réserver le bilan à livrer : ${readyClaimError.message}`);

  let claim = (readyClaims ?? [])[0];
  if (!claim) {
    const { data: expiredClaims, error: expiredClaimError } = await supabase
      .from(CLAIM_TABLE)
      .update(claimFields)
      .eq('competition_id', competitionId)
      .eq('notification_type', DELIVERY_TYPE)
      .eq('status', 'sending')
      .lt('lease_expires_at', claimedAt)
      .select('status, claim_token');
    if (expiredClaimError) throw new Error(`Impossible de reprendre la réservation expirée : ${expiredClaimError.message}`);
    claim = (expiredClaims ?? [])[0];
  }

  if (claim?.claim_token === claimToken) {
    return { claimed: true, alreadySent: false, inProgress: false, claimToken };
  }

  const { data: currentClaim, error: currentClaimError } = await supabase
    .from(CLAIM_TABLE)
    .select('status')
    .eq('competition_id', competitionId)
    .eq('notification_type', DELIVERY_TYPE)
    .limit(1);
  if (currentClaimError) throw new Error(`Impossible de vérifier la réservation du bilan : ${currentClaimError.message}`);
  const status = currentClaim?.[0]?.status;
  return {
    claimed: false,
    alreadySent: status === 'sent',
    inProgress: status === 'sending',
    claimToken: null,
  };
}

async function finishClubMedalSummaryClaim(
  supabase: any,
  competitionId: string,
  claimToken: string,
  sent: boolean,
) {
  const { error } = await supabase
    .from(CLAIM_TABLE)
    .update({
      status: sent ? 'sent' : 'failed',
      claim_token: null,
      lease_expires_at: null,
      completed_at: sent ? new Date().toISOString() : null,
      last_error: sent ? null : 'Une ou plusieurs livraisons du bilan ont échoué',
      updated_at: new Date().toISOString(),
    })
    .eq('competition_id', competitionId)
    .eq('notification_type', DELIVERY_TYPE)
    .eq('status', 'sending')
    .eq('claim_token', claimToken);
  if (error) throw new Error(`Impossible de terminer la réservation du bilan : ${error.message}`);
}

async function updateDelivery(supabase: any, deliveryId: string, update: Record<string, unknown>) {
  const { error } = await supabase
    .from(DELIVERY_TABLE)
    .update({ ...update, updated_at: new Date().toISOString() })
    .eq('id', deliveryId)
    .eq('status', 'sending');
  if (error) throw new Error(`Impossible d’enregistrer l’état de livraison : ${error.message}`);
}

async function deliverInApp(supabase: any, row: DeliveryRow) {
  const { data: existingNotification, error: lookupError } = await supabase
    .from('notifications')
    .select('id')
    .eq('user_id', row.recipient_user_id)
    .eq('source_type', 'competition_club_medal_summary')
    .eq('source_id', row.competition_id)
    .limit(1);

  if (lookupError) throw new Error(lookupError.message);

  if (!(existingNotification ?? []).length) {
    const { error: insertError } = await supabase.from('notifications').insert({
      ...row.payload,
      user_id: row.recipient_user_id,
      source_type: 'competition_club_medal_summary',
      source_id: row.competition_id,
    });
    if (insertError) throw new Error(insertError.message);
  }
}

async function deliverEmail(supabase: any, row: DeliveryRow, wait?: (ms: number) => Promise<void>) {
  return invokeEmailWithRetry(
    (payload) => supabase.functions.invoke('send-email-alert', { body: payload }),
    row.payload,
    wait,
  );
}

export async function dispatchClubMedalDeliveries(
  supabase: any,
  competitionId: string,
  deliveries: ClubMedalDeliveryInput[],
  options: { wait?: (ms: number) => Promise<void> } = {},
): Promise<ClubMedalDeliveryResult> {
  const result: ClubMedalDeliveryResult = {
    inAppSent: 0,
    inAppFailed: 0,
    emailsSent: 0,
    emailsFailed: 0,
    emailsRetried: 0,
    didWork: false,
    alreadySent: false,
    inProgress: false,
    skippedLegacyMarker: false,
  };
  const rows = toDeliveryRows(competitionId, deliveries);

  const { data: history, error: historyError } = await supabase
    .from(DELIVERY_TABLE)
    .select('id, status, channel')
    .eq('competition_id', competitionId)
    .eq('notification_type', DELIVERY_TYPE);
  if (historyError) {
    throw new Error(`Le journal des notifications de médailles est indisponible. Appliquez le correctif SQL Supabase : ${historyError.message}`);
  }

  if (!rows.length) return result;
  // Do not retry old deliveries to managers who are no longer eligible.
  const eligibleIds = [...new Set(deliveries.map((delivery) => delivery.recipientUserId))];

  if (!(history ?? []).length) {
    const { data: legacyMarker, error: markerError } = await supabase
      .from('competition_workflow_notifications')
      .select('id')
      .eq('competition_id', competitionId)
      .eq('step', 'results')
      .eq('notification_type', DELIVERY_TYPE)
      .limit(1);
    if (markerError) throw new Error(`Impossible de vérifier les anciennes notifications : ${markerError.message}`);
    if ((legacyMarker ?? []).length) {
      result.alreadySent = true;
      result.skippedLegacyMarker = true;
      return result;
    }
  }

  const reservation = await reserveClubMedalSummary(supabase, competitionId);
  if (!reservation.claimed) {
    result.alreadySent = reservation.alreadySent;
    result.inProgress = reservation.inProgress;
    return result;
  }
  const claimToken = reservation.claimToken!;

  if (rows.length) {
    const { error: upsertError } = await supabase.from(DELIVERY_TABLE).upsert(rows, {
      onConflict: 'competition_id,notification_type,recipient_user_id,channel',
      ignoreDuplicates: true,
    });
    if (upsertError) throw new Error(`Impossible de préparer les notifications de médailles : ${upsertError.message}`);

    // Refresh only failed payloads. Existing in-flight and completed deliveries stay immutable.
    for (const row of rows) {
      const { error } = await supabase
        .from(DELIVERY_TABLE)
        .update({
          recipient_email: row.recipient_email,
          payload: row.payload,
          updated_at: new Date().toISOString(),
        })
        .eq('competition_id', competitionId)
        .eq('notification_type', DELIVERY_TYPE)
        .eq('recipient_user_id', row.recipient_user_id)
        .eq('channel', row.channel)
        .eq('status', 'failed');
      if (error) throw new Error(`Impossible d’actualiser une notification à relancer : ${error.message}`);
    }
  }

  const now = new Date();
  const claimedAt = now.toISOString();
  const leaseExpiresAt = new Date(now.getTime() + CLAIM_LEASE_MS).toISOString();
  const claimedRows: DeliveryRow[] = [];
  const selectClaimed = 'id, competition_id, recipient_user_id, recipient_email, channel, payload';

  const { data: readyRows, error: claimError } = await supabase
    .from(DELIVERY_TABLE)
    .update({ status: 'sending', lease_expires_at: leaseExpiresAt, last_error: null, updated_at: claimedAt })
    .eq('competition_id', competitionId)
    .eq('notification_type', DELIVERY_TYPE)
    .in('recipient_user_id', eligibleIds)
    .in('status', ['pending', 'failed'])
    .select(selectClaimed);
  if (claimError) throw new Error(`Impossible de réserver les notifications à livrer : ${claimError.message}`);
  claimedRows.push(...(readyRows ?? []));

  // Recover rows abandoned by a process that stopped while holding its lease.
  const { data: expiredRows, error: expiredClaimError } = await supabase
    .from(DELIVERY_TABLE)
    .update({ status: 'sending', lease_expires_at: leaseExpiresAt, last_error: null, updated_at: claimedAt })
    .eq('competition_id', competitionId)
    .eq('notification_type', DELIVERY_TYPE)
    .eq('status', 'sending')
    .in('recipient_user_id', eligibleIds)
    .lt('lease_expires_at', claimedAt)
    .select(selectClaimed);
  if (expiredClaimError) throw new Error(`Impossible de reprendre les notifications expirées : ${expiredClaimError.message}`);
  claimedRows.push(...(expiredRows ?? []));

  result.didWork = claimedRows.length > 0;
  await Promise.all(claimedRows.map(async (row) => {
    try {
      if (row.channel === 'in_app') {
        await deliverInApp(supabase, row);
        await updateDelivery(supabase, row.id, {
          status: 'sent',
          sent_at: new Date().toISOString(),
          lease_expires_at: null,
          last_error: null,
        });
        result.inAppSent++;
        return;
      }

      const { emailId, attempts } = await deliverEmail(supabase, row, options.wait);
      await updateDelivery(supabase, row.id, {
        status: 'sent',
        sent_at: new Date().toISOString(),
        lease_expires_at: null,
        last_error: null,
        provider_message_id: emailId,
      });
      result.emailsSent++;
      if (attempts > 1) result.emailsRetried++;
    } catch (error) {
      const message = errorMessage(error).slice(0, 1500);
      await updateDelivery(supabase, row.id, {
        status: 'failed',
        lease_expires_at: null,
        last_error: message,
      });
      if (row.channel === 'email') {
        result.emailsFailed++;
        if (error instanceof EmailDeliveryError && error.attempts > 1) result.emailsRetried++;
      }
      else result.inAppFailed++;
      console.error('[club-medal-deliveries] Delivery failed', {
        competitionId,
        recipientId: row.recipient_user_id,
        channel: row.channel,
        error: message,
      });
    }
  }));

  const { data: finalHistory, error: finalHistoryError } = await supabase
    .from(DELIVERY_TABLE)
    .select('status')
    .eq('competition_id', competitionId)
    .eq('notification_type', DELIVERY_TYPE);
  if (finalHistoryError) throw new Error(`Impossible de vérifier le résultat des notifications : ${finalHistoryError.message}`);

  const finalStatuses = (finalHistory ?? []) as Array<{ status: string }>;
  result.alreadySent = finalStatuses.length > 0 && finalStatuses.every((row) => row.status === 'sent');
  await finishClubMedalSummaryClaim(supabase, competitionId, claimToken, result.alreadySent);
  return result;
}
