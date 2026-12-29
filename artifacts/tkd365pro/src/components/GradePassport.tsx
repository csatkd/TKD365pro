'use client';
import {useEffect,useRef,useState} from 'react';
import PassportTrust from './PassportTrust';
import {QRCodeSVG} from 'qrcode.react';
import {publicVerificationUrl} from '@/lib/publicDocumentVerification';
import {useAuth} from '@/contexts/AuthContext';
import {createClient} from '@/lib/supabase/client';
import {uuidPattern,statuses,type Status} from '@/lib/institutionalVerification';

type Grade={id:string;version:number;status:Status;fingerprint:string;token?:string|null;payload?:Record<string,unknown>;issued_at?:string|null};
type Guardian={id:string;athlete:string;representative:string;proof:string;digest:string;until:string;status:string};
const input='block w-full border rounded p-2 mb-2';
export default function GradePassport(){
 const {user,profile}=useAuth();
 const federal=profile?.id===user?.id&&profile?.isActive===true&&(profile.isSuperAdmin||(profile.role==='federation'&&!profile.isIndependentOrganizer));
 const [rows,setRows]=useState<Grade[]>([]),[guardians,setGuardians]=useState<Guardian[]>([]),[record,setRecord]=useState<Grade|null>(null);
 const [candidate,setCandidate]=useState(''),[athlete,setAthlete]=useState(''),[representative,setRepresentative]=useState(''),[proof,setProof]=useState(''),[digest,setDigest]=useState(''),[until,setUntil]=useState(''),[reason,setReason]=useState(''),[target,setTarget]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const sequence=useRef(0),requests=useRef(new Map<string,string>());
 useEffect(()=>{sequence.current++;requests.current.clear();setRows([]);setGuardians([]);setRecord(null);setCandidate('');setAthlete('');setRepresentative('');setProof('');setDigest('');setUntil('');setReason('');setTarget('');setMessage('');setBusy(false);return()=>{sequence.current++;};},[user?.id]);
 async function run(operation:string,params:Record<string,unknown>={}){
  if(navigator.onLine===false){setMessage('Connexion requise. Aucune opération sensible ne sera mise en file.');return;}
  const seq=++sequence.current;setBusy(true);setMessage('');setRecord(null);
  const body={p_operation:operation,...params};
  const args:Record<string,unknown>={...body};
  if(!['list','read','guardian_list'].includes(operation)){const k=JSON.stringify(body);args.p_request=requests.current.get(k)||crypto.randomUUID();requests.current.set(k,String(args.p_request));}
  try{const {data,error}=await createClient().rpc('phase391_registry',args);if(seq!==sequence.current)return;if(error||!data)throw Error();
   if(operation==='list'){if(!Array.isArray(data.rows))throw Error();setRows(data.rows);}
   else if(operation==='guardian_list'){if(!Array.isArray(data.rows))throw Error();setGuardians(data.rows);}
   else if(operation.startsWith('guardian_')){setMessage('Contrôle enregistré. Actualisez les mandats.');}
   else{if(!uuidPattern.test(data.id)||!Object.hasOwn(statuses,data.status)||!/^[0-9a-f]{64}$/.test(data.fingerprint)||!data.payload)throw Error();setRecord(data);setRows(old=>[data,...old.filter(r=>r.id!==data.id)]);}
  }catch{if(seq===sequence.current)setMessage('Opération refusée, conflit de version ou connexion indisponible.');}
  finally{if(seq===sequence.current)setBusy(false);}
 }
 async function downloadSigned(r:Grade){
  if(navigator.onLine===false||r.status!=='current'){setMessage('Archive actuelle et connexion requises.');return;}
  const seq=++sequence.current;setBusy(true);
  try{const response=await fetch('/api/email/exam-approval-certificates',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({recordId:r.id})});
   const data=await response.json();if(seq!==sequence.current)return;
   if(!response.ok||!data.archive||data.archive.algorithm!=='Ed25519')throw Error();
   const url=URL.createObjectURL(new Blob([JSON.stringify(data.archive)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='tkd365-grade-'+r.id+'.json';link.click();URL.revokeObjectURL(url);setMessage('Archive signée téléchargée. Vérifier avec la clé publique de confiance.');
  }catch{if(seq===sequence.current)setMessage('Archive signée indisponible : droits, statut ou clé serveur non configurée.');}
  finally{if(seq===sequence.current)setBusy(false);}
 }
 const mutation=(op:string,r:Grade)=>void run(op,{p_id:r.id,p_digest:r.fingerprint,...(op==='revoke'?{p_reason:reason}:op==='notify'?{p_target:target}:{})});
 return <section className="space-y-4">
  <div className="bg-white border rounded-xl p-5 space-y-3 print:hidden"><h2 className="text-xl font-bold text-navy-900">Passeport sportif — grades certifiés</h2>
   <p className="text-sm">Vos diplômes émis et les documents des mineurs pour lesquels votre représentation a été contrôlée. Les documents de compétition figurent dans le registre ci-dessus.</p>
   <button className="border rounded p-2" disabled={busy} onClick={()=>void run('list')}>Consulter les diplômes</button>
   {rows.map(r=><div key={r.id} className="border rounded p-3"><p>Diplôme de grade · v{r.version} · {statuses[r.status]}</p><div className="flex gap-3 flex-wrap">
    <button disabled={busy} onClick={()=>void run('read',{p_id:r.id})}>Consulter</button>
    {federal&&r.status==='pending'&&<button disabled={busy} onClick={()=>mutation('approve',r)}>Valider (second agent)</button>}
    {federal&&r.status==='current'&&<><button disabled={busy||!uuidPattern.test(target)} onClick={()=>mutation('notify',r)}>Notifier le destinataire habilité</button></>}{r.status==='current'&&<button disabled={busy} onClick={()=>void downloadSigned(r)}>Archive Ed25519</button>}
    {federal&&r.status!=='revoked'&&<button disabled={busy||!reason.trim()} onClick={()=>mutation('revoke',r)}>Révoquer</button>}
   </div></div>)}
   {federal&&<details><summary className="cursor-pointer font-medium">Gestion fédérale : proposition, mandat, transmission</summary>
   <div className="mt-3"><label>Référence UUID du candidat d’examen<input className={input} value={candidate} onChange={e=>setCandidate(e.target.value.trim())}/></label>
    <button className="gradient-orange text-white rounded p-2" disabled={busy||!uuidPattern.test(candidate)} onClick={()=>void run('propose',{p_candidate:candidate})}>Proposer le diplôme</button>
    <label className="block mt-3">Identifiant profil destinataire (transmission privée)<input className={input} value={target} onChange={e=>setTarget(e.target.value.trim())}/></label>
    <label>Motif de révocation<input className={input} value={reason} maxLength={1000} onChange={e=>setReason(e.target.value)}/></label>
    <h3 className="font-bold mt-3">Représentation légale</h3><p className="text-sm">Réservé à deux agents distincts après examen réel du justificatif et de l'identité. Utiliser la référence du document fédéral privé lié à l'athlète, catégorie de rattachement guardian_authority. L’empreinte saisie doit correspondre au fichier vérifié.</p>
    <label>Athlète UUID<input className={input} value={athlete} onChange={e=>setAthlete(e.target.value.trim())}/></label>
    <label>Profil représentant UUID<input className={input} value={representative} onChange={e=>setRepresentative(e.target.value.trim())}/></label>
    <label>Justificatif UUID<input className={input} value={proof} onChange={e=>setProof(e.target.value.trim())}/></label>
    <label>SHA-256 du justificatif<input className={input} value={digest} maxLength={64} onChange={e=>setDigest(e.target.value.trim().toLowerCase())}/></label>
    <label>Fin de validité<input className={input} type="date" value={until} onChange={e=>setUntil(e.target.value)}/></label>
    <div className="flex gap-2 flex-wrap"><button className="border rounded p-2" disabled={busy||![athlete,representative,proof].every(v=>uuidPattern.test(v))||!/^[0-9a-f]{64}$/.test(digest)||!until} onClick={()=>void run('guardian_propose',{p_athlete:athlete,p_representative:representative,p_proof:proof,p_digest:digest,p_until:until})}>Proposer le mandat</button><button className="border rounded p-2" disabled={busy} onClick={()=>void run('guardian_list')}>Mandats à contrôler</button></div>
    {guardians.map(h=><div key={h.id} className="border p-2 mt-2 break-all"><p>{h.status} · {h.until}</p><p>Athlète {h.athlete} · représentant {h.representative} · preuve {h.proof}</p><p>SHA-256 {h.digest}</p>{h.status==='pending'&&<button disabled={busy} onClick={()=>void run('guardian_approve',{p_id:h.id,p_digest:h.digest})}>Valider après contrôle indépendant</button>} {h.status!=='revoked'&&<button disabled={busy||!reason.trim()} onClick={()=>void run('guardian_revoke',{p_id:h.id,p_digest:h.digest,p_reason:reason})}>Révoquer</button>}</div>)}
   </div></details>}{message&&<p role="alert">{message}</p>}
  </div>
  {record&&<article className="bg-white border-2 border-navy-900 rounded-xl p-8 space-y-3 break-inside-avoid"><h2 className="font-bold text-xl text-navy-900">TKD365 Pro — Diplôme de grade</h2><p>{statuses[record.status]} · v{record.version}</p>
    {Object.entries(record.payload||{}).map(([k,v])=><p key={k}>{({name:'Athlète',session_title:'Examen',exam_date:'Date',target_belt:'Grade',decision:'Décision',published_at:'Publication'} as Record<string,string>)[k]||k} : {String(v??'—')}</p>)}
    <p className="text-xs break-all">Empreinte : {record.fingerprint}</p>{record.token&&uuidPattern.test(record.token)&&<><QRCodeSVG value={publicVerificationUrl(window.location.origin,import.meta.env.BASE_URL,'document',record.token,record.fingerprint)} size={120}/><p className="text-xs break-all">Référence : {record.token}</p></>}
    <p className="text-xs">{record.status==='pending'?'BROUILLON NON CERTIFIÉ — validation indépendante requise. ':''}Impression non signée ; l’archive Ed25519 est un fichier distinct. Vérification en ligne indispensable. Aucune signature qualifiée n’est revendiquée.</p>
    <button className="print:hidden border rounded p-2" onClick={()=>window.print()}>Imprimer / PDF</button></article>}
  <PassportTrust/>
 </section>;
}
