'use server';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hash = /^[0-9a-f]{64}$/;
const fail = (status:number,error:string)=>NextResponse.json({success:false,error},{status});
const id=(x:unknown):x is string=>typeof x==='string'&&uuid.test(x);
export async function POST(req:NextRequest) {
 let raw:unknown;
 try{raw=await req.json();}catch{return fail(400,'JSON invalide.');}
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return fail(400,'Paramètres invalides.');
 const b=raw as Record<string,unknown>;
 const mode=b.mode,op=b.operation;
 if(!id(b.competition_id)||typeof op!=='string'||typeof mode!=='string'||!['appeal','collective','complex','document'].includes(mode))return fail(400,'Paramètres invalides.');
 const fields=mode==='appeal'?({list:[],submit:['request_id','result_id','reason'],propose:['request_id','reason'],approve:['request_id','digest'],reject:['request_id','reason'],withdraw:['request_id']} as Record<string,string[]>)[op]:mode==='complex'?({list:[],propose:['request_id','changes','reason'],approve:['request_id','digest']} as Record<string,string[]>)[op]:mode==='document'?({issue:['request_id']} as Record<string,string[]>)[op]:({preview:[],propose:['request_id','digest'],approve:['request_id','digest']} as Record<string,string[]>)[op];
 const changes=b.changes;
 const validChanges=Array.isArray(changes)&&changes.length>=2&&changes.length<=100&&changes.every(c=>c&&typeof c==='object'&&!Array.isArray(c)&&Object.keys(c).length===2&&id(c.result_id)&&Number.isSafeInteger(c.rank)&&c.rank>0&&c.rank<=999999)&&new Set(changes.map(c=>c.result_id.toLowerCase())).size===changes.length;
 if(!Array.isArray(fields)||Object.keys(b).some(k=>!['competition_id','mode','operation',...fields].includes(k))||fields.some(k=>b[k]===undefined)||
 (fields.includes('request_id')&&!id(b.request_id))||(fields.includes('result_id')&&!id(b.result_id))||
 (fields.includes('reason')&&(typeof b.reason!=='string'||!b.reason.trim()||b.reason.length>4000))||
 (fields.includes('digest')&&(typeof b.digest!=='string'||!hash.test(b.digest)))||(fields.includes('changes')&&!validChanges))return fail(400,'Paramètres invalides.');
 try{
  const supabase=await createClient();const {data:{user},error:authError}=await supabase.auth.getUser();
  if(authError||!user)return fail(401,'Non authentifié.');
  const requestId=id(b.request_id)?b.request_id.toLowerCase():null;
  const args={p_competition:b.competition_id,p_operation:op,p_request:requestId,p_digest:b.digest??null};
  const {data,error}=mode==='appeal'?await supabase.rpc('phase388_appeal',{...args,p_result:b.result_id??null,p_reason:b.reason??null}):mode==='complex'?await supabase.rpc('phase389_review',{...args,p_changes:Array.isArray(b.changes)?b.changes.map(c=>({result_id:c.result_id.toLowerCase(),rank:c.rank})):null,p_reason:b.reason??null}):mode==='document'?await supabase.rpc('phase389_issue',{p_competition:b.competition_id,p_request:requestId}):await supabase.rpc('phase388_collective',args);
  if(error){if(error.code==='42501')return fail(403,'Droit insuffisant ou décision indépendante requise.');if(['40001','23505','40P01','55P03'].includes(error.code))return fail(409,'Dossier bloqué, modifié ou non certifié.');if(error.code==='22023')return fail(422,'Résultat non admissible.');return fail(500,'Opération non confirmée.');}
  if(!data||typeof data.status!=='string')return fail(502,'Reçu invalide.');
  if(mode==='document'){if(!['current','superseded'].includes(data.status)||!id(data.document_id)||!hash.test(data.digest)||!Number.isSafeInteger(data.version)||data.version<1)return fail(502,'Document invalide.');}
  else if(op==='list'){if(data.status!=='listed'||!Array.isArray(data.rows))return fail(502,'Liste invalide.');}
  else if(op==='preview'){if(!['eligible','approved'].includes(data.status)||!hash.test(data.digest)||!Number.isSafeInteger(data.count)||data.count<1)return fail(502,'Diagnostic invalide.');}
  else if(data.request_id!==requestId||typeof data.replayed!=='boolean'||!({submit:['submitted','proposed','approved','rejected','withdrawn'],propose:mode==='appeal'?['proposed']:mode==='complex'?['proposed','approved']:['pending'],approve:['approved'],reject:['rejected'],withdraw:['withdrawn']} as Record<string,string[]>)[op]?.includes(data.status)||(op==='propose'&&(!data.digest||!hash.test(data.digest))))return fail(502,'Reçu invalide.');
  return NextResponse.json({...data,success:true});
 }catch{return fail(500,'Opération non confirmée.');}
}
