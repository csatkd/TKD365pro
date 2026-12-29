'use client';
import React, {useRef,useState,useEffect} from 'react';

type Kind='adopt'|'repair';
type Operation='preview'|'propose'|'approve';
type Preview={status:'eligible'|'blocked';digest:string;issue:string|null;history_rows:number;aggregate_differences:number};
const issues:Record<string,string>={
 unsigned_or_disputed:'Résultats non signés ou recours en cours.',
 specialist_identity_mismatch:'Rapprochement de discipline ou identité spécialisée non justifié.',
 no_signed_results:'Aucun résultat général signé.',
 ambiguous_standings:'Inscriptions, catégories ou identités ambiguës.',
 history_source_mismatch:'Historique incompatible avec les résultats signés.',
 unverified_global_identity:'Identité non vérifiée dans le classement global.',
 aggregate_drift:'Agrégat global incohérent : expertise préalable requise.',
 already_certified:'Historique déjà certifié.',
 receipt_missing_or_changed:'Reçu absent ou source modifiée.',
 unverified_global_history:'Historique global non certifié.',
 orphan_aggregate:'Entrée de classement sans historique.',
 verified_source_changed:'Source certifiée devenue incohérente.',
 no_aggregate_drift:'Aucun écart de projection détecté.'
};

export default function RankingReconciliation({competitionId,onApproved}:{competitionId:string;onApproved:()=>void}) {
 const [kind,setKind]=useState<Kind>('adopt');
 const [preview,setPreview]=useState<Preview|null>(null);
 const [requestId,setRequestId]=useState('');
 const [digest,setDigest]=useState('');
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [approved,setApproved]=useState(false);
 const active=useRef<AbortController|null>(null);
 useEffect(()=>()=>active.current?.abort(),[]);
 const reset=(next:Kind)=>{setKind(next);setPreview(null);setRequestId('');setDigest('');setMessage('');setApproved(false);};
 const run=async(operation:Operation)=>{
  if(active.current) return;
  if(typeof navigator!=='undefined' && navigator.onLine===false){setMessage('Connexion requise. Aucune écriture mise en file hors ligne.');return;}
  if(operation==='propose' && (!preview || preview.status!=='eligible' || digest!==preview.digest)) return;
  if(operation!=='preview' && (!/^[0-9a-f]{64}$/.test(digest) || (operation==='approve' && !/^[0-9a-f-]{36}$/i.test(requestId)))) return;
  let id=requestId;
  if(operation==='propose' && !id){id=crypto.randomUUID();setRequestId(id);}
  const controller=new AbortController();active.current=controller;setBusy(true);setMessage('');
  try{
   const response=await fetch('/api/competition/reconcile-federal-rankings',{method:'POST',headers:{'Content-Type':'application/json'},signal:controller.signal,
    body:JSON.stringify({competition_id:competitionId,kind,operation,...(operation==='preview'?{}:{request_id:id,digest})})});
   const data=await response.json().catch(()=>null);
   if(controller.signal.aborted) return;
   if(!response.ok || data?.success!==true) throw new Error(data?.error??'Réconciliation non confirmée.');
   if(operation==='preview'){setPreview(data);setDigest(data.digest);setRequestId('');setApproved(false);setMessage(data.status==='eligible'?'Dossier éligible à la double validation.':(issues[data.issue]??'Dossier bloqué : expertise requise.'));}
   else if(data.status==='approved'){setApproved(true);setMessage('Validation fédérale enregistrée.');onApproved();}
   else {setMessage('Proposition enregistrée. Transmettez son identifiant et son empreinte à un autre responsable fédéral.');}
  }catch(e){if(!controller.signal.aborted)setMessage(e instanceof Error?e.message:'Réconciliation non confirmée.');}
  finally{if(active.current===controller){active.current=null;if(!controller.signal.aborted)setBusy(false);}}
 };
 return <section className="bg-white rounded-xl border border-gray-200 p-4 space-y-3" aria-label="Réconciliation fédérale">
  <h4 className="font-semibold text-gray-900">Réconciliation fédérale</h4>
  <p className="text-sm text-gray-600">Régulariser un historique strictement concordant ou réparer uniquement la projection du classement. Deux responsables distincts sont requis. Les résultats signés restent inchangés.</p>
  <label className="block text-sm font-medium">Opération
   <select className="block mt-1 w-full rounded-lg border-gray-300 border p-2 text-sm" value={kind} disabled={busy} onChange={e=>reset(e.target.value as Kind)}>
    <option value="adopt">Certifier un historique existant</option><option value="repair">Réparer l’agrégat certifié</option>
   </select>
  </label>
  <div className="flex flex-wrap gap-2">
   <button type="button" disabled={busy} onClick={()=>void run('preview')} className="px-3 py-2 rounded-lg border border-gray-300 text-sm font-semibold disabled:opacity-50">Diagnostiquer</button>
   <button type="button" disabled={busy||approved||preview?.status!=='eligible'||digest!==preview.digest} onClick={()=>void run('propose')} className="px-3 py-2 rounded-lg bg-amber-700 text-white text-sm font-semibold disabled:opacity-50">Proposer</button>
  </div>
  {preview && <p className="text-sm text-gray-700">Lignes historiques : {preview.history_rows} · Écarts de projection : {preview.aggregate_differences}</p>}
  <label className="block text-sm font-medium">Identifiant de proposition
   <input className="block mt-1 w-full rounded-lg border-gray-300 border p-2 text-sm font-mono" value={requestId} disabled={busy} onChange={e=>{setRequestId(e.target.value.trim());setApproved(false);setPreview(null);}} autoComplete="off"/>
  </label>
  <label className="block text-sm font-medium">Empreinte du diagnostic
   <input className="block mt-1 w-full rounded-lg border-gray-300 border p-2 text-sm font-mono" value={digest} disabled={busy} onChange={e=>{setDigest(e.target.value.trim());setApproved(false);setPreview(null);}} autoComplete="off"/>
  </label>
  <button type="button" disabled={busy||approved||!requestId||!digest} onClick={()=>void run('approve')} className="px-3 py-2 rounded-lg bg-emerald-700 text-white text-sm font-semibold disabled:opacity-50">Valider en tant que second responsable</button>
  {message && <p role="status" className="text-sm text-gray-700">{message}</p>}
 </section>;
}
