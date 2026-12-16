// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { randomInt } from 'node:crypto';
import { getSiteUrl } from '../../../requestContext';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';
import { logger } from '../../../../lib/logger';

// POST /api/staff/send-verification
// Body: { staffId: string; email: string; staffName: string }
export async function POST(req: NextRequest) {
  try {
    const { staffId, email, staffName } = await req.json();

    if (!staffId || typeof email !== 'string' || !email.trim()) {
      return NextResponse.json({ success: false, error: 'staffId and email are required' }, { status: 400 });
    }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(staffId))) {
      return NextResponse.json({ success: false, error: 'Invalid staffId' }, { status: 400 });
    }

    const supabase = await createClient();

    // Generate a 6-digit numeric token
    const token = randomInt(100000, 1000000).toString();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    // The database function atomically invalidates older codes and inserts this
    // one while serializing concurrent sends for the same staff member.
    const { error: dbError } = await supabase.rpc('issue_staff_email_verification', {
      p_staff_id: staffId,
      p_email: email.trim(),
      p_token: token,
      p_expires_at: expiresAt,
    });

    if (dbError) throw dbError;

    // Send verification email via the existing send-email-alert edge function
    const siteUrl = getSiteUrl();
    const verifyUrl = `${siteUrl}/email-verification?email=${encodeURIComponent(email)}&mode=staff&staffId=${staffId}`;

    const emailPayload = {
      alertType: 'account_credentials',
      subject: '[TKD365 pro] Vérification de votre adresse e-mail',
      title: 'Vérification E-mail Staff',
      body: `Bonjour ${staffName || 'Membre du staff'},\n\nVotre compte staff a été créé sur la plateforme TKD. Pour activer les notifications et alertes, veuillez vérifier votre adresse e-mail en utilisant le code ci-dessous ou en cliquant sur le lien de vérification.`,
      details: {
        'Code de vérification': token,
        'Adresse e-mail': email,
        'Expire dans': '24 heures',
      },
      recipientEmail: email,
      recipientName: staffName || 'Membre du staff',
      ctaLabel: 'Vérifier mon adresse e-mail',
      ctaUrl: verifyUrl,
    };

    const { error: emailError } = await supabase.functions.invoke('send-email-alert', {
      body: emailPayload,
    });

    if (emailError) {
      // Non-fatal: token is stored, email may be retried
      logger.warn('Staff verification email delivery failed');
      return NextResponse.json({
        success: true,
        emailSent: false,
        warning: 'Token created but email delivery failed. Please retry.',
      });
    }

    return NextResponse.json({ success: true, emailSent: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
