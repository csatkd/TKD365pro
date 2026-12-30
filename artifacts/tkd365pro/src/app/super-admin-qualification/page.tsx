'use client';
import {useEffect,useRef,useState} from 'react';
import {Link} from 'wouter';
import TopBar from '@/components/TopBar';
import {useSuperAdminGuard} from '@/hooks/useSuperAdminGuard';
import {createClient} from '@/lib/supabase/client';
const uuid=/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const count=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
type Audit={id:string;incident_id:string;kind:'integrity_archive'|'integrity_queue';count:number;errors:number;complete:boolean;anchored:boolean;approved:boolean;created_at:string};
type Snapshot={scope:'g37-private-qualification';publication:'blocked';physical_worm:'not-qualified';real_failover:'not-qualified';audits:Audit[];snapshots:number;anchors:number;logical_pairs:number};
function parse(v:unknown):Snapshot{
 if(!obj(v)||Object.keys(v).length!==8||v.scope!=='g37-private-qualification'||v.publication!=='blocked'||v.physical_worm!=='not-qualified'||v.real_failover!=='not-qualified'||!count(v.snapshots)||!count(v.anchors)||!count(v.logical_pairs)||!Array.isArray(v.audits)||v.audits.length>50)throw Error();
 for(const a of v.audits)if(!obj(a)||Object.keys(a).length!==9||typeof a.id!=='string'||!uuid.test(a.id)||typeof a.incident_id!=='string'||!uuid.test(a.incident_id)||!['integrity_archive','integrity_queue'].includes(String(a.kind))||!count(a.count)||!count(a.errors)||typeof a.complete!=='boolean'||typeof a.anchored!=='boolean'||typeof a.approved!=='boolean'||typeof a.created_at!=='string'||!Number.isFinite(Date.parse(a.created_at)))throw Error();
 return v as unknown as Snapshot;
}
export default function Qualification(){
 const {isAuthorized,isLoading}=useSuperAdminGuard();
 const [v,setV]=useState<Snapshot|null>(null),[refresh,setRefresh]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState(''),[selected,setSelected]=useState<string|null>(null);
 const activeAction=useRef<AbortController|null>(null);
 useEffect(()=>{setV(null);setError('');setSelected(null);if(!isAuthorized||isLoading)return;
  let active=true;const c=new AbortController(),timer=window.setTimeout(()=>c.abort(),10000);
  const clear=()=>{c.abort();activeAction.current?.abort();if(active){setV(null);setSelected(null);setError('Qualification en ligne uniquement.');}};
  window.addEventListener('offline',clear);
  if(!navigator.onLine)clear();else void(async()=>{try{const {data,error}=await createClient().rpc('phase393a_g37_dashboard').abortSignal(c.signal);if(error||c.signal.aborted)throw Error();if(active)setV(parse(data));}catch{if(active)setError('Registre de qualification indisponible.');}finally{window.clearTimeout(timer);}})();
  const stale=window.setTimeout(()=>{if(active){setV(null);setSelected(null);setError('Actualisez le registre avant toute décision.');}},60000);
  return()=>{active=false;c.abort();activeAction.current?.abort();window.clearTimeout(timer);window.clearTimeout(stale);window.removeEventListener('offline',clear);};
 },[isAuthorized,isLoading,refresh]);
 async function approve(id:string){
  if(!isAuthorized||!navigator.onLine||activeAction.current||!v?.audits.some(a=>a.id===id&&a.complete&&a.errors===0&&a.anchored&&!a.approved))return;
  const c=new AbortController();activeAction.current=c;setBusy(true);const timer=window.setTimeout(()=>c.abort(),10000);
  try{const {data,error}=await createClient().rpc('phase393a_g37_approve',{p_audit:id}).abortSignal(c.signal);if(error||c.signal.aborted||typeof data!=='string'||!/^[a-f0-9]{64}$/.test(data))throw Error();setRefresh(n=>n+1);}catch{setError('Approbation non confirmée : contrôlez les droits, l’indépendance et la fraîcheur de l’audit.');}finally{window.clearTimeout(timer);activeAction.current=null;setBusy(false);setSelected(null);}
 }
 return <div className="min-h-screen bg-navy-50/30"><TopBar/><main className="max-w-6xl mx-auto p-5 space-y-5">
 <Link href="/super-admin-continuity-center" className="text-sm underline">Retour au centre de continuité</Link>
 <Link href="/super-admin-industrialization" className="text-sm underline block">Industrialisation et dossier de mise en service G38</Link>
 <h1 className="text-2xl font-bold text-navy-900">Qualification documentaire G37</h1>
 {isLoading?<p>Contrôle des droits…</p>:!isAuthorized?<p role="alert">Accès réservé au Super Administrateur actif.</p>:<>
 <div className="bg-amber-50 border border-amber-200 rounded-xl p-4"><h2 className="font-semibold">Mise en service bloquée</h2><p className="text-sm">Qualification de stockage WORM physique, reprise après sinistre multisite réelle et décision de publication distincte restent requises.</p></div>
 <button type="button" disabled={busy} onClick={()=>setRefresh(n=>n+1)} className="gradient-orange rounded-lg text-white px-4 py-2">Actualiser</button>
 {error&&<p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3">{error}</p>}
 {!v?<p role="status">{error?'':'Chargement…'}</p>:<>
 <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">{[['Instantanés de continuité',v.snapshots],['Ancrages enregistrés',v.anchors],['Doubles restaurations logiques',v.logical_pairs]].map(([label,value])=><section className="bg-white border rounded-xl p-4" key={label}><p className="text-sm text-slate-600">{label}</p><p className="text-2xl font-bold text-navy-900">{value}</p></section>)}</div>
 <section className="bg-white border rounded-xl p-4 space-y-3"><h2 className="font-semibold">Audits de réconciliation (50 plus récents)</h2><p className="text-sm text-slate-600">L'approbation ne clôture pas l'incident et n'autorise aucune mise en service. La clôture reste contrôlée dans G36.</p>
 {v.audits.length===0?<p>Aucun audit enregistré.</p>:v.audits.map(a=><article className="border rounded-lg p-3 space-y-2" key={a.id}><p className="font-medium">{a.kind==='integrity_archive'?'Archives documentaires':'File d’exploitation'} · {new Date(a.created_at).toLocaleString('fr-FR',{timeZone:'UTC'})} UTC</p><p className="text-sm">Objets : {a.count} · Erreurs : {a.errors} · {a.complete?'Périmètre complet':'Couverture insuffisante'} · {a.anchored?'Ancrage enregistré':'Ancrage attendu'} · {a.approved?'Approuvé':'Non approuvé'}</p>
 {a.complete&&a.errors===0&&a.anchored&&!a.approved&&(selected===a.id?<div className="flex flex-wrap gap-2"><p className="basis-full text-sm text-amber-700">Vérifiez le dossier externe et l'indépendance de cette décision.</p><button type="button" className="border rounded-lg px-3 py-2" disabled={busy} onClick={()=>void approve(a.id)}>Confirmer l'approbation</button><button type="button" disabled={busy} onClick={()=>setSelected(null)} className="underline">Annuler</button></div>:<button type="button" className="border rounded-lg px-3 py-2" disabled={busy} onClick={()=>setSelected(a.id)}>Examiner l'approbation</button>)}</article>)}
 </section></>}
 </>}
 </main></div>;
}
