import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';
import { validateScoreConflictArchiveRequest } from './validation';

export async function POST(req: NextRequest): Promise<Response> {
  const requestBody = await req.json().catch(() => null);
  const validation = validateScoreConflictArchiveRequest(requestBody);
  if (!validation.data) {
    return NextResponse.json(
      { success: false, error: validation.error || 'Requête invalide.' },
      { status: 400 },
    );
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    return NextResponse.json({ success: false, error: 'Authentification requise.' }, { status: 401 });
  }

  const payload = validation.data;
  const { data, error } = await supabase.rpc('record_live_score_conflict_archive', {
    p_action_id: payload.action_id,
    p_competition_id: payload.competition_id,
    p_pairing_id: payload.pairing_id,
    p_discipline: payload.discipline,
    p_verified: payload.verified,
    p_score_payload: payload.score_payload,
    p_pairing_snapshot: payload.pairing_snapshot,
  });

  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883' || error.code === '42P01') {
      return NextResponse.json(
        {
          success: false,
          error: 'L’historique serveur n’est pas encore activé sur cette base. Le score local reste intact; réessayez après l’activation de la migration Supabase.',
        },
        { status: 503 },
      );
    }

    const status =
      error.code === '42501' ? 403
        : error.code === 'P0002' ? 404
          : error.code === '22023' ? 400
            : error.code === 'P0001' || error.code === '23505' ? 409
              : 500;
    return NextResponse.json(
      { success: false, error: error.message || 'Impossible d’enregistrer la trace serveur.' },
      { status },
    );
  }

  const result = Array.isArray(data) ? data[0] : data;
  if (
    !result
    || typeof result.audit_id !== 'string'
    || typeof result.archived_at !== 'string'
  ) {
    return NextResponse.json(
      { success: false, error: 'La base n’a pas confirmé l’enregistrement de l’historique.' },
      { status: 502 },
    );
  }

  return NextResponse.json({
    success: true,
    audit_id: result.audit_id,
    archived_at: result.archived_at,
  });
}
