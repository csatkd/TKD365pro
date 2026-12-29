import { NextRequest } from '../../../next-server';
import { runReminderCron } from '../reminder-automation';
import { runReminder } from '../expiry-notifications/route';

// Scheduled callers use x-cron-secret plus an explicit, pinned user JWT.
export async function GET(req: NextRequest) {
  return runReminderCron(req, [7,15,30], runReminder);
}
