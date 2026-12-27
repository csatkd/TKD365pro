import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';
import { enforceRoutePolicy } from '../../../routeAuth';
import { parsePssScorePayload, processPssFeed } from './payload';

/** Preserve the router policy and enforce it again at the write-handler boundary. */
export async function POST(req: NextRequest) {
  const denied = await enforceRoutePolicy(req, 'pss_webhook');
  if (denied) return denied;
  let body: unknown;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 }); }
  const parsed = parsePssScorePayload(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  try {
    const result = await processPssFeed(await createClient(), parsed.value);
    return NextResponse.json(result.body, { status: result.status });
  } catch {
    console.error('[PSS Webhook] Unexpected processing error');
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
export async function GET() {
  return NextResponse.json({
    status: 'ok', endpoint: '/api/pss/webhook', method: 'POST',
    description: 'Competition-scoped PSS live scoring webhook',
    payload_schema: {
      competition_id: 'string (UUID, required)', tatami_number: 'positive integer (required)',
      pss_source: '"daedo" | "kpnp" | "manual" (default daedo)',
      red_score: 'nonnegative integer (required)', blue_score: 'nonnegative integer (required)',
      red_gam_jeom: 'nonnegative integer (required)', blue_gam_jeom: 'nonnegative integer (required)',
      time_remaining_secs: 'nonnegative integer (optional)', round_number: 'positive integer (default 1)',
      is_active: 'boolean (default true)', api_key: 'authentication via existing policy; prefer x-api-key header',
    },
    integration_notes: {
      scope: 'Specify the competition UUID and exactly one accessible tatami session.',
      synchronization: 'Check synchronized in the response; false means no confirmed scoreboard update.',
      privacy: 'Only validated scoring fields are recorded; arbitrary raw_payload is discarded.',
    },
  });
}
