// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

export async function POST() {
  try {
    const supabase = await createClient();

    const env = process.env.NODE_ENV ?? 'development';
    const testPayload = {
      alertType: 'federation_event',
      subject: '[TKD] Test Email – Intégration Resend',
      title: 'Test Email',
      body: "Ceci est un email de test envoyé depuis la plateforme TKD pour vérifier que l'intégration Resend fonctionne correctement.",
      details: {
        Plateforme: 'TKD365 pro',
        Environnement: env,
        'Date du test': new Date().toLocaleString('fr-CI', { timeZone: 'Africa/Abidjan' }),
        Statut: 'Test de connectivité',
      },
      recipientEmail: 'onboarding@resend.dev',
      recipientName: 'TKD Admin',
    };

    const { data, error } = await supabase.functions.invoke('send-email-alert', {
      body: testPayload,
    });

    if (error) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, data });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
