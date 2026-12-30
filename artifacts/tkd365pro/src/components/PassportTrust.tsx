'use client';
import {useEffect,useRef,useState} from 'react';
import {useAuth} from '@/contexts/AuthContext';
import {createClient} from '@/lib/supabase/client';
import {verifyPassportArchive} from '@/lib/passportArchiveVerification';
import {uuidPattern} from '@/lib/institutionalVerification';
import {QRCodeSVG} from 'qrcode.react';
import {extractLicenseProofs,publicVerificationUrl} from '@/lib/publicDocumentVerification';

type Subject={id:string;name:string};
type Case={id:string;kind:string;grade:string;status:string;purpose:string;target?:string;org?:string;expires?:string;actor:string};
type Key={key:string;status:string;spki:string};
type Mandate={id:string;athlete:string;until:string};
type History={license_lineage?:unknown;athlete:Record<string,unknown>;grades:Record<string,unknown>[];declared_grades:Record<string,unknown>[];legacy_exams:Record<string,unknown>[];transfers:Record<string,unknown>[];milestones:Record<string,unknown>[];competitions:Record<string,unknown>[]};
const box='block w-full border rounded p-2 mb-2';
const btn='border rounded p-2';
const labels:Record<string,string>={grades:'Grades certifiés',declared_grades:'Grades déclarés (non certifiés)',legacy_exams:'Examens historiques déclarés (non certifiés)',transfers:'Historique des clubs (déclaré)',milestones:'Autres distinctions déclarées',competitions:'Documents de compétition'};
const fieldLabels:Record<string,string>={name:'Athlète',license:'Licence enregistrée',belt:'Ceinture',status:'Statut',grade:'Grade',date:'Date',title:'Intitulé',from:'Club précédent',to:'Club suivant',kind:'Type',competition:'Compétition',version:'Version',category:'Catégorie',id:'Référence'};
const entries=(r:Record<string,unknown>)=>Object.entries(r).filter(([,v])=>typeof v==='string'||typeof v==='number').map(([k,v])=><p key={k} className="break-all">{fieldLabels[k]||k} : {String(v)}</p>);
export default function PassportTrust(){
 const {user,profile}=useAuth(),staff=profile?.id===user?.id&&profile?.isActive===true&&(profile.isSuperAdmin||(profile.role==='federation'&&!profile.isIndependentOrganizer));
 const [subjects,setSubjects]=useState<Subject[]>([]),[history,setHistory]=useState<History|null>(null),[cases,setCases]=useState<Case[]>([]),[keys,setKeys]=useState<Key[]>([]),[mandates,setMandates]=useState<Mandate[]>([]),[delivered,setDelivered]=useState<Record<string,unknown>|null>(null);
 const [grade,setGrade]=useState(''),[target,setTarget]=useState(''),[org,setOrg]=useState(''),[mandate,setMandate]=useState(''),[purpose,setPurpose]=useState(''),[replacement,setReplacement]=useState(''),[spki,setSpki]=useState(''),[days,setDays]=useState('1'),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const sequence=useRef(0),requests=useRef(new Map<string,string>()),expires=useRef(new Map<string,string>());
 const reset=()=>{sequence.current++;requests.current.clear();expires.current.clear();setSubjects([]);setHistory(null);setCases([]);setKeys([]);setMandates([]);setDelivered(null);setGrade('');setTarget('');setOrg('');setMandate('');setPurpose('');setReplacement('');setSpki('');setMessage('');setBusy(false);};
 useEffect(()=>{reset();return()=>{sequence.current++;};},[user?.id]);
 async function call(rpc:string,args:Record<string,unknown>,onResult:(data:any)=>void,mutation=false){
  if(navigator.onLine===false){setMessage('Connexion requise. Aucune donnée ni mutation mise en cache.');return;}
  const seq=++sequence.current;setBusy(true);setDelivered(null);setMessage('');
  if(mutation){const key=JSON.stringify(args);args={...args,p_request:requests.current.get(key)||crypto.randomUUID()};requests.current.set(key,String(args.p_request));}
  try{const {data,error}=await createClient().rpc(rpc,args);if(seq!==sequence.current)return;if(error||!data)throw Error();onResult(data);}
  catch{if(seq===sequence.current)setMessage('Action refusée, conflit ou service indisponible.');}
  finally{if(seq===sequence.current)setBusy(false);}
 }
 function registry(op:string,args:Record<string,unknown>={},mutation=false,then?:(data:any)=>void){void call('phase392_registry',{p_operation:op,...args},then||(()=>setMessage('Action enregistrée. Actualisez la liste.')),mutation);}
 function transmit(){
  const key=JSON.stringify([grade,target,org,mandate,purpose,days]);const until=expires.current.get(key)||new Date(Date.now()+Number(days)*86400000-60000).toISOString();expires.current.set(key,until);
  registry('transfer_propose',{p_grade:grade,p_target:target,p_org:org,p_mandate:mandate||null,p_purpose:purpose,p_expires:until},true);
 }
 async function verifyFile(file:File|undefined){
  if(!file||file.size>200000||navigator.onLine===false){setMessage('Fichier JSON valide et connexion requis.');return;}
  const seq=++sequence.current;setBusy(true);setMessage('');
  try{
   const db=createClient();const ok=await verifyPassportArchive(await file.text(),async id=>{const {data,error}=await db.rpc('phase392_anchor_check',{p_anchor:id});if(error||!data)throw Error();return data;},async id=>{const {data,error}=await db.rpc('phase392_key_check',{p_key:id});if(error||!data)throw Error();return data;});
   if(seq===sequence.current)setMessage(ok?'Signature technique, ancrage et statut vérifiés.':'Archive non vérifiable : signature, ancrage, clé, statut ou navigateur incompatible.');
  }catch{if(seq===sequence.current)setMessage('Vérification indisponible.');}finally{if(seq===sequence.current)setBusy(false);}
 }
 async function proposeKey(){
  try{const bytes=Uint8Array.from(atob(spki.trim()),c=>c.charCodeAt(0));const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');registry('key_propose',{p_key:digest,p_spki:spki.trim()},true);}catch{setMessage('Clé SPKI Ed25519 invalide.');}
 }
 return <section className="bg-white border rounded-xl p-5 space-y-4 print:hidden">
  <h2 className="font-bold text-xl text-navy-900">Historique sportif et transmission</h2>
  <p className="text-sm">Les éléments déclarés sont distincts des diplômes et résultats certifiés. Actualisez depuis le serveur avant toute démarche officielle.</p>
  <button className={btn} disabled={busy} onClick={()=>void call('phase392_history',{},d=>{if(!Array.isArray(d.subjects))throw Error();setSubjects(d.subjects);setHistory(null);})}>Mes passeports / personnes représentées</button>
  {subjects.map(s=><button key={s.id} className={btn+' mr-2'} disabled={busy} onClick={()=>{setHistory(null);void call('phase392_history',{p_athlete:s.id},setHistory);}}>{s.name}</button>)}
  {history&&<div className="space-y-2 border rounded p-3">{entries(history.athlete)}{Object.entries(labels).map(([k,label])=><details key={k}><summary>{label}</summary>{(history[k as keyof History] as Record<string,unknown>[]).map((r,i)=><div key={i} className="border-t p-2 text-sm">{entries(r)}</div>)}</details>)}</div>}
  {history&&extractLicenseProofs(history.license_lineage).length>0&&<details className="border rounded-lg p-3"><summary className="font-semibold">Preuves de vérification des licences délivrées</summary>
   <p className="text-sm text-slate-600 mt-2">Références issues du registre fédéral scellé. Ce QR permet le contrôle public, il ne délivre pas une nouvelle licence.</p>
   {extractLicenseProofs(history.license_lineage).map(proof=><div key={proof.id} className="border-t mt-3 pt-3 text-sm space-y-1">
    <p className="font-semibold">Numéro : {proof.number}</p><p>Dates indiquées : {proof.from} — {proof.until}</p>
    <QRCodeSVG size={124} value={publicVerificationUrl(window.location.origin,import.meta.env.BASE_URL,'license',proof.id,proof.seal)}/>
    <p className="break-all">Référence : {proof.id}</p><p className="text-xs break-all">Empreinte : {proof.seal}</p>
   </div>)}
  </details>}
  <details><summary className="font-medium">Mandats et transmissions à une ligue habilitée</summary>
   <p className="text-sm">Consentement explicite du titulaire majeur ou de son représentant validé. Aucune pièce jointe ni envoi externe. Accès limité à un compte de ligue identifié, sept jours au maximum.</p>
   <button className={btn} disabled={busy} onClick={()=>registry('my_mandates',{},false,d=>setMandates(d.rows))}>Mes mandats actifs</button>
   {mandates.map(m=><div className="border rounded p-2 text-sm" key={m.id}><p>Mandat {m.id} · {m.until}</p><button disabled={busy} onClick={()=>setMandate(m.id)}>Utiliser ce mandat</button> · <button disabled={busy||!purpose.trim()} onClick={()=>registry('mandate_withdraw',{p_id:m.id,p_purpose:purpose},true)}>Retirer le mandat (motif requis)</button></div>)}
   <label>UUID du diplôme<input className={box} value={grade} onChange={e=>setGrade(e.target.value.trim())}/></label>
   <label>UUID du compte destinataire<input className={box} value={target} onChange={e=>setTarget(e.target.value.trim())}/></label>
   <label>UUID de la ligue<input className={box} value={org} onChange={e=>setOrg(e.target.value.trim())}/></label>
   <label>Mandat (vide pour titulaire majeur)<input className={box} value={mandate} onChange={e=>setMandate(e.target.value.trim())}/></label>
   <label>Finalité / motif<input className={box} maxLength={500} value={purpose} onChange={e=>setPurpose(e.target.value)}/></label>
   <label>Durée<select className={box} value={days} onChange={e=>setDays(e.target.value)}><option value="1">1 jour</option><option value="3">3 jours</option><option value="7">7 jours</option></select></label>
   <button className={btn} disabled={busy||![grade,target,org].every(v=>uuidPattern.test(v))||!!mandate&&!uuidPattern.test(mandate)||!purpose.trim()} onClick={transmit}>Consentir à la transmission</button>
  </details>
  {staff&&<details><summary className="font-medium">Rectifications et clés institutionnelles</summary>
   <p className="text-sm">La correction retire le diplôme initial sans altérer le résultat source. Le remplacement nécessite une source corrigée et un nouveau diplôme approuvé.</p>
   <label>UUID du diplôme à rectifier<input className={box} value={grade} onChange={e=>setGrade(e.target.value.trim())}/></label><label>Motif<input className={box} maxLength={500} value={purpose} onChange={e=>setPurpose(e.target.value)}/></label>
   <button className={btn} disabled={busy||!uuidPattern.test(grade)||!purpose.trim()} onClick={()=>registry('correction_propose',{p_grade:grade,p_purpose:purpose},true)}>Proposer la rectification</button>
   <label>UUID du diplôme de remplacement approuvé<input className={box} value={replacement} onChange={e=>setReplacement(e.target.value.trim())}/></label>
   <label>Clé publique Ed25519 SPKI DER en Base64 (jamais la clé privée)<input className={box} maxLength={60} value={spki} onChange={e=>setSpki(e.target.value.trim())}/></label>
   <button className={btn} disabled={busy||spki.length!==60} onClick={()=>void proposeKey()}>Proposer la clé</button> <button className={btn} disabled={busy} onClick={()=>registry('keys',{},false,d=>setKeys(d.rows))}>Clés enregistrées</button>
   {keys.map(k=><div className="border rounded p-2 break-all" key={k.key}><p>{k.status} · {k.key}</p>{k.status==='pending'&&<button disabled={busy} onClick={()=>registry('key_approve',{p_key:k.key},true)}>Approuver (second agent)</button>} {k.status==='active'&&<button disabled={busy||!purpose.trim()} onClick={()=>registry('key_retire',{p_key:k.key,p_purpose:purpose},true)}>Retirer de la signature</button>} {k.status!=='revoked'&&<button disabled={busy||!purpose.trim()} onClick={()=>registry('key_revoke',{p_key:k.key,p_purpose:purpose},true)}>Révoquer</button>}</div>)}
  </details>}
  <details><summary className="font-medium">Vérifier une archive signée</summary><p className="text-sm">Le fichier reste sur votre appareil. Seules les références d’ancrage et de clé publique sont interrogées. Vérification technique, non juridique.</p><input type="file" accept=".json,application/json" disabled={busy} onChange={e=>{const file=e.target.files?.[0];e.target.value='';void verifyFile(file);}}/></details>
  <button className={btn} disabled={busy} onClick={()=>registry('cases',{},false,d=>setCases(d.rows))}>Actualiser les dossiers</button>
  {cases.map(c=><div className="border rounded p-2 text-sm" key={c.id}><p>{c.kind==='transfer'?'Transmission':'Rectification'} · {c.status} · {c.purpose}</p><p className="break-all">Diplôme : {c.grade}</p>
   {c.kind==='transfer'&&c.target===user?.id&&c.status==='pending'&&<button disabled={busy} onClick={()=>registry('transfer_accept',{p_id:c.id},true)}>Accepter</button>}
   {c.kind==='transfer'&&c.target===user?.id&&c.status==='accepted'&&<button disabled={busy} onClick={()=>registry('transfer_read',{p_id:c.id},false,d=>setDelivered(d.payload))}>Consulter le document transmis</button>}
   {staff&&c.kind==='correction'&&c.status==='pending'&&<button disabled={busy} onClick={()=>registry('correction_approve',{p_id:c.id},true)}>Valider (second agent)</button>}
   {staff&&c.kind==='correction'&&c.status==='corrected'&&<button disabled={busy||!uuidPattern.test(replacement)} onClick={()=>registry('correction_replace',{p_id:c.id,p_replacement:replacement},true)}>Relier le remplacement</button>}
   {(staff||c.actor===user?.id)&&['pending','accepted'].includes(c.status)&&<button disabled={busy} onClick={()=>registry('case_withdraw',{p_id:c.id},true)}> Retirer le dossier</button>}
  </div>)}
  {delivered&&<div className="border p-3">{entries(delivered)}</div>}{message&&<p role="alert">{message}</p>}
 </section>;
}
