// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

// POST /api/staff/confirm-verification
// Body: { staffId: string; token: string }
export async function POST(req: NextRequest) {
  try {
    const { staffId, token } = await req.json();

    if (!staffId || !token) {
      return NextResponse.json({ success: false, error: 'staffId and token are required' }, { status: 400 });
    }

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(staffId))) {
      return NextResponse.json({ success: false, error: 'Code invalide ou introuvable.' }, { status: 400 });
    }

    const supabase = await createClient();

    // The verification table is staff-only under RLS; this public confirmation
    // step goes through a database function that checks the code, marks it as
    // used and flags the staff e-mail as verified in one transaction.
    const { data: outcome, error: rpcError } = await supabase.rpc('confirm_staff_email_verification', {
      p_staff_id: staffId,
      p_token: String(token),
    });

    if (rpcError) throw rpcError;

    if (outcome === 'expired') {
      return NextResponse.json({ success: false, error: 'Ce code a expiré. Veuillez en demander un nouveau.' }, { status: 400 });
    }
    if (outcome !== 'verified') {
      return NextResponse.json({ success: false, error: 'Code invalide ou introuvable.' }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
