import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';
import { logger } from '../../../../lib/logger';
import { syncKyorugiProgression } from './sync';

/** POST /api/competition/sync-kyorugi-progression — safe to call repeatedly. */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({})) as { competition_id?: unknown };
    const competitionId = body?.competition_id;
    if (typeof competitionId !== 'string' || !competitionId.trim()) {
      return NextResponse.json({ success: false, error: 'competition_id est requis' }, { status: 400 });
    }
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) {
      return NextResponse.json({ success: false, error: 'Non authentifié' }, { status: 401 });
    }
    return NextResponse.json({ success: true, ...(await syncKyorugiProgression(supabase, competitionId)) });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur interne du serveur';
    logger.error({ error: message }, 'Kyorugi progression failed');
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
