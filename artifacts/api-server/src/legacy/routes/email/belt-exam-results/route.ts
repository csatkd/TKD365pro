import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';
export async function POST(req:NextRequest){
 const db=await createClient();
 const {data:{user},error}=await db.auth.getUser();
 if(error||!user)return NextResponse.json({success:false},{status:401});
 const body:unknown=await req.json().catch(()=>null);
 if(!body||typeof body!=='object'||!('sessionId' in body)||typeof body.sessionId!=='string'||!/^[0-9a-f-]{36}$/i.test(body.sessionId))return NextResponse.json({success:false,error:'Session requise'},{status:400});
 const result=await db.rpc('phase391_result_notice',{p_session:body.sessionId});
 if(result.error||!result.data)return NextResponse.json({success:false,error:'Publication ou périmètre non autorisé'},{status:409});
 return NextResponse.json(result.data,{headers:{'Cache-Control':'no-store'}});
}
