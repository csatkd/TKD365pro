import {NextRequest,NextResponse} from '../../../next-server';
import {createClient} from '../../../supabaseServer';
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const reply=(body:unknown,status:number)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(req:NextRequest){
 const db=await createClient();const {data:{user},error}=await db.auth.getUser();
 if(error||!user)return reply({success:false,error:'Authentification requise'},401);
 const body=await req.json().catch(()=>null);
 if(!body||typeof body!=='object'||!('sessionId' in body)||!('candidateIds' in body)||typeof body.sessionId!=='string'||!uuid.test(body.sessionId)||!Array.isArray(body.candidateIds)||body.candidateIds.length<1||body.candidateIds.length>100||body.candidateIds.some((x:unknown)=>typeof x!=='string'||!uuid.test(x))||new Set(body.candidateIds).size!==body.candidateIds.length)return reply({success:false,error:'Références exactes requises'},400);
 const result=await db.rpc('phase392_legacy_action',{p_session:body.sessionId,p_action:'invite',p_candidates:body.candidateIds});
 if(result.error||!result.data)return reply({success:false,error:'Convocation indisponible'},403);
 return reply(result.data,200);
}
