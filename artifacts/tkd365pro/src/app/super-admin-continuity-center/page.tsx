'use client';
import {useEffect,useRef,useState} from 'react';
import {Link} from 'wouter';
import TopBar from '@/components/TopBar';
import {useSuperAdminGuard} from '@/hooks/useSuperAdminGuard';
import {createClient} from '@/lib/supabase/client';

const kinds:Record<string,string>={public_probe:'Disponibilité publique',public_saturation:'Saturation du portail',archive_backlog:'Retard des archives',blocked_jobs:'Traitements bloqués',expired_leases:'Baux expirés',quarantined_packages:'Archives en quarantaine',integrity_mirror:'Intégrité du registre des clés',integrity_archive:'Intégrité des archives échantillonnées',integrity_queue:'Intégrité de la file échantillonnée',exercise_stale:'Exercice de restauration à renouveler'};
const states:Record<string,string>={opened:'Ouvert',acknowledged:'Pris en charge',resolution_requested:'En attente de validation indépendante'};
const probes:Record<string,string>={responsive:'Répond à la sonde anonyme',limited:'Limitation active',unavailable:'Indisponible',unexpected:'Réponse inattendue',not_tested:'Non testé'};
const metrics:Record<string,string>={blocked_jobs:'Traitements bloqués',expired_leases:'Baux expirés',quarantined_packages:'Archives en quarantaine',archive_backlog_hours_7d:'Heures d’archives en retard (7 j)',saturated_minutes_1h:'Minutes saturées (1 h)',mirror_errors:'Erreurs du miroir des clés',archive_checked:'Archives contrôlées (échantillon)',archive_errors:'Erreurs archives',queue_checked:'Événements contrôlés (échantillon)',queue_errors:'Erreurs file',current_exercises:'Exercices qualifiés récents'};
type Action='acknowledge'|'request_resolution'|'close';
const actions:Record<Action,string>={acknowledge:'Prendre en charge',request_resolution:'Proposer la résolution',close:'Valider et clôturer'};
type Incident={id:string;kind:string;severity:'critical'|'warning';state:string;opened_at:string;signal_active:boolean;can_acknowledge:boolean;can_request:boolean;can_close:boolean};
type Snapshot={scope:'g36-private-continuity';as_of:string;fresh:boolean;last_observation:string|null;public_probe:string;metrics:Record<string,number|string|null>;open:number;critical:number;closed:number;incidents:Incident[];last_exercise_report:string|null};
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const validTime=(s:unknown)=>typeof s==='string'&&Number.isFinite(Date.parse(s));
const nullableTime=(s:unknown)=>s===null||validTime(s);
const count=(s:unknown)=>typeof s==='number'&&Number.isSafeInteger(s)&&s>=0;
const uuid=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
function parse(data:unknown):Snapshot{
 if(!object(data)||Object.keys(data).length!==11||data.scope!=='g36-private-continuity'||!validTime(data.as_of)||typeof data.fresh!=='boolean'||!nullableTime(data.last_observation)||!nullableTime(data.last_exercise_report)||typeof data.public_probe!=='string'||!Object.hasOwn(probes,data.public_probe)||!count(data.open)||!count(data.critical)||!count(data.closed)||!object(data.metrics)||!Array.isArray(data.incidents)||data.incidents.length>50)throw Error();
 const m=data.metrics;
 if(data.last_observation===null?Object.keys(m).length!==0:Object.keys(m).length!==12||Object.keys(metrics).some(k=>!count(m[k]))||!nullableTime(m.last_qualified_exercise))throw Error();
 for(const j of data.incidents){if(!object(j)||Object.keys(j).length!==9||typeof j.id!=='string'||!uuid.test(j.id)||typeof j.kind!=='string'||!Object.hasOwn(kinds,j.kind)||!['critical','warning'].includes(String(j.severity))||typeof j.state!=='string'||!Object.hasOwn(states,j.state)||!validTime(j.opened_at)||['signal_active','can_acknowledge','can_request','can_close'].some(k=>typeof j[k]!=='boolean'))throw Error();}
 return data as unknown as Snapshot;
}
const display=(s:string|null)=>s?new Date(s).toLocaleString('fr-FR',{timeZone:'UTC'} )+' UTC':'Non disponible';
export default function ContinuityCenter(){
 const {isAuthorized,isLoading}=useSuperAdminGuard();
 const [v,setV]=useState<Snapshot|null>(null),[refresh,setRefresh]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState(''),[selected,setSelected]=useState<{id:string;action:Action}|null>(null);
 const activeAction=useRef<AbortController|null>(null);
 useEffect(()=>{setV(null);setSelected(null);setError('');if(!isAuthorized||isLoading)return;
  let active=true;const c=new AbortController(),timer=window.setTimeout(()=>c.abort(),10000);
  const clear=()=>{c.abort();activeAction.current?.abort();if(active){setV(null);setSelected(null);setError('Supervision en ligne uniquement.');}};
  window.addEventListener('offline',clear);
  if(!navigator.onLine)clear();else void(async()=>{try{const {data,error}=await createClient().rpc('phase393a_g36_dashboard').abortSignal(c.signal);if(error||c.signal.aborted)throw Error();if(active)setV(parse(data));}catch{if(active)setError('Registre de continuité indisponible.');}finally{window.clearTimeout(timer);}})();
  const stale=window.setTimeout(()=>{if(active){setV(null);setSelected(null);setError('Actualisez les observations avant une décision.');}},60000);
  return()=>{active=false;c.abort();activeAction.current?.abort();window.clearTimeout(timer);window.clearTimeout(stale);window.removeEventListener('offline',clear);};
 },[isAuthorized,isLoading,refresh]);
 async function decide(id:string,action:Action){
  if(!isAuthorized||!v||!navigator.onLine||activeAction.current||!v.incidents.some(j=>j.id===id&&(action==='acknowledge'?j.can_acknowledge:action==='request_resolution'?j.can_request:j.can_close)))return;
  const c=new AbortController();activeAction.current=c;setBusy(true);const timer=window.setTimeout(()=>c.abort(),10000);
  try{const {data,error}=await createClient().rpc('phase393a_g36_decide',{p_incident:id,p_action:action}).abortSignal(c.signal);if(error||c.signal.aborted||typeof data!=='string'||!/^[a-f0-9]{64}$/.test(data))throw Error();setSelected(null);setRefresh(n=>n+1);}catch{setError('Décision non confirmée. Actualisez le registre avant toute nouvelle action.');}finally{window.clearTimeout(timer);activeAction.current=null;setBusy(false);}
 }
 return <div className="min-h-screen bg-navy-50/30"><TopBar/><main className="max-w-6xl mx-auto p-5 space-y-5">
 <Link href="/super-admin-archive-operations" className="text-sm underline">Retour à l’exploitation des archives</Link>
 <Link href="/super-admin-qualification" className="text-sm underline block">Qualification et réconciliation G37</Link>
 <h1 className="text-2xl font-bold text-navy-900">Centre national de continuité</h1>
 {isLoading?<p>Contrôle des droits…</p>:!isAuthorized?<p role="alert">Accès réservé au Super Administrateur actif.</p>:<>
 <div className="flex flex-wrap items-center gap-3"><button type="button" disabled={busy} onClick={()=>setRefresh(n=>n+1)} className="gradient-orange rounded-lg text-white px-4 py-2">Actualiser</button><p className="text-sm text-slate-600">Supervision privée · aucune donnée de titulaire.</p></div>
 {error&&<p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3">{error}</p>}
 {!v?<p role="status">{error?'':'Chargement…'}</p>:<>
 <section className="bg-white border rounded-xl p-4 space-y-2"><h2 className="font-semibold">État des observations</h2><p>{v.fresh?'Observation récente':'Observation absente ou obsolète — état de service non confirmé'}</p><p className="text-sm">{probes[v.public_probe]} · {display(v.last_observation)}</p><p className="text-sm">Dernier exercice enregistré : {display(v.last_exercise_report)} · Dernier exercice qualifié : {display(typeof v.metrics.last_qualified_exercise==='string'?v.metrics.last_qualified_exercise:null)}</p></section>
 <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">{[['Incidents ouverts',v.open],['Critiques',v.critical],['Clôturés',v.closed],...Object.entries(metrics).map(([k,label])=>[label,v.metrics[k]??'—'])].map(([label,value])=><section key={label} className="bg-white border rounded-xl p-4"><p className="text-sm text-slate-600">{label}</p><p className="text-2xl font-bold text-navy-900">{value}</p></section>)}</div>
 <section className="bg-white border rounded-xl p-4 space-y-3"><h2 className="font-semibold">Incidents ouverts (50 plus récents)</h2><p className="text-xs text-slate-600">La clôture exige un signal levé et une validation par un autre administrateur actif. Les anomalies d’intégrité exigent un audit complet ancré et approuvé dans G37.</p>
 {v.incidents.length===0?<p>{v.fresh?'Aucun incident ouvert enregistré.':'État non confirmé.'}</p>:v.incidents.map(j=><article key={j.id} className="border rounded-lg p-3 space-y-2"><p className="font-medium">{kinds[j.kind]} · {j.severity==='critical'?'Critique':'Avertissement'}</p><p className="text-sm">{states[j.state]} · {j.signal_active?'Signal actif':'Signal non observé'} · {display(j.opened_at)}</p>
 {selected?.id===j.id?<div className="flex flex-wrap gap-2"><p className="basis-full text-sm text-amber-700">Confirmer la décision institutionnelle après contrôle des preuves.</p><button type="button" disabled={busy} className="border rounded-lg px-3 py-2" onClick={()=>void decide(j.id,selected.action)}>Confirmer : {actions[selected.action]}</button><button type="button" disabled={busy} className="underline" onClick={()=>setSelected(null)}>Annuler</button></div>:<div className="flex flex-wrap gap-2">{([['acknowledge',j.can_acknowledge],['request_resolution',j.can_request],['close',j.can_close]] as [Action,boolean][]).filter(([,allowed])=>allowed).map(([action])=><button type="button" key={action} disabled={busy} className="border rounded-lg px-3 py-2" onClick={()=>setSelected({id:j.id,action})}>{actions[action]}</button>)}</div>}</article>)}
 </section></>}
 </>}
 </main></div>;
}
