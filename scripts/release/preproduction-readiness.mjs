// Read-only preproduction evidence verification. Never deploys, restores,
// contacts a service or grants permission to publish. Attestations are input
// from authorized operators, not cryptographic proof of real-world actions.
import { createHash } from 'node:crypto';
import { readFile, lstat, realpath } from 'node:fs/promises';
import path from 'node:path';
import { assertPassedQuality, verifyHandoff } from './release-handoff.mjs';

const DAY=86400000;
const MAX_JSON_BYTES=2*1024*1024;
export const READINESS_CHECKS=Object.freeze([
  'target-binding','https-routing','role-access','data-isolation','physical-pss',
  'two-device-offline','db-backup','db-restore','storage-backup','storage-restore',
  'app-rollback','capacity','local-queues','operator-review',
]);
const backupChecks=new Set(['db-backup','storage-backup']);
const metrics={ 'db-restore':'rpoSeconds','storage-restore':'rpoSeconds','app-rollback':'rtoSeconds' };
const limits={rpoSeconds:900,rtoSeconds:1800};
const hex=(v,n)=>typeof v==='string'&&v.length===n&&/^[a-f0-9]+$/.test(v);
const code=v=>typeof v==='string'&&/^[A-Z][A-Z0-9-]{2,31}$/.test(v);
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const exact=(obj,keys)=>record(obj)&&Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k));
const noGo=(issues,verifiedChecks=[])=>({verdict:'NO_GO',publication:'blocked',scope:'preproduction-evidence-only',verifiedChecks,requiredChecks:READINESS_CHECKS.length,issues});
const within=(value,now,age)=>{
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value))return false;
  const t=Date.parse(value);
  return Number.isFinite(t)&&new Date(t).toISOString()===value&&t<=now&&now-t<=age;
};
async function ordinaryDir(dir){
  const s=await lstat(dir);
  if(!s.isDirectory()||s.isSymbolicLink())throw Error('Invalid directory');
  return realpath(dir);
}
async function jsonFile(file){
  const s=await lstat(file);
  if(!s.isFile()||s.isSymbolicLink()||s.size>MAX_JSON_BYTES)throw Error('Invalid JSON receipt');
  const bytes=await readFile(file);
  if(bytes.length!==s.size||bytes.length>MAX_JSON_BYTES)throw Error('Invalid JSON receipt');
  return {data:JSON.parse(bytes.toString('utf8')),hash:digest(bytes)};
}
const contains=(parent,child)=>parent===child||child.startsWith(parent+path.sep);
const overlap=(a,b)=>contains(a,b)||contains(b,a);

export async function verifyPreproduction({
  evidenceDir,candidateDir,candidateManifest,rollbackDir,rollbackManifest,qualityReport,revision,now=Date.now(),
}){
  if(!hex(revision,40)||!Number.isFinite(now))return noGo(['INVALID_REVISION_OR_CLOCK']);
  let evidence, candidate, rollback, dossier, cm, rm, qr;
  try{
    evidence=await ordinaryDir(evidenceDir);
    candidate=await ordinaryDir(candidateDir);
    rollback=await ordinaryDir(rollbackDir);
    if(overlap(evidence,candidate)||overlap(evidence,rollback)||overlap(candidate,rollback))return noGo(['DIRECTORIES_NOT_ISOLATED']);
    for(const file of [candidateManifest,rollbackManifest,qualityReport]){
      const real=await realpath(file);
      if([candidate,rollback,evidence].some(dir=>contains(dir,real)))return noGo(['TRUST_INPUT_NOT_SEPARATE']);
    }
    [dossier,cm,rm,qr]=await Promise.all([
      jsonFile(path.join(evidence,'dossier.json')),jsonFile(candidateManifest),jsonFile(rollbackManifest),jsonFile(qualityReport),
    ]);
  }catch{return noGo(['INPUT_UNREADABLE']);}
  const d=dossier.data;
  if(!exact(d,['schema','environment','targetCode','candidateRevision','rollbackRevision','candidateManifestSha256','rollbackManifestSha256','receipts'])
    ||d.schema!==1||d.environment!=='preproduction'||!code(d.targetCode)||d.candidateRevision!==revision
    ||!hex(d.rollbackRevision,40)||d.rollbackRevision===revision||!hex(d.candidateManifestSha256,64)
    ||!hex(d.rollbackManifestSha256,64)||!exact(d.receipts,READINESS_CHECKS))return noGo(['DOSSIER_INVALID']);
  if(cm.hash!==d.candidateManifestSha256||rm.hash!==d.rollbackManifestSha256)return noGo(['TRUST_MANIFEST_HASH_MISMATCH']);
  try{assertPassedQuality(qr.data,revision);}catch{return noGo(['FULL_QUALITY_REPORT_REQUIRED']);}
  try{await verifyHandoff({directory:candidate,trustedManifest:cm.data,revision,mode:'candidate'});}
  catch{return noGo(['CANDIDATE_INTEGRITY_FAILED']);}
  try{await verifyHandoff({directory:rollback,trustedManifest:rm.data,revision:d.rollbackRevision,mode:'candidate'});}
  catch{return noGo(['ROLLBACK_INTEGRITY_FAILED']);}
  const checks=[],issues=[];
  for(const id of READINESS_CHECKS){
    const pointer=d.receipts[id];
    if(!hex(pointer,64)){issues.push(id+':MISSING_OR_INVALID_HASH');continue;}
    let receipt;
    try{receipt=await jsonFile(path.join(evidence,id+'.json'));}
    catch{issues.push(id+':RECEIPT_UNREADABLE');continue;}
    if(receipt.hash!==pointer){issues.push(id+':HASH_MISMATCH');continue;}
    const r=receipt.data,metric=metrics[id];
    const keys=['schema','check','environment','targetCode','candidateRevision','rollbackRevision','candidateManifestSha256','rollbackManifestSha256','observedAt','reviewerCode','status'];
    if(metric)keys.push(metric);
    if(!exact(r,keys)||r.schema!==1||r.check!==id||r.environment!=='preproduction'||r.targetCode!==d.targetCode
      ||r.candidateRevision!==revision||r.rollbackRevision!==d.rollbackRevision
      ||r.candidateManifestSha256!==cm.hash||r.rollbackManifestSha256!==rm.hash||!code(r.reviewerCode)){
      issues.push(id+':SCOPE_OR_SCHEMA_MISMATCH');continue;
    }
    if(!within(r.observedAt,now,backupChecks.has(id)?DAY:30*DAY)){
      issues.push(id+':STALE_OR_INVALID_DATE');continue;
    }
    if(r.status!=='passed'){issues.push(id+':NOT_PASSED');continue;}
    if(metric&&(!Number.isSafeInteger(r[metric])||r[metric]<0||r[metric]>limits[metric])){
      issues.push(id+':RECOVERY_OBJECTIVE_NOT_MET');continue;
    }
    checks.push(id);
  }
  if(issues.length)return noGo(issues,checks);
  return {verdict:'REVIEW_REQUIRED',publication:'blocked',scope:'preproduction-evidence-only',verifiedChecks:checks,
    requiredChecks:READINESS_CHECKS.length,issues:[],limits:{...limits},note:'Human verification of source evidence, production backup, live permissions and authorization still required.'};
}
