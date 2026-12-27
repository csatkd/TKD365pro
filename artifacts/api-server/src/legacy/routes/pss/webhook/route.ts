import { NextRequest, NextResponse } from '../../../next-server';
import { authorizePssScoreWrite } from '../../../routeAuth';
import { parsePssScorePayload, processPssFeed } from './payload';

/** Preserve the router policy and enforce it again at the write-handler boundary. */
export async function POST(req: NextRequest) {
  const decision = await authorizePssScoreWrite(req);
  if (!decision.authorized) return decision.response;
  let body: unknown;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 }); }
  const parsed = parsePssScorePayload(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  try {
    const result = await processPssFeed(decision.client, parsed.value);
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
      match_id: 'string (UUID of current match, required for active score)',
      expected_session_version: 'string (exact session updated_at, required for manual active score; optional for hardware)',
      pss_source: '"daedo" | "kpnp" | "manual" (default daedo)',
      red_score: 'nonnegative integer (required)', blue_score: 'nonnegative integer (required)',
      red_gam_jeom: 'nonnegative integer (required)', blue_gam_jeom: 'nonnegative integer (required)',
      time_remaining_secs: 'nonnegative integer (optional)', round_number: 'positive integer (required for active score)',
      is_active: 'boolean (default true)', api_key: 'optional transport credential; never authorizes writes on its own',
    },
    integration_notes: {
      authentication: 'A verified active referee or super-admin Supabase session is mandatory. Use its Bearer JWT; a PSS key alone is insufficient.',
      scope: 'Specify the competition UUID, unique tatami session, current match UUID and exact round. A stale version is rejected or reported as unconfirmed.',
      synchronization: 'Check synchronized in the response; false means no confirmed scoreboard update.',
      privacy: 'Only validated scoring fields are recorded; arbitrary raw_payload is discarded.',
    },
  });
}
