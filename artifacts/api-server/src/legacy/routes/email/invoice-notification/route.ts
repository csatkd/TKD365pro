// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { getSiteUrl } from '../../../requestContext';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

/**
 * POST /api/email/invoice-notification
 * Sends an automated invoice email to a member when an invoice is created.
 *
 * Body: {
 *   memberName: string;
 *   memberEmail: string;
 *   invoiceNumber: string;
 *   planName: string;
 *   amount: number;
 *   dueDate: string;        // ISO date string
 *   billingCycle?: string;
 *   notes?: string;
 * }
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      memberName,
      memberEmail,
      invoiceNumber,
      planName,
      amount,
      dueDate,
      billingCycle,
      notes,
    } = body;

    if (!memberName || !memberEmail || !invoiceNumber || !planName || !amount || !dueDate) {
      return NextResponse.json(
        { success: false, error: 'memberName, memberEmail, invoiceNumber, planName, amount, and dueDate are required' },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const siteUrl = getSiteUrl() ?? 'https://tkdplatfor6426.builtwithrocket.new';

    const formattedAmount = new Intl.NumberFormat('fr-TN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount) + ' DT';

    const formattedDueDate = new Date(dueDate).toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });

    const cycleLabels: Record<string, string> = {
      mensuel: 'Mensuel',
      trimestriel: 'Trimestriel',
      semestriel: 'Semestriel',
      annuel: 'Annuel',
    };

    const emailPayload = {
      alertType: 'invoice_created',
      subject: `[TKD365] Facture ${invoiceNumber} — Échéance le ${formattedDueDate}`,
      title: 'Nouvelle facture d\'abonnement',
      body: `Votre facture d'abonnement club a été générée. Veuillez procéder au règlement avant la date d'échéance indiquée ci-dessous.`,
      details: {
        'N° Facture': invoiceNumber,
        'Plan': planName,
        ...(billingCycle ? { 'Cycle': cycleLabels[billingCycle] ?? billingCycle } : {}),
        'Montant dû': formattedAmount,
        'Date d\'échéance': formattedDueDate,
        ...(notes ? { 'Notes': notes } : {}),
      },
      recipientEmail: memberEmail,
      recipientName: memberName,
      ctaLabel: 'Accéder à mon espace membre',
      ctaUrl: `${siteUrl}/sign-up-login-screen`,
    };

    const { data, error } = await supabase.functions.invoke('send-email-alert', {
      body: emailPayload,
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
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
