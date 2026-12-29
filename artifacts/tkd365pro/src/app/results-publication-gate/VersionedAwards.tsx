'use client';
import React,{useRef,useState,useEffect} from 'react';
type Result={id:string;athlete_name:string;category_name:string;final_rank:number;event_type?:string};
type Review={id:string;reason:string;candidate:{id:string;before_rank:number;after_rank:number}[];digest:string;proposed_by:string;approved_by:string|null};
export default function VersionedAwards({competitionId,userId,results,onApplied}:{competitionId:string;userId:string;results:Result[];onApplied:()=>void}){
 const [rows,setRows]=useState<Review[]>([]),[edits,setEdits]=useState<Record<string,string>>({}),[reason,setReason]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const running=useRef<AbortController|null>(null),request=useRef(''),docRequest=useRef('');
 useEffect(()=>()=>running.current?.abort(),[]);
 const call=async(mode:'complex'|'document',operation:string,fields:Record<string,unknown>={})=>{
  if(running.current)return;
  if(navigator.onLine===false){setMessage('Connexion requise. Aucune décision ne sera mise en file.');return;}
  const controller=new AbortController();running.current=controller;setBusy(true);setMessage('');
  try{
   const send=async(op:string,m:string,extra:Record<string,unknown>)=>{const r=await fetch('/api/competition/post-publication-review',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',signal:controller.signal,body:JSON.stringify({competition_id:competitionId,mode:m,operation:op,...extra})});const d=await r.json();if(!r.ok||d?.success!==true)throw Error(d?.error??'Opération non confirmée.');return d;};
   const data=await send(operation,mode,fields);if(controller.signal.aborted)return;
   if(mode==='document'){setMessage('Document '+data.status+' · version '+data.version+' · '+data.document_id+' · SHA-256 '+data.digest);docRequest.current='';onApplied();}
   else if(operation==='list')setRows(data.rows);
   else{setMessage('Révision : '+data.status);if(operation==='propose'){setEdits({});setReason('');request.current='';}if(operation==='approve')onApplied();const listing=await send('list','complex',{});if(!controller.signal.aborted)setRows(listing.rows);}
  }catch(e){if(!controller.signal.aborted)setMessage(e instanceof Error?e.message:'Opération non confirmée.');}finally{if(running.current===controller){running.current=null;if(!controller.signal.aborted)setBusy(false);}}
 };
 const changes=Object.entries(edits).filter(([,v])=>v.trim()!=='').map(([result_id,v])=>({result_id,rank:Number(v)}));
 const valid=changes.length>=2&&changes.length<=100&&changes.every(c=>Number.isSafeInteger(c.rank)&&c.rank>0&&c.rank<=999999);
 return <section className="bg-white rounded-xl border border-gray-200 p-4 space-y-3" aria-label="Palmarès versionné">
 <h4 className="font-semibold">Rectifications complexes et documents officiels</h4>
 <p className="text-sm text-gray-600">Réattribuer les places existantes d’une seule catégorie, sans changer les scores ni créer de médailles. Actualisez les dossiers avant validation.</p>
 <div className="max-h-64 overflow-auto space-y-1">{results.map(r=><label className="flex items-center justify-between gap-2 text-sm" key={r.id}><span>{r.event_type??''} · {r.category_name} · {r.athlete_name} (source : {r.final_rank})</span><input aria-label={'Nouvelle place '+r.athlete_name} type="number" min="1" max="999999" className="w-20 border rounded p-1" placeholder="Place" disabled={busy} value={edits[r.id]??''} onChange={e=>{request.current='';setEdits(v=>({...v,[r.id]:e.target.value}));}}/></label>)}</div>
 <label className="block text-sm font-medium">Motif et référence de la décision fédérale<textarea maxLength={4000} className="block w-full border rounded p-2" value={reason} disabled={busy} onChange={e=>{request.current='';setReason(e.target.value);}}/></label>
 <div className="flex flex-wrap gap-2"><button className="border rounded px-3 py-2 text-sm" disabled={busy||!valid||!reason.trim()} onClick={()=>{request.current ||= crypto.randomUUID();void call('complex','propose',{request_id:request.current,changes,reason});}}>Proposer la révision</button><button className="border rounded px-3 py-2 text-sm" disabled={busy} onClick={()=>void call('complex','list')}>Actualiser les révisions</button><button className="bg-emerald-700 text-white rounded px-3 py-2 text-sm" disabled={busy} onClick={()=>{docRequest.current ||= crypto.randomUUID();void call('document','issue',{request_id:docRequest.current});}}>Émettre le palmarès officiel</button></div>
 {rows.map(r=><div key={r.id} className="border rounded p-2 text-sm space-y-1"><p>{r.reason} · {r.approved_by?'Validée':'En attente'}</p>{r.candidate.map(c=><p key={c.id}>{results.find(x=>x.id===c.id)?.athlete_name??c.id} : {c.before_rank} → {c.after_rank}</p>)}{!r.approved_by&&r.proposed_by!==userId&&<button disabled={busy} className="bg-emerald-700 text-white rounded px-2 py-1" onClick={()=>void call('complex','approve',{request_id:r.id,digest:r.digest})}>Approuver indépendamment</button>}</div>)}
 {message&&<p role="status" className="text-sm break-all">{message}</p>}
 </section>;
}
