// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { getSiteUrl } from '../../../requestContext';
import { NextRequest, NextResponse } from '../../../next-server';

/**
 * GET /api/email/license-expiry-cron
 * Automated daily cron endpoint — triggers expiry notifications for 7, 15, and 30-day windows.
 * Secured by CRON_SECRET header.
 *
 * Usage: Call this endpoint daily via an external scheduler (e.g., cron-job.org, Vercel Cron, etc.)
 * Header: Authorization: Bearer <CRON_SECRET>
 */
export async function GET(req: NextRequest) {
  try {
    const siteUrl = getSiteUrl();
    const forwardHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
    const authHeader = req.headers.get('authorization');
    const cookieHeader = req.headers.get('cookie');
    const sbToken = req.headers.get('x-sb-token');
    if (authHeader) forwardHeaders['authorization'] = authHeader;
    if (cookieHeader) forwardHeaders['cookie'] = cookieHeader;
    if (sbToken) forwardHeaders['x-sb-token'] = sbToken;

    // Trigger all three windows sequentially
    const windows = [7, 15, 30];
    const results: Record<string, unknown> = {};

    for (const days of windows) {
      const res = await fetch(`${siteUrl}/api/email/expiry-notifications`, {
        method: 'POST',
        headers: forwardHeaders,
        body: JSON.stringify({ windowDays: days }),
      });
      const data = await res.json();
      if (!res.ok || data?.success !== true) return NextResponse.json({ success: false, error: 'Exécution de rappel non confirmée.', results }, { status: 502 });
      results[`window_${days}`] = data;
    }

    return NextResponse.json({
      success: true,
      triggeredAt: new Date().toISOString(),
      results,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
