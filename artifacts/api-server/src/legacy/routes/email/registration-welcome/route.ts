// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { getSiteUrl } from '../../../requestContext';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

/**
 * POST /api/email/registration-welcome
 * Sends a welcome/registration confirmation email to a new member
 * and optionally notifies the federation admin.
 *
 * Body: {
 *   memberName: string;
 *   memberEmail: string;
 *   memberRole: 'athlete' | 'coach' | 'arbitre' | 'club' | 'maitre' | 'federation' | 'ligue';
 *   clubName?: string;
 *   notifyAdmin?: boolean;
 * }
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { memberName, memberEmail, memberRole, clubName, notifyAdmin = true } = body;

    if (!memberName || !memberEmail || !memberRole) {
      return NextResponse.json(
        { success: false, error: 'memberName, memberEmail, and memberRole are required' },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const siteUrl = getSiteUrl() ?? 'https://tkdplatfor6426.builtwithrocket.new';

    const roleLabels: Record<string, string> = {
      athlete:    'Athlète',
      coach:      'Coach',
      arbitre:    'Arbitre',
      club:       'Club',
      maitre:     'Maître',
      federation: 'Fédération',
      ligue:      'Ligue',
    };

    const roleLabel = roleLabels[memberRole] ?? memberRole;

    // 1. Send welcome email to the new member
    const welcomePayload = {
      alertType: 'new_registration',
      subject: `[TKD365] 🎉 Bienvenue ${memberName} — Inscription ${roleLabel} enregistrée`,
      title: `Bienvenue sur TKD365`,
      body: `Votre inscription en tant que ${roleLabel} sur la plateforme TKD365 a bien été enregistrée. Votre dossier est en cours d'examen par l'administration fédérale. Vous recevrez un email de confirmation une fois votre compte activé.`,
      details: {
        'Nom complet':   memberName,
        'Adresse e-mail': memberEmail,
        'Rôle':          `${roleLabel}`,
        ...(clubName ? { 'Club': clubName } : {}),
        'Statut':        'En attente de validation',
        'Plateforme':    'TKD365 — tkd365.pro',
      },
      recipientEmail: memberEmail,
      recipientName:  memberName,
      memberRole,
      ctaLabel: 'Accéder à la plateforme',
      ctaUrl: `${siteUrl}/sign-up-login-screen`,
    };

    const { error: welcomeError } = await supabase.functions.invoke('send-email-alert', {
      body: welcomePayload,
    });

    if (welcomeError) {
      console.error('[registration-welcome] Welcome email error:', welcomeError.message);
    }

    // 2. Optionally notify federation admin about the new registration
    if (notifyAdmin) {
      const adminPayload = {
        alertType: 'new_registration_admin',
        subject: `[TKD365 Admin] 🆕 Nouvelle inscription ${roleLabel} — ${memberName}`,
        title: `Nouvelle inscription`,
        body: `Un nouveau membre vient de s'inscrire sur la plateforme TKD365 et attend validation.`,
        details: {
          'Nom complet': memberName,'Adresse e-mail': memberEmail,'Rôle':           roleLabel,
          ...(clubName ? { 'Club': clubName } : {}),
          'Date':           new Date().toLocaleDateString('fr-FR'),'Statut':         'En attente de validation',
        },
        memberRole,
      };

      const { error: adminError } = await supabase.functions.invoke('send-email-alert', {
        body: adminPayload,
      });

      if (adminError) {
        console.error('[registration-welcome] Admin notification error:', adminError.message);
      }
    }

    return NextResponse.json({
      success: true,
      message: `Welcome email sent to ${memberEmail}`,
      adminNotified: notifyAdmin,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
