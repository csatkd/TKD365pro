'use client';
import {useEffect,useState} from 'react';
import {Link} from 'wouter';
import TopBar from '@/components/TopBar';
import {useSuperAdminGuard} from '@/hooks/useSuperAdminGuard';
import {createClient} from '@/lib/supabase/client';
const fields={campaigns:'Campagnes d’audit',segments:'Segments enregistrés',sealed_campaigns:'Campagnes scellées',witness_events:'Événements des témoins',active_witnesses:'Témoins actifs',evidence:'Justificatifs reçus'} as const;
const categories:Record<string,string>={ci_sql:'Recette CI et PostgreSQL',build_browser:'Compilation et navigateur',load:'Qualification de charge',physical_worm:'Archivage WORM réel',physical_multisite:'Reprise multisite réelle',security_review:'Revue de sécurité',data_protection:'Protection des données'};
type Dossier={id:string;revision:string;review_state:'incomplete'|'ready_for_independent_review';missing:string[];captured_at:string};
type Snapshot=Record<keyof typeof fields,number>&{scope:'g38-private-industrialization';publication:'blocked';dossiers:Dossier[]};
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
function parse(v:unknown):Snapshot{
 if(!object(v)||Object.keys(v).length!==9||v.scope!=='g38-private-industrialization'||v.publication!=='blocked'||Object.keys(fields).some(k=>typeof v[k]!=='number'||!Number.isSafeInteger(v[k])||(v[k] as number)<0)||!Array.isArray(v.dossiers)||v.dossiers.length>30)throw Error();
 for(const d of v.dossiers)if(!object(d)||Object.keys(d).length!==5||typeof d.id!=='string'||!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(d.id)||typeof d.revision!=='string'||!/^[a-f0-9]{40}$/.test(d.revision)||!['incomplete','ready_for_independent_review'].includes(String(d.review_state))||!Array.isArray(d.missing)||d.missing.length>7||d.missing.some(k=>typeof k!=='string'||!Object.hasOwn(categories,k))||typeof d.captured_at!=='string'||!Number.isFinite(Date.parse(d.captured_at)))throw Error();
 return v as unknown as Snapshot;
}
export default function Industrialization(){
 const {isAuthorized,isLoading}=useSuperAdminGuard();
 const [v,setV]=useState<Snapshot|null>(null),[refresh,setRefresh]=useState(0),[error,setError]=useState('');
 useEffect(()=>{setV(null);setError('');if(!isAuthorized||isLoading)return;
  let active=true;const c=new AbortController(),timer=window.setTimeout(()=>c.abort(),10000);
  const clear=()=>{c.abort();if(active){setV(null);setError('Supervision en ligne uniquement.');}};
  window.addEventListener('offline',clear);
  if(!navigator.onLine)clear();else void(async()=>{try{const {data,error}=await createClient().rpc('phase393a_g38_dashboard').abortSignal(c.signal);if(error||c.signal.aborted)throw Error();if(active)setV(parse(data));}catch{if(active)setError('Registre G38 indisponible.');}finally{window.clearTimeout(timer);}})();
  const stale=window.setTimeout(()=>{if(active){setV(null);setError('Actualisez le registre pour consulter les preuves récentes.');}},60000);
  return()=>{active=false;c.abort();window.clearTimeout(timer);window.clearTimeout(stale);window.removeEventListener('offline',clear);};
 },[isAuthorized,isLoading,refresh]);
 return <div className="min-h-screen bg-navy-50/30"><TopBar/><main className="max-w-6xl mx-auto p-5 space-y-5">
 <Link href="/super-admin-qualification" className="text-sm underline">Retour à la qualification G37</Link>
 <h1 className="text-2xl font-bold text-navy-900">Industrialisation documentaire G38</h1>
 {isLoading?<p>Contrôle des droits…</p>:!isAuthorized?<p role="alert">Accès réservé au Super Administrateur actif.</p>:<>
 <section className="bg-amber-50 border border-amber-200 rounded-xl p-4"><h2 className="font-semibold">Mise en service bloquée</h2><p className="text-sm">Les preuves externes et la décision fédérale indépendante restent obligatoires. Aucun déploiement automatique.</p></section>
 <button type="button" className="gradient-orange rounded-lg text-white px-4 py-2" onClick={()=>setRefresh(n=>n+1)}>Actualiser</button>
 {error&&<p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3">{error}</p>}
 {!v?<p role="status">{error?'':'Chargement…'}</p>:<>
 <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">{(Object.keys(fields) as (keyof typeof fields)[]).map(k=><section key={k} className="bg-white border rounded-xl p-4"><p className="text-sm text-slate-600">{fields[k]}</p><p className="text-2xl font-bold text-navy-900">{v[k].toLocaleString('fr-FR')}</p></section>)}</div>
 {v.active_witnesses<2&&<p role="alert" className="bg-amber-50 border rounded-lg p-3">Quorum des témoins indisponible. Nouveaux ancrages bloqués.</p>}
 <section className="bg-white border rounded-xl p-4 space-y-3"><h2 className="font-semibold">Dossiers institutionnels (30 plus récents)</h2><p className="text-sm text-slate-600">Instantanés historiques, non assimilables à une autorisation. La validité doit être réévaluée lors de la décision.</p>
 {v.dossiers.length===0?<p>Aucun dossier enregistré.</p>:v.dossiers.map(d=><article key={d.id} className="border rounded-lg p-3 space-y-2"><p className="font-medium">Révision {d.revision.slice(0,12)} · {d.review_state==='incomplete'?'Dossier incomplet':'À soumettre à une revue indépendante'}</p><p className="text-sm">{new Date(d.captured_at).toLocaleString('fr-FR',{timeZone:'UTC'})} UTC</p>{d.missing.length>0?<ul className="list-disc pl-5 text-sm">{d.missing.map(k=><li key={k}>{categories[k]}</li>)}</ul>:<p className="text-sm">Justificatifs déclarés reçus ; contrôler aussi la couverture et les ancrages.</p>}</article>)}
 </section></>}
 </>}
 </main></div>;
}
