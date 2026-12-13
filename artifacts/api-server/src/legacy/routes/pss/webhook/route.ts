// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

/**
 * PSS WAYCHAMP / PSS Daedo Hardware Webhook
 *
 * Accepts POST requests from PSS hardware units with live match scoring data.
 * Inserts into pss_data_feeds and auto-syncs to tatami_sessions for real-time scoreboard display.
 *
 * Expected payload (PSS Daedo / WAYCHAMP format):
 * {
 *   competition_id?: string,
 *   tatami_number: number,
 *   pss_source: "daedo" | "kpnp" | "manual",
 *   red_score: number,
 *   blue_score: number,
 *   red_gam_jeom: number,
 *   blue_gam_jeom: number,
 *   time_remaining_secs?: number,
 *   round_number?: number,
 *   is_active?: boolean,
 *   raw_payload?: object,
 *   api_key?: string   // optional auth token
 * }
 */

const PSS_API_KEY = process.env.PSS_WEBHOOK_API_KEY || '';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    // Optional API key validation (if PSS_WEBHOOK_API_KEY is set)
    if (PSS_API_KEY && body.api_key !== PSS_API_KEY) {
      const authHeader = req.headers.get('x-api-key') || req.headers.get('authorization')?.replace('Bearer ', '');
      if (authHeader !== PSS_API_KEY) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
    }

    const {
      competition_id,
      tatami_number,
      pss_source = 'daedo',
      red_score = 0,
      blue_score = 0,
      red_gam_jeom = 0,
      blue_gam_jeom = 0,
      time_remaining_secs,
      round_number = 1,
      is_active = true,
      raw_payload,
    } = body;

    if (!tatami_number) {
      return NextResponse.json({ error: 'tatami_number is required' }, { status: 400 });
    }

    const supabase = await createClient();

    // 1. Insert into pss_data_feeds — triggers Supabase real-time for all listeners
    const feedPayload = {
      competition_id: competition_id || null,
      tatami_number,
      pss_source: ['daedo', 'kpnp', 'manual'].includes(pss_source) ? pss_source : 'daedo',
      red_score: Number(red_score) || 0,
      red_gam_jeom: Number(red_gam_jeom) || 0,
      blue_score: Number(blue_score) || 0,
      blue_gam_jeom: Number(blue_gam_jeom) || 0,
      time_remaining_secs: time_remaining_secs != null ? Number(time_remaining_secs) : null,
      round_number: Number(round_number) || 1,
      is_active: Boolean(is_active),
      raw_payload: raw_payload || body,
    };

    const { data: feedData, error: feedError } = await supabase
      .from('pss_data_feeds')
      .insert(feedPayload)
      .select('id')
      .single();

    if (feedError) {
      console.error('[PSS Webhook] pss_data_feeds insert error:', feedError.message);
      return NextResponse.json({ error: feedError.message }, { status: 500 });
    }

    // 2. Auto-sync scores to tatami_sessions for real-time scoreboard display
    if (is_active) {
      const sessionUpdate: Record<string, unknown> = {
        red_score: Number(red_score) || 0,
        blue_score: Number(blue_score) || 0,
        red_gam_jeom: Number(red_gam_jeom) || 0,
        blue_gam_jeom: Number(blue_gam_jeom) || 0,
        tatami_status: 'active',
        updated_at: new Date().toISOString(),
      };

      if (time_remaining_secs != null) {
        sessionUpdate.time_remaining_secs = Number(time_remaining_secs);
      }

      // Build query — filter by competition_id if provided, else by tatami_number only
      let sessionQuery = supabase
        .from('tatami_sessions')
        .update(sessionUpdate)
        .eq('tatami_number', tatami_number);

      if (competition_id) {
        sessionQuery = sessionQuery.eq('competition_id', competition_id);
      }

      const { error: sessionError } = await sessionQuery;

      if (sessionError) {
        // Non-fatal: feed was inserted, scoreboard sync failed
        console.warn('[PSS Webhook] tatami_sessions sync warning:', sessionError.message);
        return NextResponse.json({
          success: true,
          feed_id: feedData?.id,
          warning: 'Feed inserted but tatami_sessions sync failed: ' + sessionError.message,
        });
      }
    }

    return NextResponse.json({
      success: true,
      feed_id: feedData?.id,
      message: 'PSS data received and synced to scoreboard',
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Internal server error';
    console.error('[PSS Webhook] Unexpected error:', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * GET — Health check / integration guide for PSS hardware configuration
 */
export async function GET() {
  return NextResponse.json({
    status: 'ok',
    endpoint: '/api/pss/webhook',
    method: 'POST',
    description: 'PSS WAYCHAMP / Daedo hardware live scoring webhook',
    payload_schema: {
      competition_id: 'string (UUID, optional)',
      tatami_number: 'number (required)',
      pss_source: '"daedo" | "kpnp" | "manual"',
      red_score: 'number',
      blue_score: 'number',
      red_gam_jeom: 'number',
      blue_gam_jeom: 'number',
      time_remaining_secs: 'number (optional)',
      round_number: 'number',
      is_active: 'boolean',
      api_key: 'string (optional, or use x-api-key header)',
    },
    integration_notes: {
      daedo: 'Configure "External Score Output" in Daedo settings. Set webhook URL to this endpoint.',
      kpnp: 'Use KPNP API bridge to forward score events to this endpoint.',
      realtime: 'Data is auto-synced to tatami_sessions and broadcast via Supabase Real-Time channels.',
    },
  });
}
