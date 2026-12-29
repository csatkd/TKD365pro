'use client';
import {useEffect,useRef,useState} from 'react';
import {Link} from 'wouter';
import TopBar from '@/components/TopBar';
import {useSuperAdminGuard} from '@/hooks/useSuperAdminGuard';
import {createClient} from '@/lib/supabase/client';
const metrics=[['queued','En attente'],['claimed','En cours'],['expired_leases','Baux expirés'],['deferred','Différés'],['blocked','Bloqués'],['completed','Clôturés'],['awaiting_timestamp','Horodatages attendus'],['awaiting_anchor','Attestations attendues'],['quarantined_completed','Clôturés en quarantaine']] as const;
const reasons:Record<string,string>={trust_review:'Vérification de confiance',custody_review:'Contrôle de conservation',attempts_exhausted:'Tentatives épuisées'};
type Job={id:string;hour:string;phase:'prepare'|'attest';attempt:number;reason:string};
type Snapshot=Record<(typeof metrics)[number][0],number>&{oldest_open_hour:string|null;as_of:string;scope:'g35-private-archive-operations';blocked_jobs:Job[]};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const validTime=(s:unknown)=>typeof s==='string'&&Number.isFinite(Date.parse(s));
function parse(data:unknown):Snapshot{
 if(!data||typeof data!=='object'||Array.isArray(data))throw Error();
 const v=data as Record<string,unknown>;
 if(Object.keys(v).length!==13||v.scope!=='g35-private-archive-operations'||!validTime(v.as_of)||(v.oldest_open_hour!==null&&!validTime(v.oldest_open_hour))||
 metrics.some(([k])=>typeof v[k]!=='number'||!Number.isSafeInteger(v[k])||(v[k] as number)<0)||!Array.isArray(v.blocked_jobs)||v.blocked_jobs.length>50)throw Error();
 for(const j of v.blocked_jobs)if(!j||typeof j!=='object'||Array.isArray(j)||Object.keys(j).length!==5||typeof j.id!=='string'||!uuid.test(j.id)||!validTime(j.hour)||!['prepare','attest'].includes(j.phase)||!Number.isSafeInteger(j.attempt)||j.attempt<0||j.attempt>6||typeof j.reason!=='string'||!Object.hasOwn(reasons,j.reason))throw Error();
 return v as Snapshot;
}
export default function ArchiveOperations(){
 const {isAuthorized,isLoading}=useSuperAdminGuard();
 const [v,setV]=useState<Snapshot|null>(null),[refresh,setRefresh]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState(''),[selected,setSelected]=useState<string|null>(null);
 const action=useRef<AbortController|null>(null);
 useEffect(()=>{setV(null);setSelected(null);setError('');
  if(!isAuthorized||isLoading)return;
  let active=true;const c=new AbortController(),timer=window.setTimeout(()=>c.abort(),10000);
  const clear=()=>{c.abort();action.current?.abort();if(active){setV(null);setSelected(null);setError('Supervision en ligne uniquement.');}};
  window.addEventListener('offline',clear);
  if(!navigator.onLine)clear();else void(async()=>{try{const {data,error}=await createClient().rpc('phase393a_g35_supervision').abortSignal(c.signal);if(error||c.signal.aborted)throw Error();if(active)setV(parse(data));}catch{if(active)setError('Registre indisponible.');}finally{window.clearTimeout(timer);}})();
  return()=>{active=false;c.abort();action.current?.abort();window.clearTimeout(timer);window.removeEventListener('offline',clear);};
 },[isAuthorized,isLoading,refresh]);
 async function resume(id:string){if(!isAuthorized||!v||!navigator.onLine||action.current||!v.blocked_jobs.some(j=>j.id===id))return;
  const c=new AbortController();action.current=c;setBusy(true);const timer=window.setTimeout(()=>c.abort(),10000);
  try{const {data,error}=await createClient().rpc('phase393a_g35_resume',{p_job:id}).abortSignal(c.signal);if(error||c.signal.aborted||typeof data!=='string'||!/^[a-f0-9]{64}$/.test(data))throw Error();setSelected(null);setRefresh(n=>n+1);}catch{setError('Reprise non confirmée : actualisez le registre et vérifiez l’incident.');}finally{window.clearTimeout(timer);action.current=null;setBusy(false);}
 }
 return <div className="min-h-screen bg-navy-50/30"><TopBar/><main className="max-w-6xl mx-auto p-5 space-y-5">
  <Link href="/super-admin-documentary-trust" className="text-sm underline">Retour à la chaîne de confiance</Link>
  <Link href="/super-admin-continuity-center" className="text-sm underline block">Centre national de continuité</Link>
  <h1 className="text-2xl font-bold text-navy-900">Exploitation des archives — G35</h1>
  {isLoading?<p>Contrôle des droits…</p>:!isAuthorized?<p role="alert">Accès réservé au Super Administrateur actif.</p>:<>
   <div className="flex flex-wrap items-center gap-3"><p className="text-sm text-slate-600">Indicateurs de la file privée ; aucun identifiant citoyen.</p><button type="button" disabled={busy} onClick={()=>setRefresh(n=>n+1)} className="gradient-orange rounded-lg text-white px-4 py-2">Actualiser</button></div>
   {error&&<p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3">{error}</p>}
   {!v?<p role="status">{error?'':'Chargement…'}</p>:<>
    <p className="text-sm">Observation : {v.as_of} · Plus ancienne heure ouverte : {v.oldest_open_hour??'Aucune'}</p>
    <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">{metrics.map(([k,label])=><section key={k} className="bg-white border rounded-xl p-4"><p className="text-sm text-slate-600">{label}</p><p className="text-2xl font-bold text-navy-900">{v[k].toLocaleString('fr-FR')}</p></section>)}</div>
    <section className="bg-white border rounded-xl p-4 space-y-3"><h2 className="font-semibold">Incidents à instruire (50 plus anciens)</h2>
     <p className="text-xs text-slate-600">La reprise ne remplace ni le reçu, ni la requête d’horodatage, ni une décision de confiance.</p>
     {v.blocked_jobs.length===0?<p>Aucun traitement bloqué.</p>:v.blocked_jobs.map(j=><article key={j.id} className="border rounded-lg p-3 space-y-2"><p className="font-medium">{j.hour} — {reasons[j.reason]}</p><p className="text-sm">Phase : {j.phase==='prepare'?'Préparation':'Attestation'} · Tentatives : {j.attempt}</p>{selected===j.id?<div className="flex flex-wrap gap-2"><p className="basis-full text-sm text-amber-700">Confirmer uniquement après correction de l’incident et préservation des preuves.</p><button type="button" className="border rounded-lg px-3 py-2" disabled={busy} onClick={()=>void resume(j.id)}>Confirmer la reprise</button><button type="button" disabled={busy} onClick={()=>setSelected(null)} className="underline">Annuler</button></div>:<button type="button" disabled={busy} onClick={()=>setSelected(j.id)} className="border rounded-lg px-3 py-2">Instruire la reprise</button>}</article>)}
    </section>
   </>}
  </>}
 </main></div>;
}
