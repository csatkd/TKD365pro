import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

// Legacy endpoint remains addressable, but free-form recipients cannot be used
// to issue an official certificate. Delivery is now through the private registry.
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return NextResponse.json({ success:false,error:'Authentication required' }, {status:401});
  const body: unknown = await req.json().catch(()=>null);
  if (!body || typeof body !== 'object' || !('competitionId' in body) || typeof body.competitionId !== 'string') return NextResponse.json({success:false,error:'Competition reference required'}, {status:400});
  return NextResponse.json({success:false,error:'Émission officielle dans le registre institutionnel. Envoi nominatif par email suspendu tant que le destinataire habilité n’est pas vérifié.', registry:'/institutional-registry'}, {status:409});
}
