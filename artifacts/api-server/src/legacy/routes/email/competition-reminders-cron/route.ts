import { NextRequest } from '../../../next-server';
import { runReminderCron } from '../reminder-automation';
import { runReminder } from '../competition-registration-reminders/route';

// Scheduled callers use x-cron-secret plus an explicit, pinned user JWT.
export async function GET(req: NextRequest) {
  return runReminderCron(req, [7,3], runReminder);
}
