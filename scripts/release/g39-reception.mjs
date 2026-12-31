// G39: collect and independently check a bounded set of synthetic CI evidence.
// A digest is a byte-integrity check, not an institutional signature or authorization.
import {createHash} from 'node:crypto';
import {readFileSync,lstatSync,realpathSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve,relative,sep} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {qualityPlan,qualityVerdict} from '../quality/plan.mjs';

const digest=b=>createHash('sha256').update(b).digest('hex');
const sha=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const rev=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s);
const parse=b=>JSON.parse(b.toString('utf8'));
const MAX=2*1024*1024;
const phases={
 'phase393a-g31-reconciliation.json':['atomicFinalDecision','identityResolution','sourceEvidence','passportIsolation','anonymousVerification'],
 'phase393a-g32-public-verification.json':['anonymousLicense','grade','competitionDocument','receiptIntegrity','sharedQuota'],
 'phase393a-g33-public-gateway.json':['dedicatedRoles','sharedSourceQuota','archiveIntegrity','supervision','historicalLicense'],
 'phase393a-g34-trust-chain.json':['independentApprovals','rotationAndRevocation','archiveBinding','restorationLedger','immutable'],
 'phase393a-g35-archive-operations.json':['discovery','leaseRecovery','spoolBinding','independentCompletion','sealedHistory'],
 'phase393a-g36-continuity.json':['roleBoundary','inventory','incidentGovernance','revocation','sealedHistory'],
 'phase393a-g37-qualification.json':['audit','anchorBinding','independentApproval','latch'],
 'phase393a-g38-industrialization.json':['segmentedAudit','witnessLifecycle','dossierBoundary'],
 'phase393a-g39-reception.json':['g38Regression','witnessMirror','recheckBinding','roleBoundary'],
};
const ledgers=Array.from({length:8},(_,i)=>`phase393a-g${i+32}-contract-ledger.json`);
const reports=['quick/report.json','full/report.json'];
const sqlFiles=[...Object.keys(phases),...ledgers,'phase393a-g31-concurrency.json','phase393a-g32-quota-concurrency.json'];
// Historical G31–G39 SQL evidence is emitted by the complete-quality job only.
// The business-schema job independently emits G44/G45 reports, which retain their
// own exact-SHA business/full convergence gates. Never relabel full-job bytes as
// independent business-job evidence.
export const evidenceNames=Object.freeze([...reports,...sqlFiles.map(f=>'full/'+f)]);
const checkedKeys=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
function bounded(base,name){
 if(!evidenceNames.includes(name))throw Error('Evidence path');
 const root=realpathSync(base),p=resolve(root,name),st=lstatSync(p);
 if(!st.isFile()||st.isSymbolicLink()||st.size<1||st.size>MAX||realpathSync(p)!==p||relative(root,p).startsWith('..'+sep))throw Error('Evidence file boundary');
 const raw=readFileSync(p);if(raw.length!==st.size||raw.length>MAX)throw Error('Evidence size');return raw;
}
function qualityValid(report,mode,revision){
 if(report?.revision!==revision||report.mode!==mode||!Array.isArray(report.results))return false;
 const plan=qualityPlan(mode);
 return report.verdict===(mode==='quick'?'targeted-passed':'automated-passed')&&qualityVerdict(mode,plan,report.results)===report.verdict
 &&plan.every(p=>{const a=report.results.filter(r=>r?.id===p.id);return a.length===1&&a[0].label===p.label&&Number.isFinite(a[0].durationMs)&&a[0].durationMs>=0;});
}
function sqlValid(name,r,revision){
 if(!r||r.revision!==revision)return false;
 if(ledgers.includes(name))return r.critical?.remaining===0&&r.critical?.newlyVisibleColumns===0;
 if(r.productionAccess!==0)return false;
 if(name==='phase393a-g31-concurrency.json')return r.sessions===2&&r.finalDecisions===1&&r.effects===1;
 if(name==='phase393a-g32-quota-concurrency.json')return r.sessions===2&&r.accepted===1&&r.throttled===1;
 if(!phases[name]?.every(k=>r[k]==='passed'))return false;
 if(name==='phase393a-g31-reconciliation.json')return true;
 return r.publication==='blocked'&&Number.isSafeInteger(r.tableCount)&&r.tableCount>0&&r.rlsTables===r.tableCount
 &&(name!=='phase393a-g32-public-verification.json'||r.legacyBypass==='blocked')
 &&(!['phase393a-g34-trust-chain.json','phase393a-g35-archive-operations.json','phase393a-g36-continuity.json','phase393a-g37-qualification.json','phase393a-g38-industrialization.json','phase393a-g39-reception.json'].includes(name)||r.physicalWorm==='not-qualified');
}
export function inspectReception({revision,read,manifestRaw=null,manifestPin=null}){
 // Only a separately obtained pin is accepted; collecting a manifest never proves its provenance.
 let pins=null,independent=false;
 if(manifestRaw!==null||manifestPin!==null){
  if(!Buffer.isBuffer(manifestRaw)||manifestRaw.length>MAX||!sha(manifestPin)||digest(manifestRaw)!==manifestPin)throw Error('External manifest pin invalid');
  const m=parse(manifestRaw);
  if(!checkedKeys(m,['schema','revision','entries'])||m.schema!=='tkd365.g39.evidence-manifest.v1'||m.revision!==revision||!Array.isArray(m.entries)||m.entries.length!==evidenceNames.length)throw Error('External manifest scope');
  pins=new Map();
  for(const x of m.entries){if(!checkedKeys(x,['name','sha256'])||!evidenceNames.includes(x.name)||!sha(x.sha256)||pins.has(x.name))throw Error('External manifest entry');pins.set(x.name,x.sha256);}
  independent=true;
 }
 const checks=[],entries=[];
 for(const name of evidenceNames){
  let status='missing';
  try{
   const raw=read(name);
   if(!Buffer.isBuffer(raw)||raw.length<1||raw.length>MAX)throw Error('size');
   const hash=digest(raw);entries.push({name,sha256:hash});
   if(pins&&pins.get(name)!==hash)status='pin-mismatch';
   else if(!rev(revision))status='unverified-revision';
   else{
    const value=parse(raw);
    const valid=reports.includes(name)?qualityValid(value,name.split('/')[0],revision):sqlValid(name.split('/')[1],value,revision);
    status=valid?'passed':'invalid-or-failed';
   }
  }catch(e){status=e?.code==='ENOENT'?'missing':'unreadable';}
  checks.push({name,status});
 }
 const passed=checks.filter(c=>c.status==='passed').length;
 const all=passed===evidenceNames.length;
 const report={schema:'tkd365.g39.reception.v1',revision:rev(revision)?revision:null,scope:'synthetic-ci-only',
  evidenceIntegrity:independent?(all?'externally-pinned-bytes-matched':'external-pin-check-incomplete'):'collected-unattested',
  checks,passed,required:checks.length,technicalStatus:all?(independent?'eligible-for-independent-technical-review':'automated-evidence-collected'):'incomplete',
  decision:'NO-GO',publication:'blocked',productionAccess:0,physicalWorm:'not-qualified',multisite:'not-qualified',institutionalDecision:'not-granted'};
 return {report,manifest:{schema:'tkd365.g39.evidence-manifest.v1',revision:report.revision,entries}};
}
export function receiptMarkdown(r){
 return ['# TKD365 Pro — Procès-verbal technique provisoire G39','',
  'Révision : '+(r.revision??'non vérifiée'),'',
  '**NO-GO — Autorisation de publication non accordée.**','',
  'Contrôles conformes : '+r.passed+'/'+r.required+' · '+r.technicalStatus+' · '+r.evidenceIntegrity,'',
  '| Preuve attendue | État |','|---|---|',...r.checks.map(c=>'| '+c.name+' | '+c.status+' |'),'',
  'Préuves de laboratoire uniquement. Les attestations de conservation WORM physique, continuité multisites, audit indépendant, sécurité et protection des données restent à valider par les autorités compétentes. Aucun déploiement ni migration.','',
  'Le portail public demeure gratuit et accessible sans connexion obligatoire.',''].join('\n');
}
function main(){
 const root=fileURLToPath(new URL('../../',import.meta.url)),base=resolve(root,'quality-results');
 const [cmd,revisionArg,manifestPath,pin,...extra]=process.argv.slice(2);
 if(extra.length||!['collect','verify'].includes(cmd)||(cmd==='collect'&&revisionArg!==undefined)||(cmd==='verify'&&(!rev(revisionArg)||!manifestPath||!sha(pin))))throw Error('Usage: collect | verify REVISION MANIFEST EXTERNAL_SHA256');
 let revision=null;
 try{
  const top=execFileSync('git',['rev-parse','--show-toplevel'],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
  if(realpathSync(top)===realpathSync(root))revision=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
 }catch{}
 if(cmd==='verify'&&revision!==revisionArg)throw Error('Checkout revision mismatch');
 let manifestRaw=null;
 if(cmd==='verify'){
  const st=lstatSync(manifestPath);if(!st.isFile()||st.isSymbolicLink()||st.size>MAX)throw Error('Manifest boundary');
  manifestRaw=readFileSync(manifestPath);
 }
 const {report,manifest}=inspectReception({revision,read:n=>bounded(base,n),manifestRaw,manifestPin:cmd==='verify'?pin:null});
 const out=resolve(base,'reception');mkdirSync(out,{recursive:true});
 const stem=cmd==='verify'?'verified':'collected';
 writeFileSync(resolve(out,stem+'-report.json'),JSON.stringify(report,null,2)+'\n');
 writeFileSync(resolve(out,stem+'-report.md'),receiptMarkdown(report));
 if(cmd==='collect')writeFileSync(resolve(out,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
 console.log(receiptMarkdown(report));
 if(report.technicalStatus==='incomplete')process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main();
