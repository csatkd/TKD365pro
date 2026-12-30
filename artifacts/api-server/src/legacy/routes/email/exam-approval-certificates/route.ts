import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';
import { gradeKeyId, signGradeArchive } from '../../../gradeArchive';
const reply=(body:unknown,status:number)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(req:NextRequest){
 const db=await createClient();
 const {data:{user},error}=await db.auth.getUser();
 if(error||!user)return reply({success:false,error:'Authentification requise'},401);
 const body:unknown=await req.json().catch(()=>null);
 if(!body||typeof body!=='object'||!('recordId' in body)||typeof body.recordId!=='string'||!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(body.recordId))return reply({success:false,error:'Émission et remise dans le passeport sportif privé.',registry:'/institutional-registry'},409);
 // The scoped RPC atomically anchors the current receipt under an approved key.
 const pem=process.env.TKD365_GRADE_SIGNING_KEY_PEM;
 if(!pem)return reply({success:false,error:'Clé de signature non configurée'},503);
 try{
  const key=gradeKeyId(pem);
  const result=await db.rpc('phase392_registry',{p_operation:'archive_prepare',p_grade:body.recordId,p_key:key});
  if(result.error||!result.data||result.data.status!=='current')return reply({success:false,error:'Archive indisponible ou clé non approuvée'},403);
  return reply({success:true,archive:signGradeArchive(result.data,pem)},200);
 }catch{return reply({success:false,error:'Signature indisponible'},503);}
}
