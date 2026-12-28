// Local institutional demonstration only. No personal data, real accounts,
// staging approval, network writes or automatic human sign-off.
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat,open,mkdir,writeFile,rm,realpath } from 'node:fs/promises';
import { dirname,join,resolve,basename,sep } from 'node:path';
import { qualityPlan,qualityVerdict } from '../quality/plan.mjs';
import { demoScenes } from '../demo/demo-sandbox.mjs';

const sha=b=>createHash('sha256').update(b).digest('hex');
const rev=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const exact=(o,keys)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const utc=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v?Date.parse(v):NaN;
const time=(v,min,max)=>Number.isFinite(utc(v))&&utc(v)>=min&&utc(v)<=max;
const json=v=>JSON.stringify(v,null,2)+'\n';
const common=(revision,evidenceId)=>({schema:1,scope:'local-institutional-demo-only',revision,evidenceId,publication:'blocked',realDataPilot:'blocked'});
const checkRows=[
 ['SAFETY','technical','toutes','Confirmer le poste dédié, la boucle locale, l’absence de compte réel et le bandeau sur les scènes.','Aucune origine réelle ; bandeau fictif et lecture seule visible.','isolation'],
 ['LOGIN','public','connexion','Ouvrir la route réservée sans session et observer la connexion, sans saisir de données.','Connexion affichée ; accès à la compétition refusé.','access'],
 ['SUSPENSION','privacy','acces-suspendu','Ouvrir le profil suspendu fictif.','Accès suspendu affiché ; aucun contenu de compétition.','access'],
 ['COMMAND','federation','supervision','Identifier la compétition fictive, le centre de commandement et la supervision technique.','Les informations synthétiques sont lisibles et distinguées.','workflow'],
 ['PROJECTION','functional','supervision','Rechercher Athlète fictif A et retrouver le créneau associé.','Le créneau et la projection sont visibles, sans action réelle.','workflow'],
 ['TATAMI','arbitre','tatami','Ouvrir la session Recette, repérer les indicateurs et commandes, sans saisir de score.','Le tatami et son état fictif sont lisibles.','workflow'],
 ['PSS_REF','arbitre','pss-arbitre','Repérer la commande Saisie manuelle, sans l’activer.','Commande visible pour l’arbitre de simulation.','access'],
 ['PSS_FED','federation','pss-federation','Comparer la même interface, sans essayer d’écrire.','Commande Saisie manuelle absente pour la fédération non arbitre.','access'],
 ['MOBILE','club','supervision-mobile','Examiner la capture mobile de CI et, si possible, le viewport local simulé.','Bandeau et lecture des informations sans défilement horizontal gênant.','display'],
 ['RECONNECT','technical','supervision-mobile','Répéter le contrôle isolé de coupure/reconnexion de la CI ou regarder son rejeu guidé.','Projection exploitable suspendue hors ligne, reprise après nouvelle lecture fictive.','continuity'],
 ['WRITE_DENIAL','technical','toutes','Examiner le rapport Phase 31 et les refus synthétiques du serveur, sans déclencher de mutation réelle.','Les sept tentatives simulées sont refusées ; aucun service réel connecté.','isolation'],
 ['LIMITS','functional','clôture','Expliquer aux représentants clubs, athlètes et public les parcours non couverts, le matériel et la prochaine recette.','Les limites et la décision de non-publication sont comprises.','workflow'],
];
export const institutionalChecks=Object.freeze(checkRows.map(([id,role,scene,instruction,expected,category])=>Object.freeze({id,role,scene,instruction,expected,category})));
export const incidentCategories=Object.freeze({
 isolation:Object.freeze({severity:'P1',owner:'technical',reviewer:'privacy'}),
 access:Object.freeze({severity:'P1',owner:'technical',reviewer:'privacy'}),
 continuity:Object.freeze({severity:'P2',owner:'technical',reviewer:'functional'}),
 workflow:Object.freeze({severity:'P2',owner:'functional',reviewer:'federation'}),
 display:Object.freeze({severity:'P3',owner:'technical',reviewer:'club'}),
});
const byCheck=new Map(institutionalChecks.map(c=>[c.id,c]));
const cases=Object.freeze([...demoScenes.map(s=>({scene:s.id,viewport:'desktop'})),{scene:'supervision',viewport:'mobile'}]);
const captureName=c=>c.scene+'-'+c.viewport+'.png';
const key=c=>c.scene+':'+c.viewport;
const blocked={publication:'blocked',realDataPilot:'blocked',stagingApproval:'not-granted',humanVerification:'required'};

