import { NextRequest, NextResponse } from '../../next-server';
import { createClient } from '../../supabaseServer';
import { configuredReminderOrigin, validCronCredentials } from './reminder-delivery';
export { configuredReminderOrigin, dispatchClaimedBatch } from './reminder-delivery';

type Client = Awaited<ReturnType<typeof createClient>>;
/** No HTTP self-call, no forwarding cookies, no service key. The actor is
 * verified on the exact client passed to each handler, independently of the
 * transport secret. A token must be issued/rotated by the authorized operator. */
export async function runReminderCron(req: NextRequest, windows: number[], handler: (req: NextRequest, client: Client, bearer?: string)=>Promise<Response>) {
  const credentials = validCronCredentials(req.headers,process.env);
  if (!credentials || !process.env.SITE_URL) return NextResponse.json({success:false,error:'Identité et configuration cron requises.'},{status:401});
  try {
    configuredReminderOrigin();
    const client = await createClient(credentials.bearer);
    const {data,error} = await client.auth.getUser(credentials.bearer);
    if(error || data?.user?.id!==credentials.userId) return NextResponse.json({success:false,error:'Identité cron non vérifiée.'},{status:403});
    const results: Record<string,unknown> = {};
    for(const windowDays of windows) {
      const input = new NextRequest('https://tkd365-cron.invalid/',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({windowDays})});
      const res = await handler(input,client,credentials.bearer);
      const data = await res.json() as {success?: boolean; sent?: number; skipped?: number} | null;
      if (!res.ok || data?.success !== true || (data.sent !== undefined && (!Number.isSafeInteger(data.sent) || data.sent<0)) || (data.skipped !== undefined && (!Number.isSafeInteger(data.skipped) || data.skipped<0))) return NextResponse.json({success:false,error:'Exécution de rappel non confirmée.',results},{status:502});
      // Cron responses contain counts only; no personal data returned.
      results['window_'+windowDays]={sent:data.sent??0,skipped:data.skipped??0};
    }
    return NextResponse.json({success:true,triggeredAt:new Date().toISOString(),results});
  } catch {
    return NextResponse.json({success:false,error:'Exécution de rappel non confirmée.'},{status:502});
  }
}
