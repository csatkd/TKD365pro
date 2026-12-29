'use server';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hash = /^[0-9a-f]{64}$/;
const fail = (status: number, error: string) => NextResponse.json({ success: false, error }, { status });
export async function POST(req: NextRequest) {
  let raw: unknown;
  try { raw = await req.json(); } catch { return fail(400, 'Requête JSON invalide.'); }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fail(400, 'Paramètres de réconciliation invalides.');
  const b = raw as Record<string, unknown>;
  if (
      Object.keys(b).some(k => !['competition_id','kind','operation','request_id','digest'].includes(k)) ||
      typeof b.competition_id !== 'string' || !uuid.test(b.competition_id) ||
      typeof b.kind !== 'string' || !['adopt','repair'].includes(b.kind) || typeof b.operation !== 'string' || !['preview','propose','approve'].includes(b.operation) ||
      (b.operation === 'preview' ? (b.request_id !== undefined || b.digest !== undefined) :
        (typeof b.request_id !== 'string' || !uuid.test(b.request_id) || typeof b.digest !== 'string' || !hash.test(b.digest)))) {
    return fail(400, 'Paramètres de réconciliation invalides.');
  }
  const requestId=typeof b.request_id==='string'?b.request_id.toLowerCase():null;
  try {
    const supabase = await createClient();
    const {data: {user}, error: authError} = await supabase.auth.getUser();
    if (authError || !user) return fail(401,'Non authentifié.');
    const {data, error} = await supabase.rpc('phase387_reconcile', {
      p_competition:b.competition_id,p_kind:b.kind,p_operation:b.operation,p_request:requestId,p_digest:b.digest ?? null
    });
    if(error) {
      if(error.code==='42501') return fail(403,'Validation fédérale indépendante requise.');
      if(error.code==='40001' || error.code==='23505' || error.code==='40P01' || error.code==='55P03') return fail(409,'Dossier bloqué, déjà proposé ou modifié. Refaire le diagnostic.');
      if(error.code==='22023') return fail(400,'Paramètres invalides.');
      return fail(500,'Réconciliation non confirmée. Aucun contournement autorisé.');
    }
    if(b.operation==='preview') {
      if(!data || !['eligible','blocked'].includes(data.status) || typeof data.digest!=='string' || !hash.test(data.digest) ||
        !Number.isSafeInteger(data.history_rows) || data.history_rows<0 || !Number.isSafeInteger(data.aggregate_differences) || data.aggregate_differences<0 ||
        (data.status==='eligible' ? data.issue!==null : typeof data.issue!=='string')) return fail(502,'Diagnostic non confirmé.');
      return NextResponse.json({success:true,status:data.status,digest:data.digest,issue:data.issue,history_rows:data.history_rows,aggregate_differences:data.aggregate_differences});
    }
    if(!data || data.request_id!==requestId || data.digest!==b.digest || typeof data.replayed!=='boolean' ||
      !(b.operation==='approve' ? data.status==='approved' : ['pending','approved'].includes(data.status))) return fail(502,'Reçu de validation invalide.');
    return NextResponse.json({success:true,status:data.status,request_id:data.request_id,digest:data.digest,replayed:data.replayed});
  } catch { return fail(500,'Réconciliation non confirmée.'); }
}