// Reads limited ordinary files, never follows the final path symlink.
export async function boundedRead(file,limit=262144){
 const s=await lstat(file);
 if(!s.isFile()||s.isSymbolicLink()||s.size<1||s.size>limit)throw Error('Input refused');
 const h=await open(file,constants.O_RDONLY|constants.O_NOFOLLOW);
 try{
  const checked=await h.stat();
  if(!checked.isFile()||checked.dev!==s.dev||checked.ino!==s.ino||checked.size!==s.size)throw Error('Input changed');
  const b=Buffer.alloc(s.size);let offset=0;
  while(offset<b.length){const {bytesRead}=await h.read(b,offset,b.length-offset,offset);if(!bytesRead)throw Error('Input changed');offset+=bytesRead;}
  if((await h.stat()).size!==b.length)throw Error('Input changed');
  return b;
 }finally{await h.close();}
}
async function ordinaryDirectory(path){
 const s=await lstat(path);
 if(!s.isDirectory()||s.isSymbolicLink())throw Error('Directory refused');
}
export function validateDemoEvidence(quality,demo,revision,{interim=false}={}){
 if(!rev(revision)||quality?.revision!==revision||quality.mode!=='full'||!Array.isArray(quality.results))throw Error('Quality evidence refused');
 const all=qualityPlan('full'),prerequisites=all.slice(0,all.findIndex(s=>s.id==='institutional-fixture'));
 if(interim){
  if(quality.results.length!==prerequisites.length||!prerequisites.every(p=>quality.results.filter(r=>r.id===p.id&&r.status==='passed').length===1))throw Error('Prior checks incomplete');
 }else if(quality.verdict!=='automated-passed'||qualityVerdict('full',all,quality.results)!=='automated-passed')throw Error('Full check required');
 if(!exact(demo,['revision','scope','status','capturesDirectory','results','serverReadOnly','offlineReconnection','externalServices','publication','realDataPilot'])||demo.revision!==revision||demo.scope!=='loopback-fixture-read-only'||demo.status!=='local-demo-verified'||!/^phase31-demo-[a-zA-Z0-9]{6}$/.test(demo.capturesDirectory)||demo.serverReadOnly!==true||demo.offlineReconnection!==true||demo.externalServices!=='not-connected'||demo.publication!=='blocked'||demo.realDataPilot!=='blocked'||!Array.isArray(demo.results)||demo.results.length!==cases.length)throw Error('Demo evidence refused');
 const seen=new Set();
 for(const row of demo.results){
  if(!exact(row,['scene','viewport','capture','blockedWrite','readOnly'])||!cases.some(c=>key(c)===key(row))||seen.has(key(row))||row.capture!==captureName(row)||row.blockedWrite!==true||row.readOnly!==true)throw Error('Scene evidence refused');
  seen.add(key(row));
 }
 return cases.map(c=>({...c,capture:captureName(c)}));
}
export async function loadDemoEvidence(resultDir,revision,options){
 await ordinaryDirectory(resultDir);
 const quality=JSON.parse((await boundedRead(join(resultDir,'report.json'))).toString('utf8'));
 const demoBytes=await boundedRead(join(resultDir,'phase31-demo-rehearsal.json'));
 const demo=JSON.parse(demoBytes.toString('utf8')),expected=validateDemoEvidence(quality,demo,revision,options);
 const directory=join(resultDir,demo.capturesDirectory);
 await ordinaryDirectory(directory);
 const captures=[];
 for(const c of expected){
  const bytes=await boundedRead(join(directory,c.capture),12*1024*1024);
  if(bytes.length<1001||!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw Error('Capture refused');
  captures.push({...c,bytes:bytes.length,sha256:sha(bytes)});
 }
 const core={revision,demoReportSha256:sha(demoBytes),captureDirectory:demo.capturesDirectory,captures};
 return {...core,evidenceId:sha(Buffer.from(json(core)))};
}
export function emptyInstitutionalRegister(revision,evidenceId){
 if(!rev(revision)||!digest(evidenceId))throw Error('Invalid evidence reference');
 return {...common(revision,evidenceId),results:institutionalChecks.map(c=>({check:c.id,status:'pending',observedAt:null,reviewerRole:null,incident:null})),incidents:[]};
}
/** No invented approval: structured declarations can only be ready for human review. */
export function reviewInstitutionalRegister(register,{revision,evidenceId,now=Date.now()}={}){
 const empty={schema:1,scope:'local-institutional-review',status:'invalid-register',...blocked,checks:institutionalChecks.map(c=>({check:c.id,status:'unconfirmed'})),incidents:{open:{P1:0,P2:0,P3:0},closed:{P1:0,P2:0,P3:0}}};
 if(!rev(revision)||!digest(evidenceId)||!exact(register,['schema','scope','revision','evidenceId','publication','realDataPilot','results','incidents'])||register.schema!==1||register.scope!=='local-institutional-demo-only'||register.revision!==revision||register.evidenceId!==evidenceId||register.publication!=='blocked'||register.realDataPilot!=='blocked'||!Array.isArray(register.results)||register.results.length!==institutionalChecks.length||!Array.isArray(register.incidents)||register.incidents.length>100)return empty;
 const incidents=new Map(),counts={open:{P1:0,P2:0,P3:0},closed:{P1:0,P2:0,P3:0}};
 for(const i of register.incidents){
  const c=byCheck.get(i?.check),rule=typeof i?.category==='string'&&Object.hasOwn(incidentCategories,i.category)?incidentCategories[i.category]:null;
  if(!exact(i,['id','check','category','state','detectedAt','resolvedAt','retestedAt','ownerRole','reviewerRole'])||typeof i.id!=='string'||!/^OBS-(?!000)\d{3}$/.test(i.id)||incidents.has(i.id)||!c||!rule||(i.category!==c.category&&i.category!=='isolation'&&i.category!=='display')||!['open','closed'].includes(i.state)||!time(i.detectedAt,0,now))return empty;
  if(i.state==='open'){
   if([i.resolvedAt,i.retestedAt,i.ownerRole,i.reviewerRole].some(v=>v!==null))return empty;
  }else if(!time(i.resolvedAt,utc(i.detectedAt),now)||!time(i.retestedAt,utc(i.resolvedAt),now)||i.ownerRole!==rule.owner||i.reviewerRole!==rule.reviewer||i.ownerRole===i.reviewerRole)return empty;
  incidents.set(i.id,i);counts[i.state][rule.severity]++;
 }
 const results=new Map();
 for(const row of register.results){
  const c=byCheck.get(row?.check);
  if(!exact(row,['check','status','observedAt','reviewerRole','incident'])||!c||results.has(c.id)||!['pending','passed','failed','not-observed'].includes(row.status))return empty;
  const linked=incidents.get(row.incident);
  if(row.status==='pending'||row.status==='not-observed'){
   if(row.incident!==null||row.observedAt!==null||row.reviewerRole!==null)return empty;
  }else if(!time(row.observedAt,0,now)||row.reviewerRole!==c.role)return empty;
  else if(row.status==='failed'){
   if(!linked||linked.check!==c.id||(linked.category!==c.category&&linked.category!=='isolation')||utc(linked.detectedAt)>utc(row.observedAt))return empty;
  }else if(row.incident!==null||[...incidents.values()].some(i=>i.check===c.id&&i.state==='closed'&&utc(i.retestedAt)>utc(row.observedAt)))return empty;
  results.set(c.id,row.status);
 }
 const checks=institutionalChecks.map(c=>({check:c.id,status:results.get(c.id)}));
 const open=Object.values(counts.open).reduce((a,b)=>a+b,0);
 const status=counts.open.P1?'critical-stop':open||checks.some(c=>c.status!=='passed')?'review-incomplete':'ready-for-human-review';
 return {...empty,status,checks,incidents:counts};
}
export async function writeInstitutionalPacket(output,evidence){
 if(!rev(evidence?.revision)||!digest(evidence?.evidenceId))throw Error('Invalid evidence reference');
 const register=emptyInstitutionalRegister(evidence.revision,evidence.evidenceId);
 await mkdir(output,{mode:0o700});
 try{
  const guide=['# TKD365 Pro — Grille de répétition institutionnelle','', 'DÉMONSTRATION LOCALE — DONNÉES FICTIVES — LECTURE SEULE','', 'Révision : '+evidence.revision,'', 'Éléments de preuve : '+evidence.evidenceId,'', 'Aucun résultat humain prérempli. Cocher uniquement après observation réelle de la démonstration locale ; ne pas confondre rapport automatisé et avis institutionnel. Les représentants de clubs, athlètes et public donnent leur avis, mais leurs parcours complets ne sont pas couverts.','', '| Code | Profil observateur | Scène | Exercice | Attendu | Résultat |','|---|---|---|---|---|---|', ...institutionalChecks.map(c=>'| '+[c.id,c.role,c.scene,c.instruction,c.expected,'À observer'].join(' | ')+' |'),'','## Observations et anomalies','', 'Utiliser une copie privée de registre.example.json. Codes uniquement : aucun nom, identifiant réel, date de naissance, pièce, jeton, URL réelle, capture personnelle ni texte libre. Une observation non effectuée est not-observed. Un échec exige un incident correspondant. Un P1 ouvert suspend la répétition ; P2/P3 non résolus bloquent la revue. Une correction et un nouveau test sont nécessaires ; une modification de code impose une nouvelle révision et un nouveau dossier.','', '| Catégorie | Gravité | Responsable | Relecture distincte |','|---|---|---|---|',...Object.entries(incidentCategories).map(([cat,r])=>'| '+[cat,r.severity,r.owner,r.reviewer].join(' | ')+' |'),'','## Clôture','', 'Le script peut seulement rendre ready-for-human-review. Validation collégiale par les responsables fonctionnel, technique, fédéral et protection des données dans un procès-verbal distinct, local et autorisé. Aucune préproduction ou mise en production autorisée.',''].join('\n');
  for(const [name,content] of [['grille-de-recette.md',guide],['registre.example.json',json(register)],['preuves-demonstration.json',json({...evidence,...blocked})],['referentiel-anomalies.json',json(incidentCategories)]]){
   await writeFile(join(output,name),content,{mode:0o600,flag:'wx'});
  }
 }catch(error){await rm(output,{recursive:true,force:true});throw error;}
 return {revision:evidence.revision,evidenceId:evidence.evidenceId,checks:institutionalChecks.length,files:4,...blocked,status:'packet-prepared'};
}
export async function outsideCheckout(root,path){
 const absolute=resolve(path),parent=dirname(absolute);await ordinaryDirectory(parent);
 const trusted=await realpath(root),actual=await realpath(parent);
 if(actual===trusted||actual.startsWith(trusted+sep))throw Error('Private output outside checkout required');
 return join(actual,basename(absolute));
}
