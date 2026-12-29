import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';
import { signGradeArchive } from '../../../gradeArchive';
const reply=(body:unknown,status:number)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(req:NextRequest){
 const db=await createClient();
 const {data:{user},error}=await db.auth.getUser();
 if(error||!user)return reply({success:false,error:'Authentification requise'},401);
 const body:unknown=await req.json().catch(()=>null);
 if(!body||typeof body!=='object'||!('recordId' in body)||typeof body.recordId!=='string'||!/^[0-9a-f-]{36}$/i.test(body.recordId))return reply({success:false,error:'Émission et remise dans le passeport sportif privé.',registry:'/institutional-registry'},409);
 // Authorization is checked again by the scoped SQL RPC. Client payload is never signed.
 const result=await db.rpc('phase391_registry',{p_operation:'read',p_id:body.recordId});
 if(result.error||!result.data||result.data.status!=='current')return reply({success:false,error:'Archive indisponible'},403);
 const pem=process.env.TKD365_GRADE_SIGNING_KEY_PEM;
 if(!pem)return reply({success:false,error:'Clé de signature non configurée'},503);
 try{return reply({success:true,archive:signGradeArchive(result.data,pem)},200);}catch{return reply({success:false,error:'Signature indisponible'},503);}
}
