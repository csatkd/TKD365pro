'use client';
import {useEffect,useState} from 'react';
import {Link} from 'wouter';
import TopBar from '@/components/TopBar';
import {useSuperAdminGuard} from '@/hooks/useSuperAdminGuard';
import {createClient} from '@/lib/supabase/client';
const metrics=[
 ['admitted','Consultations admises'],['verified','Documents vérifiés'],['unmatched','Contrôles non concluants'],
 ['upstream_busy','Limites du moteur de vérification'],['limited_source_windows','Fenêtres de consultation limitées'],
 ['saturated_minutes','Minutes de saturation'],['pending_archive_hours_24h','Heures à archiver (24 h)'],
 ['expired_source_rows_capped','Entrées de quota à purger (max. 10 001)'],
] as const;
type Snapshot=Record<(typeof metrics)[number][0],number>&{as_of:string;latest_archive_hour:string|null};
function parseSnapshot(data:unknown):Snapshot{
 if(!data||typeof data!=='object'||Array.isArray(data))throw Error();
 const v=data as Record<string,unknown>;
 if(Object.keys(v).length!==12||v.scope!=='national-aggregate'||v.window_minutes!==1440||
 typeof v.as_of!=='string'||!Number.isFinite(Date.parse(v.as_of))||
 (v.latest_archive_hour!==null&&(typeof v.latest_archive_hour!=='string'||!Number.isFinite(Date.parse(v.latest_archive_hour))))||
 metrics.some(([k])=>typeof v[k]!=='number'||!Number.isSafeInteger(v[k])||(v[k] as number)<0))throw Error();
 return v as Snapshot;
}
export default function SuperAdminPublicVerification(){
 const {isAuthorized,isLoading}=useSuperAdminGuard();
 const [refresh,setRefresh]=useState(0),[snapshot,setSnapshot]=useState<Snapshot|null>(null),[error,setError]=useState(false);
 useEffect(()=>{
  setSnapshot(null);setError(false);
  if(isLoading||!isAuthorized)return;
  let active=true;
  const controller=new AbortController();
  const clear=()=>{controller.abort();if(active){setSnapshot(null);setError(true);}};
  const timer=window.setTimeout(clear,10000);
  window.addEventListener('offline',clear);
  if(!navigator.onLine)clear();
  else void (async()=>{try{
   const {data,error}=await createClient().rpc('phase393a_g33_supervision').abortSignal(controller.signal);
   if(error||controller.signal.aborted)throw Error();
   if(active)setSnapshot(parseSnapshot(data));
  }catch{if(active)setError(true);}finally{window.clearTimeout(timer);}})();
  return()=>{active=false;controller.abort();window.clearTimeout(timer);window.removeEventListener('offline',clear);};
 },[isAuthorized,isLoading,refresh]);
 return <div className="min-h-screen bg-navy-50/30"><TopBar/><main className="max-w-6xl mx-auto p-5 space-y-5">
  <Link href="/super-admin-hub" className="text-sm underline">Retour au hub</Link>
  <h1 className="text-2xl font-bold text-navy-900">Supervision nationale des vérifications publiques</h1>
  {isLoading?<p>Contrôle des droits…</p>:!isAuthorized?<p role="alert">Accès réservé au Super Administrateur.</p>:<>
   <Link href="/super-admin-documentary-trust" className="inline-flex rounded-lg border border-orange-200 bg-orange-50 px-4 py-2 text-sm font-semibold">Chaîne de confiance documentaire G34</Link>
   <div className="flex flex-wrap items-center gap-4"><p className="text-sm text-slate-600">Indicateurs nationaux agrégés, fenêtre de 24 heures. Aucun identifiant de consultation.</p><button type="button" onClick={()=>setRefresh(n=>n+1)} className="gradient-orange text-white rounded-lg px-4 py-2">Actualiser</button></div>
   {error?<p role="alert">Supervision indisponible. Réessayez en ligne.</p>:!snapshot?<p role="status">Chargement des indicateurs…</p>:<>
    <p className="text-sm">Observation : {snapshot.as_of} · Dernière heure archivée : {snapshot.latest_archive_hour??'Aucune'}</p>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{metrics.map(([key,label])=><section key={key} className="bg-white rounded-xl border border-slate-200 p-4"><p className="text-sm text-slate-600">{label}</p><p className="text-2xl font-bold text-navy-900">{snapshot[key].toLocaleString('fr-FR')}</p></section>)}</div>
    {(snapshot.upstream_busy>0||snapshot.saturated_minutes>0||snapshot.pending_archive_hours_24h>0||snapshot.expired_source_rows_capped>0)&&<p role="status" className="bg-amber-50 border border-amber-200 p-4 rounded-xl">Points de vigilance : contrôler la capacité, les archives et la purge selon les indicateurs.</p>}
   </>}
  </>}
 </main></div>;
}
