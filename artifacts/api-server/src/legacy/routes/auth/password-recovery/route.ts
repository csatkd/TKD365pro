import { createClient } from '@supabase/supabase-js';
import { logger } from '../../../../lib/logger';
import { NextRequest, NextResponse } from '../../../next-server';
import { PASSWORD_RECOVERY_RESPONSE, processPasswordRecoveryRequest } from '../../../passwordRecovery';
import {
  consumePasswordRecoveryRateLimits,
  findEmailByTkdCode,
  getPasswordRecoveryPool,
} from '../../../passwordRecoveryRateLimit';
import { getSiteUrl } from '../../../requestContext';

// Hides most timing differences between a known, unknown and limited identifier.
const MINIMUM_RESPONSE_MS = 2000;

async function sendResetLink(email: string): Promise<void> {
  // Implicit flow: a PKCE verifier created on the server would never reach the user's browser.
  const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_ANON_KEY!, {
    auth: { flowType: 'implicit', persistSession: false, autoRefreshToken: false },
  });
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: getSiteUrl('/auth/callback?next=/account-settings'),
  });
  if (error) throw error;
}

export async function POST(request: NextRequest) {
  const startedAt = Date.now();
  const body = (await request.json().catch(() => null)) as { identifier?: unknown } | null;
  // Replit's proxy overwrites caller-supplied values, so the first entry is the visitor and later
  // ones are internal hops. The per-identifier limit does not depend on this header.
  const clientAddress = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? '';

  try {
    const secret = process.env.SESSION_SECRET;
    if (!secret) throw new Error('SESSION_SECRET is not set');

    await processPasswordRecoveryRequest(body?.identifier, clientAddress, secret, {
      checkRateLimit: (keys) => consumePasswordRecoveryRateLimits(getPasswordRecoveryPool(), keys),
      findEmailByTkdCode: (code) => findEmailByTkdCode(getPasswordRecoveryPool(), code),
      sendResetLink,
      // Log the stage and error code only: never the identifier, address, email or token.
      onFailure: (stage, code) => logger.error({ stage, code }, 'Password recovery step failed'),
    });
  } catch {
    logger.error({ stage: 'configuration' }, 'Password recovery step failed');
  }

  const remaining = MINIMUM_RESPONSE_MS - (Date.now() - startedAt);
  if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
  return NextResponse.json(PASSWORD_RECOVERY_RESPONSE);
}
