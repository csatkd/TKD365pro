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

    const supabase = await createClient();

    // Fetch the verification record
    const { data: record, error: fetchError } = await supabase
      .from('staff_email_verifications')
      .select('*')
      .eq('staff_id', staffId)
      .eq('token', token)
      .is('verified_at', null)
      .single();

    if (fetchError || !record) {
      return NextResponse.json({ success: false, error: 'Code invalide ou introuvable.' }, { status: 400 });
    }

    // Check expiry
    if (new Date(record.expires_at) < new Date()) {
      return NextResponse.json({ success: false, error: 'Ce code a expiré. Veuillez en demander un nouveau.' }, { status: 400 });
    }

    // Mark as verified
    const { error: updateVerifError } = await supabase
      .from('staff_email_verifications')
      .update({ verified_at: new Date().toISOString() })
      .eq('id', record.id);

    if (updateVerifError) throw updateVerifError;

    // Update federation_staff email_verified flag
    const { error: updateStaffError } = await supabase
      .from('federation_staff')
      .update({ email_verified: true, updated_at: new Date().toISOString() })
      .eq('id', staffId);

    if (updateStaffError) throw updateStaffError;

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
