'use client';
import React,{useEffect,useRef,useState} from 'react';
import VersionedAwards from './VersionedAwards';
type Result={id:string;athlete_name:string;category_name:string;final_rank:number};
type Appeal={id:string;result_id:string;status:string;reason:string;decision_reason:string|null;digest:string|null;submitted_by:string;proposed_by:string|null};
export default function PostPublicationReview({competitionId,userId,federal,results,onApplied}:{competitionId:string;userId:string;federal:boolean;results:Result[];onApplied:()=>void}){
 const [rows,setRows]=useState<Appeal[]>([]),[resultId,setResultId]=useState(''),[reason,setReason]=useState(''),[decision,setDecision]=useState('');
 const [collectiveDigest,setCollectiveDigest]=useState(''),[collectiveId,setCollectiveId]=useState(''),[collectiveReady,setCollectiveReady]=useState(false);
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const pending=useRef<AbortController|null>(null);const submitId=useRef('');
 useEffect(()=>()=>pending.current?.abort(),[]);
 const call=async(mode:'appeal'|'collective',operation:string,fields:Record<string,string>={})=>{
  if(pending.current)return;
  if(navigator.onLine===false){setMessage('Connexion requise : aucune opération sensible mise en file hors ligne.');return;}
  const controller=new AbortController();pending.current=controller;setBusy(true);setMessage('');
  try {
   const response=await fetch('/api/competition/post-publication-review',{method:'POST',headers:{'Content-Type':'application/json'},signal:controller.signal,body:JSON.stringify({competition_id:competitionId,mode,operation,...fields})});
   const data=await response.json().catch(()=>null);
   if(controller.signal.aborted)return;
   if(!response.ok||data?.success!==true)throw Error(data?.error??'Opération non confirmée.');
   if(mode==='appeal'){
    if(operation==='list')setRows(data.rows);
    else {setMessage('Dossier : '+data.status);if(operation==='submit'){submitId.current='';setReason('');}if(operation==='approve')onApplied();
     const refresh=await fetch('/api/competition/post-publication-review',{method:'POST',headers:{'Content-Type':'application/json'},signal:controller.signal,body:JSON.stringify({competition_id:competitionId,mode:'appeal',operation:'list'})});
     const listing=await refresh.json().catch(()=>null);if(!controller.signal.aborted&&refresh.ok&&listing?.success===true&&Array.isArray(listing.rows))setRows(listing.rows);
    }
   }else{
    setMessage(operation==='preview'?'Diagnostic collectif : '+data.status+' ('+data.count+' résultat(s)).':'Certification : '+data.status);
    if(data.digest)setCollectiveDigest(data.digest);
    if(data.request_id)setCollectiveId(data.request_id);
    setCollectiveReady(data.status==='eligible');
    if(data.status==='approved')onApplied();
   }
  }catch(e){if(!controller.signal.aborted)setMessage(e instanceof Error?e.message:'Opération non confirmée.');}
  finally{if(pending.current===controller){pending.current=null;if(!controller.signal.aborted)setBusy(false);}}
 };
 const submit=()=>{if(!submitId.current)submitId.current=crypto.randomUUID();void call('appeal','submit',{request_id:submitId.current,result_id:resultId,reason});};
 const collectivePropose=()=>{const id=collectiveId||crypto.randomUUID();setCollectiveId(id);void call('collective','propose',{request_id:id,digest:collectiveDigest});};
 return <><section className="bg-white rounded-xl border border-gray-200 p-4 space-y-3" aria-label="Recours post-publication">
  <h4 className="font-semibold text-gray-900">Recours post-publication</h4>
  <p className="text-sm text-gray-600">Rectification motivée et indépendante de l’attribution des deux premières places individuelles. Le résultat initial reste conservé.</p>
  <label className="block text-sm font-medium">Résultat contesté<select className="block w-full mt-1 border rounded-lg p-2 text-sm" disabled={busy} value={resultId} onChange={e=>{setResultId(e.target.value);submitId.current='';}}><option value="">Sélectionner</option>{results.filter(r=>r.final_rank===1||r.final_rank===2).map(r=><option key={r.id} value={r.id}>{r.category_name} — {r.athlete_name} (place {r.final_rank})</option>)}</select></label>
  <label className="block text-sm font-medium">Motif et références de la décision<textarea maxLength={4000} className="block w-full border rounded-lg p-2 text-sm mt-1" value={reason} disabled={busy} onChange={e=>{setReason(e.target.value);submitId.current='';}}/></label>
  <div className="flex gap-2 flex-wrap"><button type="button" className="px-3 py-2 bg-amber-700 text-white text-sm rounded-lg disabled:opacity-50" disabled={busy||!resultId||!reason.trim()} onClick={submit}>Déposer un recours</button><button type="button" className="px-3 py-2 border rounded-lg text-sm" disabled={busy} onClick={()=>void call('appeal','list')}>Actualiser les dossiers</button></div>
  {federal&&<label className="block text-sm font-medium">Motif fédéral de décision<textarea maxLength={4000} className="block w-full border rounded-lg p-2 text-sm mt-1" value={decision} disabled={busy} onChange={e=>setDecision(e.target.value)}/></label>}
  {rows.map(r=><div key={r.id} className="border rounded-lg p-3 space-y-2 text-sm"><p className="font-medium">{results.find(x=>x.id===r.result_id)?.athlete_name??'Résultat'} · {r.status}</p><p>{r.reason}</p>{r.decision_reason&&<p>Décision : {r.decision_reason}</p>}<div className="flex flex-wrap gap-2">
   {r.status==='submitted'&&r.submitted_by===userId&&<button disabled={busy} className="border px-2 py-1 rounded" onClick={()=>void call('appeal','withdraw',{request_id:r.id})}>Retirer</button>}
   {federal&&r.submitted_by!==userId&&r.status==='submitted'&&<button disabled={busy||!decision.trim()} className="border px-2 py-1 rounded" onClick={()=>void call('appeal','propose',{request_id:r.id,reason:decision})}>Proposer la rectification</button>}
   {federal&&r.submitted_by!==userId&&['submitted','proposed'].includes(r.status)&&<button disabled={busy||!decision.trim()} className="border px-2 py-1 rounded" onClick={()=>void call('appeal','reject',{request_id:r.id,reason:decision})}>Rejeter</button>}
   {federal&&r.submitted_by!==userId&&r.proposed_by!==userId&&r.status==='proposed'&&r.digest&&<button disabled={busy} className="bg-emerald-700 text-white px-2 py-1 rounded" onClick={()=>void call('appeal','approve',{request_id:r.id,digest:r.digest!})}>Valider la contre-écriture</button>}
  </div></div>)}
  {federal&&<div className="border-t pt-3 space-y-2"><h4 className="font-semibold">Certification collective Poomsae</h4><p className="text-sm text-gray-600">Paires et équipes : vérification des membres, sans attribution automatique de points individuels.</p><div className="flex flex-wrap gap-2"><button disabled={busy} className="border rounded-lg px-3 py-2 text-sm" onClick={()=>void call('collective','preview')}>Diagnostiquer</button><button disabled={busy||!collectiveReady} className="border rounded-lg px-3 py-2 text-sm" onClick={collectivePropose}>Proposer</button></div>
   <label className="block text-sm font-medium">Identifiant<input className="block w-full border rounded p-2 font-mono text-sm" value={collectiveId} disabled={busy} onChange={e=>{setCollectiveId(e.target.value.trim());setCollectiveReady(false);}}/></label>
   <label className="block text-sm font-medium">Empreinte<input className="block w-full border rounded p-2 font-mono text-sm" value={collectiveDigest} disabled={busy} onChange={e=>{setCollectiveDigest(e.target.value.trim());setCollectiveReady(false);}}/></label>
   <button disabled={busy||!collectiveId||!collectiveDigest} className="bg-emerald-700 text-white rounded-lg px-3 py-2 text-sm disabled:opacity-50" onClick={()=>void call('collective','approve',{request_id:collectiveId,digest:collectiveDigest})}>Valider comme second responsable</button>
  </div>}
  {message&&<p role="status" className="text-sm text-gray-700">{message}</p>}
 </section>{federal&&<VersionedAwards competitionId={competitionId} userId={userId} results={results} onApplied={onApplied}/>}</>;
}
