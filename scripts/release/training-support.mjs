// Offline review of a coded synthetic incident register. No ticket submission,
// identities, free text, network calls or automatic operational decisions.
import { constants } from 'node:fs';
import { lstat, open } from 'node:fs/promises';
import { supportCategories, trainingExercises } from './pilot-training-kit.mjs';
import { pilotChecks } from './pilot-qualification.mjs';
const categoryMap=new Map(supportCategories.map(c=>[c.category,c]));
const exact=(obj,keys)=>!!obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k));
const utc=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v?Date.parse(v):NaN;
const validTime=(v,min,max)=>Number.isFinite(utc(v))&&utc(v)>=min&&utc(v)<=max;
const keys=['id','category','exercise','state','detectedAt','acknowledgedAt','resolvedAt','reviewedAt','resolution','reviewerRole','secondReviewRole'];
const top=['schema','scope','revision','target','publication','realDataPilot','records'];
const maxRecords=100;
export function reviewTrainingSupport(log,{revision,now=Date.now()}={}){
  const format=exact(log,top)&&log.schema===1&&log.scope==='synthetic-training-only'&&typeof revision==='string'&&/^[a-f0-9]{40}$/.test(revision)&&log.revision===revision&&['cpanel','vps'].includes(log.target)&&log.publication==='blocked'&&log.realDataPilot==='blocked'&&Array.isArray(log.records)&&log.records.length<=maxRecords;
  const empty={P1:0,P2:0,P3:0};
  const output={schema:1,scope:'offline-synthetic-support-review',status:'invalid-register',publication:'blocked',realDataPilot:'blocked',counts:{open:{...empty},triaged:{...empty},resolved:{...empty}},coverage:supportCategories.map(c=>({category:c.category,resolved:false})),humanVerification:'required'};
  if(!format)return output;
  const ids=new Set(),closed=new Set();
  let valid=true,unresolved=0;
  for(const row of log.records){
    const rule=categoryMap.get(row?.category);
    if(!exact(row,keys)||typeof row.id!=='string'||!/^INC-\d{3}$/.test(row.id)||row.id==='INC-000'||ids.has(row.id)||!rule||row.exercise!==rule.exercise||!['open','triaged','resolved'].includes(row.state)||!validTime(row.detectedAt,0,now)){
      valid=false;break;
    }
    ids.add(row.id);
    const detection=utc(row.detectedAt),ack=utc(row.acknowledgedAt),res=utc(row.resolvedAt);
    if(row.state==='open'){
      if([row.acknowledgedAt,row.resolvedAt,row.reviewedAt,row.resolution,row.reviewerRole,row.secondReviewRole].some(v=>v!==null)){valid=false;break;}
    }else if(row.state==='triaged'){
      if(!validTime(row.acknowledgedAt,detection,now)||[row.resolvedAt,row.reviewedAt,row.resolution,row.reviewerRole,row.secondReviewRole].some(v=>v!==null)){valid=false;break;}
    }else{
      if(!validTime(row.acknowledgedAt,detection,now)||!validTime(row.resolvedAt,ack,now)||!validTime(row.reviewedAt,res,now)||row.resolution!==rule.resolution||row.reviewerRole!==rule.owner||row.secondReviewRole!==(rule.severity==='P1'?'technical':null)){valid=false;break;}
      closed.add(rule.category);
    }
    output.counts[row.state][rule.severity]++;
    if(row.state!=='resolved')unresolved++;
  }
  // No partial counters from invalid inputs (including deliberately supplied
  // mismatched categories or unexpected fields).
  if(!valid)return {...output,counts:{open:{...empty},triaged:{...empty},resolved:{...empty}}};
  output.coverage=supportCategories.map(c=>({category:c.category,resolved:closed.has(c.category)}));
  output.status=log.records.length===0?'no-exercises-recorded':unresolved!==0||closed.size!==supportCategories.length?'exercise-review-required':'exercise-reviewable';
  return output;
}
/** Checklist declarations are training only; no proof is promoted into Phase 29. */
export function reviewTrainingExercises(log,{revision,now=Date.now()}={}){
  const checks=trainingExercises.map(e=>({exercise:e.id,status:'unconfirmed'}));
  const result={schema:1,scope:'offline-synthetic-exercise-review',status:'invalid-checklist',publication:'blocked',realDataPilot:'blocked',checks,humanVerification:'required'};
  if(!exact(log,['schema','scope','revision','target','publication','realDataPilot','results'])||log.schema!==1||log.scope!=='synthetic-training-only'||typeof revision!=='string'||!/^[a-f0-9]{40}$/.test(revision)||log.revision!==revision||!['cpanel','vps'].includes(log.target)||log.publication!=='blocked'||log.realDataPilot!=='blocked'||!Array.isArray(log.results)||log.results.length!==trainingExercises.length)return result;
  const byId=new Map();
  for(const row of log.results){
    const e=trainingExercises.find(e=>e.id===row?.exercise);
    const owner=pilotChecks.find(c=>c.id===e?.check)?.role;
    if(!exact(row,['exercise','check','status','observedAt','reviewerRole'])||!e||byId.has(e.id)||row.check!==e.check||!['pending','passed','failed'].includes(row.status))return result;
    if(row.status==='pending'?(row.observedAt!==null||row.reviewerRole!==null):(!validTime(row.observedAt,0,now)||row.reviewerRole!==owner))return result;
    byId.set(e.id,row.status);
  }
  result.checks=trainingExercises.map(e=>({exercise:e.id,status:byId.get(e.id)}));
  result.status=result.checks.every(c=>c.status==='passed')?'exercise-checklist-reviewable':'exercise-checklist-incomplete';
  return result;
}
async function readRegister(file,options,review){
  const stat=await lstat(file);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size<1||stat.size>131072)throw Error('Register refused');
  const h=await open(file,constants.O_RDONLY|constants.O_NOFOLLOW);
  try{
    const s=await h.stat();
    if(!s.isFile()||s.ino!==stat.ino||s.dev!==stat.dev||s.size!==stat.size)throw Error('Register changed');
    const b=Buffer.alloc(s.size);let offset=0;
    while(offset<b.length){const {bytesRead}=await h.read(b,offset,b.length-offset,offset);if(!bytesRead)throw Error('Register changed');offset+=bytesRead;}
    if((await h.stat()).size!==b.length)throw Error('Register changed');
    return review(JSON.parse(b.toString('utf8')),options);
  }finally{await h.close();}
}

export const readTrainingSupport=(file,options)=>readRegister(file,options,reviewTrainingSupport);
export const readTrainingExercises=(file,options)=>readRegister(file,options,reviewTrainingExercises);
