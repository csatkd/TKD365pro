// @ts-nocheck -- legacy adapter
'use server';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (status: number, error: string) => NextResponse.json({ success: false, error }, { status });

export async function POST(req: NextRequest) {
  let body;
  try { body = await req.json(); } catch { return fail(400, 'Requête JSON invalide.'); }
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some(k => !['competition_id', 'force'].includes(k)) ||
      typeof body.competition_id !== 'string' || !uuid.test(body.competition_id) ||
      (body.force !== undefined && typeof body.force !== 'boolean')) {
    return fail(400, 'Identifiant de compétition ou paramètres invalides.');
  }
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return fail(401, 'Non authentifié');
    // force is accepted for old clients, never as a bypass. A retry is a receipt replay.
    const { data, error } = await supabase.rpc('phase386_rank', { p_competition: body.competition_id });
    if (error) {
      if (error.code === '42501') return fail(403, 'Autorité fédérale requise.');
      if (error.code === '40001') return fail(409, 'Les résultats ou leur historique nécessitent une réconciliation.');
      if (error.code === '22023') return fail(422, 'Résultats non admissibles au classement fédéral.');
      return fail(500, 'Calcul fédéral non confirmé. Réessayez sans modifier les résultats.');
    }
    if (data?.status !== 'applied' || data.competition_id !== body.competition_id ||
        typeof data.skipped !== 'boolean' || !Number.isSafeInteger(data.rows_snapshotted) ||
        data.rows_snapshotted < 1 || !Number.isSafeInteger(data.athletes_ranked) ||
        data.athletes_ranked < 1 || !Array.isArray(data.top_rankings)) {
      return fail(502, 'Reçu de classement invalide. Réessayez pour vérifier le calcul.');
    }
    return NextResponse.json({ ...data, success: true, message: data.skipped
      ? 'Classement fédéral déjà calculé pour cette compétition.'
      : 'Classement fédéral mis à jour.' });
  } catch { return fail(500, 'Calcul fédéral non confirmé.'); }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const rawLimit = searchParams.get('limit') ?? '50';
    const rawOffset = searchParams.get('offset') ?? '0';
    if (!/^\d+$/.test(rawLimit) || !/^\d+$/.test(rawOffset)) return fail(400, 'Pagination invalide.');
    const limit = Number(rawLimit), offset = Number(rawOffset);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 200 || !Number.isSafeInteger(offset) ||
        offset > 1000000) return fail(400, 'Pagination invalide.');
    const supabase = await createClient();
    const { data: rankings, error, count } = await supabase
      .from('athlete_federal_rankings')
      .select('id,athlete_id,athlete_name,athlete_club,total_points,kyorugi_points,poomsae_points,casse_points,gold_medals,silver_medals,bronze_medals,competitions_count,rank_position,rank_delta,last_competition_id,last_updated_at,created_at', {count: 'exact'})
      .order('rank_position', { ascending: true, nullsFirst: false }).order('id')
      .range(offset, offset + limit - 1);
    if (error || count == null) return fail(500, 'Lecture du classement impossible.');
    return NextResponse.json({ success: true, rankings: rankings ?? [], total: count, limit, offset });
  } catch { return fail(500, 'Lecture du classement impossible.'); }
}
