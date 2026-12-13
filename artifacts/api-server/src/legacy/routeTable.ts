// Route handlers ported from the original Next.js app/api directory.
// Each entry maps the path under /api to the module exporting GET/POST/... handlers.
import * as r0 from './routes/ai/chat-completion/route';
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

export const legacyRoutes: [string, Record<string, unknown>][] = [
  ['/ai/chat-completion', r0],
  ['/bracket/validate-result', r1],
  ['/coach/send-renewal-reminder', r2],
  ['/competition/auto-advance-bracket', r3],
  ['/competition/auto-advance-status', r4],
  ['/competition/auto-close-registrations', r5],
  ['/competition/auto-distribute-tatami', r6],
  ['/competition/auto-publish', r7],
  ['/competition/auto-seed-brackets', r8],
  ['/competition/compute-club-rankings', r9],
  ['/competition/compute-federal-rankings', r10],
  ['/competition/workflow-step-notify', r11],
  ['/competition/workflow-transition', r12],
  ['/email/athlete-approval', r13],
  ['/email/belt-exam-invitation', r14],
  ['/email/belt-exam-results', r15],
  ['/email/competition-certificates', r16],
  ['/email/competition-notification', r17],
  ['/email/competition-phase-transition', r18],
  ['/email/competition-registration-reminders', r19],
  ['/email/competition-reminders-cron', r20],
  ['/email/competition-update', r21],
  ['/email/enrollment-confirmed', r22],
  ['/email/event-assignment', r23],
  ['/email/exam-approval-certificates', r24],
  ['/email/expiry-notifications', r25],
  ['/email/invoice-notification', r26],
  ['/email/kyorugi-registration-review', r27],
  ['/email/license-expiry-cron', r28],
  ['/email/license-generated', r29],
  ['/email/match-result', r30],
  ['/email/payment-approved', r31],
  ['/email/registration-welcome', r32],
  ['/email/signup-welcome', r33],
  ['/email/stage-certificate', r34],
  ['/email/tatami-assignment', r35],
  ['/email/test', r36],
  ['/pss/webhook', r37],
  ['/staff/confirm-verification', r38],
  ['/staff/send-verification', r39],
];
