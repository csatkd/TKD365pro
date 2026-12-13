// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { getSiteUrl } from '../../../requestContext';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

// POST /api/staff/send-verification
// Body: { staffId: string; email: string; staffName: string }
export async function POST(req: NextRequest) {
  try {
    const { staffId, email, staffName } = await req.json();

    if (!staffId || !email) {
      return NextResponse.json({ success: false, error: 'staffId and email are required' }, { status: 400 });
    }

    const supabase = await createClient();

    // Generate a 6-digit numeric token
    const token = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    // Upsert verification record (one active token per staff member)
    const { error: dbError } = await supabase
      .from('staff_email_verifications')
      .upsert(
        {
          staff_id: staffId,
          email,
          token,
          verified_at: null,
          expires_at: expiresAt,
          created_at: new Date().toISOString(),
        },
        { onConflict: 'staff_id' }
      );

    if (dbError) throw dbError;

    // Send verification email via the existing send-email-alert edge function
    const siteUrl = getSiteUrl() ?? 'https://tkdplatfor6426.builtwithrocket.new';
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
      console.error('Email send error:', emailError.message);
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
