// Route handlers ported from the original Next.js app/api directory.
// Each entry maps the path under /api to its module and required access policy.
import type { RoutePolicy } from './routeAuth';
import * as registrationDocuments from './routes/documents/access/route';
import * as passwordRecovery from './routes/auth/password-recovery/route';
import * as r1 from './routes/bracket/validate-result/route';
import * as r2 from './routes/coach/send-renewal-reminder/route';
import * as r3 from './routes/competition/auto-advance-bracket/route';
import * as r4 from './routes/competition/auto-advance-status/route';
import * as r5 from './routes/competition/auto-close-registrations/route';
import * as r6 from './routes/competition/auto-distribute-tatami/route';
import * as r7 from './routes/competition/auto-publish/route';
import * as r8 from './routes/competition/auto-seed-brackets/route';
import * as r9 from './routes/competition/compute-club-rankings/route';
import * as r10 from './routes/competition/compute-federal-rankings/route';
import * as reconcileFederal from './routes/competition/reconcile-federal-rankings/route';
import * as postPublicationReview from './routes/competition/post-publication-review/route';
import * as r11 from './routes/competition/workflow-step-notify/route';
import * as r12 from './routes/competition/workflow-transition/route';
import * as r13 from './routes/email/athlete-approval/route';
import * as r14 from './routes/email/belt-exam-invitation/route';
import * as r15 from './routes/email/belt-exam-results/route';
import * as r16 from './routes/email/competition-certificates/route';
import * as r17 from './routes/email/competition-notification/route';
import * as r18 from './routes/email/competition-phase-transition/route';
import * as r19 from './routes/email/competition-registration-reminders/route';
import * as r20 from './routes/email/competition-reminders-cron/route';
import * as r21 from './routes/email/competition-update/route';
import * as r22 from './routes/email/enrollment-confirmed/route';
import * as r23 from './routes/email/event-assignment/route';
import * as r24 from './routes/email/exam-approval-certificates/route';
import * as r25 from './routes/email/expiry-notifications/route';
import * as r26 from './routes/email/invoice-notification/route';
import * as r27 from './routes/email/kyorugi-registration-review/route';
import * as r28 from './routes/email/license-expiry-cron/route';
import * as r29 from './routes/email/license-generated/route';
import * as r30 from './routes/email/match-result/route';
import * as r31 from './routes/email/payment-approved/route';
import * as r32 from './routes/email/registration-welcome/route';
import * as r33 from './routes/email/signup-welcome/route';
import * as r34 from './routes/email/stage-certificate/route';
import * as r35 from './routes/email/tatami-assignment/route';
import * as r36 from './routes/email/test/route';
import * as r37 from './routes/pss/webhook/route';
import * as r38 from './routes/staff/confirm-verification/route';
import * as r39 from './routes/staff/send-verification/route';
import * as scoreConflictArchive from './routes/competition/score-conflict-archive/route';

export interface LegacyRouteEntry {
  path: string;
  mod: Record<string, unknown>;
  policy: RoutePolicy;
}

export const legacyRoutes: LegacyRouteEntry[] = [
  { path: '/documents/access', mod: registrationDocuments, policy: 'authenticated' },
  { path: '/auth/password-recovery', mod: passwordRecovery, policy: 'public' },
  { path: '/bracket/validate-result', mod: r1, policy: 'staff_or_referee' },
  { path: '/coach/send-renewal-reminder', mod: r2, policy: 'staff_or_coach' },
  { path: '/competition/auto-advance-bracket', mod: r3, policy: 'score_entry' },
  { path: '/competition/auto-advance-status', mod: r4, policy: 'staff' },
  { path: '/competition/auto-close-registrations', mod: r5, policy: 'staff_or_cron' },
  { path: '/competition/auto-distribute-tatami', mod: r6, policy: 'staff' },
  { path: '/competition/auto-publish', mod: r7, policy: 'staff' },
  { path: '/competition/auto-seed-brackets', mod: r8, policy: 'staff' },
  { path: '/competition/compute-club-rankings', mod: r9, policy: { GET: 'authenticated', POST: 'staff' } },
  { path: '/competition/compute-federal-rankings', mod: r10, policy: { GET: 'authenticated', POST: 'staff' } },
  { path: '/competition/reconcile-federal-rankings', mod: reconcileFederal, policy: 'staff' },
  { path: '/competition/post-publication-review', mod: postPublicationReview, policy: 'authenticated' },
  { path: '/competition/workflow-step-notify', mod: r11, policy: 'staff' },
  { path: '/competition/workflow-transition', mod: r12, policy: 'staff' },
  { path: '/competition/score-conflict-archive', mod: scoreConflictArchive, policy: 'score_entry' },
  { path: '/email/athlete-approval', mod: r13, policy: 'staff' },
  { path: '/email/belt-exam-invitation', mod: r14, policy: 'staff_or_maitre' },
  { path: '/email/belt-exam-results', mod: r15, policy: 'staff_or_maitre' },
  { path: '/email/competition-certificates', mod: r16, policy: 'staff' },
  { path: '/email/competition-notification', mod: r17, policy: 'staff' },
  { path: '/email/competition-phase-transition', mod: r18, policy: 'staff' },
  { path: '/email/competition-registration-reminders', mod: r19, policy: 'staff_or_cron' },
  { path: '/email/competition-reminders-cron', mod: r20, policy: 'staff_or_cron' },
  { path: '/email/competition-update', mod: r21, policy: 'staff' },
  { path: '/email/enrollment-confirmed', mod: r22, policy: 'staff_or_club' },
  { path: '/email/event-assignment', mod: r23, policy: 'staff' },
  { path: '/email/exam-approval-certificates', mod: r24, policy: 'authenticated' },
  { path: '/email/expiry-notifications', mod: r25, policy: 'staff_or_cron' },
  { path: '/email/invoice-notification', mod: r26, policy: 'staff_or_club' },
  { path: '/email/kyorugi-registration-review', mod: r27, policy: 'staff' },
  { path: '/email/license-expiry-cron', mod: r28, policy: 'staff_or_cron' },
  { path: '/email/license-generated', mod: r29, policy: 'staff' },
  { path: '/email/match-result', mod: r30, policy: 'staff_or_referee' },
  { path: '/email/payment-approved', mod: r31, policy: 'staff' },
  { path: '/email/registration-welcome', mod: r32, policy: 'authenticated' },
  { path: '/email/signup-welcome', mod: r33, policy: 'authenticated' },
  { path: '/email/stage-certificate', mod: r34, policy: 'staff_or_coach' },
  { path: '/email/tatami-assignment', mod: r35, policy: 'staff' },
  { path: '/email/test', mod: r36, policy: 'staff' },
  { path: '/pss/webhook', mod: r37, policy: { GET: 'public', POST: 'pss_webhook' } },
  { path: '/staff/confirm-verification', mod: r38, policy: 'public_token' },
  { path: '/staff/send-verification', mod: r39, policy: 'staff' },
];
