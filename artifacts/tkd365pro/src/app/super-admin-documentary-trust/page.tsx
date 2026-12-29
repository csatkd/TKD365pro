'use client';
import {useEffect,useRef,useState} from 'react';
import {Link} from 'wouter';
import TopBar from '@/components/TopBar';
import {useSuperAdminGuard} from '@/hooks/useSuperAdminGuard';
import {createClient} from '@/lib/supabase/client';

const H=/^[a-f0-9]{64}$/;
const U=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const actions={activate:'Activer une nouvelle clé',rotate:'Effectuer une rotation',retire:'Retirer une clé active',revoke:'Révoquer une clé'} as const;
type Action=keyof typeof actions;
type Key={key_id:string;state:'active'|'retired'|'revoked'};
type Request={id:string;action:Action;key_id:string;predecessor:string|null;reason:string;approved:boolean;can_approve:boolean;executable:boolean};
type Dashboard={scope:'g34-private-governance';as_of:string;ledger_head:string;sequence:number;keys:Key[];requests:Request[];pending_requests:number;unanchored_hours:number;quarantined_packages:number;anchored_packages:number;restorations:number};
const counters=['pending_requests','unanchored_hours','quarantined_packages','anchored_packages','restorations'] as const;
const counterLabels=['Demandes non exécutées','Heures sans ancrage éligible','Paquets en quarantaine','Paquets ancrés','Restaurations historisées'];
const stateLabel={active:'Active',retired:'Retirée',revoked:'Révoquée'};
const reasonLabel:Record<string,string>={initial:'Activation',scheduled_rotation:'Rotation programmée',end_of_use:'Fin d’utilisation',compromise:'Compromission',administrative_revocation:'Révocation administrative'};
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const exact=(v:Record<string,unknown>,keys:string[])=>Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const hex=(v:unknown):v is string=>typeof v==='string'&&H.test(v);
const number=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
function parseDashboard(data:unknown):Dashboard{
 if(!record(data)||!exact(data,['scope','as_of','ledger_head','sequence','keys','requests',...counters])||data.scope!=='g34-private-governance'||typeof data.as_of!=='string'||!Number.isFinite(Date.parse(data.as_of))||!hex(data.ledger_head)||!number(data.sequence)||data.sequence>512||counters.some(k=>!number(data[k]))||!Array.isArray(data.keys)||data.keys.length>512||!Array.isArray(data.requests)||data.requests.length>50)throw Error();
 for(const k of data.keys)if(!record(k)||!exact(k,['key_id','state'])||!hex(k.key_id)||typeof k.state!=='string'||!Object.hasOwn(stateLabel,k.state))throw Error();
 for(const r of data.requests)if(!record(r)||!exact(r,['id','action','key_id','predecessor','reason','approved','can_approve','executable'])||typeof r.id!=='string'||!U.test(r.id)||typeof r.action!=='string'||!Object.hasOwn(actions,r.action)||!hex(r.key_id)||(r.predecessor!==null&&!hex(r.predecessor))||typeof r.reason!=='string'||!Object.hasOwn(reasonLabel,r.reason)||['approved','can_approve','executable'].some(k=>typeof r[k]!=='boolean'))throw Error();
 return data as Dashboard;
}
function parseEvent(data:unknown):Record<string,unknown>{
 if(!record(data)||!exact(data,['seq','previous','request_id','action','key_id','spki','predecessor','reason'])||!number(data.seq)||data.seq<1||data.seq>512||!hex(data.previous)||typeof data.request_id!=='string'||!U.test(data.request_id)||!hex(data.key_id)||typeof data.action!=='string'||!Object.hasOwn(actions,data.action)||typeof data.reason!=='string'||!Object.hasOwn(reasonLabel,data.reason)||(data.predecessor!==null&&!hex(data.predecessor))||(data.spki!==null&&(typeof data.spki!=='string'||!/^[A-Za-z0-9+/]{59}=$/.test(data.spki))))throw Error();
 return data;
}
async function publicKeyFingerprint(spki:string){
 if(!/^[A-Za-z0-9+/]{59}=$/.test(spki))throw Error();
 const raw=Uint8Array.from(atob(spki),c=>c.charCodeAt(0));
 const prefix=Array.from(raw.slice(0,12),n=>n.toString(16).padStart(2,'0')).join('');
 if(raw.length!==44||prefix!=='302a300506032b6570032100'||btoa(String.fromCharCode(...raw))!==spki)throw Error();
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),n=>n.toString(16).padStart(2,'0')).join('');
}
const input='rounded-lg border border-slate-300 p-2 w-full';
export default function DocumentaryTrust(){
 const {isAuthorized,isLoading}=useSuperAdminGuard();
 const [data,setData]=useState<Dashboard|null>(null),[error,setError]=useState(''),[refresh,setRefresh]=useState(0),[busy,setBusy]=useState(false);
 const [action,setAction]=useState<Action>('activate'),[spki,setSpki]=useState(''),[key,setKey]=useState(''),[reason,setReason]=useState('compromise');
 const [prepared,setPrepared]=useState(''),[notice,setNotice]=useState('');
 const mutation=useRef<AbortController|null>(null);
 const retry=useRef<{value:string;id:string}|null>(null);
 useEffect(()=>{
  setData(null);setPrepared('');setError('');
  if(isLoading||!isAuthorized)return;
  let active=true;const controller=new AbortController();
  const offline=()=>{controller.abort();mutation.current?.abort();if(active){setData(null);setPrepared('');setError('Connexion nécessaire pour consulter la chaîne de confiance.');}};
  const timer=window.setTimeout(()=>controller.abort(),10000);window.addEventListener('offline',offline);
  if(!navigator.onLine)offline();
  else void(async()=>{try{const {data,error}=await createClient().rpc('phase393a_g34_dashboard').abortSignal(controller.signal);if(error||controller.signal.aborted)throw Error();if(active)setData(parseDashboard(data));}catch{if(active)setError('Registre indisponible. Réessayez en ligne.');}finally{window.clearTimeout(timer);}})();
  return()=>{active=false;controller.abort();mutation.current?.abort();window.clearTimeout(timer);window.removeEventListener('offline',offline);};
 },[isAuthorized,isLoading,refresh]);
 async function run(operation:'request'|'approve'|'prepare',id?:string){
  if(!isAuthorized||!data||!navigator.onLine||mutation.current)return;
  const c=new AbortController();mutation.current=c;setBusy(true);setPrepared('');setNotice('');setError('');
  const timer=window.setTimeout(()=>c.abort(),10000);
  let success=false;
  try{
   if(operation==='request'){
    const newKey=action==='activate'||action==='rotate';
    const selected=action==='rotate'?data.keys.find(k=>k.state==='active')?.key_id:action==='retire'||action==='revoke'?key:null;
    if(action!=='activate'&&!selected)throw Error();
    const publicKey=newKey?spki.trim():null;
    const fingerprint=publicKey?await publicKeyFingerprint(publicKey):selected;
    if(!fingerprint||!H.test(fingerprint))throw Error();
    const values={p_action:action,p_key:fingerprint,p_spki:publicKey,p_predecessor:action==='rotate'?selected:null,p_reason:action==='activate'?'initial':action==='rotate'?'scheduled_rotation':action==='retire'?'end_of_use':reason};
    const serialized=JSON.stringify(values);
    if(retry.current?.value!==serialized)retry.current={id:crypto.randomUUID(),value:serialized};
    if(c.signal.aborted)throw Error();
    const {error}=await createClient().rpc('phase393a_g34_request_key',{p_id:retry.current.id,...values}).abortSignal(c.signal);if(error||c.signal.aborted)throw Error();
    retry.current=null;setSpki('');setKey('');setNotice('Demande enregistrée. Une approbation indépendante et une attestation cryptographique sont encore nécessaires.');success=true;
   }else if(operation==='approve'){
    if(!id||!U.test(id))throw Error();
    const {error}=await createClient().rpc('phase393a_g34_approve_key',{p_id:id}).abortSignal(c.signal);if(error||c.signal.aborted)throw Error();
    setNotice('Approbation enregistrée. La clé ne change pas encore d’état.');success=true;
   }else{
    if(!id||!U.test(id))throw Error();
    const {data,error}=await createClient().rpc('phase393a_g34_prepare_event',{p_id:id}).abortSignal(c.signal);
    if(error||c.signal.aborted)throw Error();
    setPrepared(JSON.stringify(parseEvent(data),null,2));
    setNotice('Copiez le corps approuvé dans la cérémonie hors ligne. Ne fournissez aucune clé privée dans ce portail.');
   }
  }catch{if(!c.signal.aborted)setError('Opération refusée ou demande non exécutable. Vérifiez les droits, les données et l’état du registre.');else setError('Issue de l’opération incertaine : actualisez le registre avant de réessayer.');}
  finally{window.clearTimeout(timer);if(mutation.current===c){mutation.current=null;setBusy(false);}if(success)setRefresh(n=>n+1);}
 }
 return <div className="min-h-screen bg-navy-50/30"><TopBar/><main className="max-w-6xl mx-auto space-y-5 p-5">
  <Link href="/super-admin-public-verification" className="underline text-sm">Retour à la supervision publique</Link>
  <h1 className="text-2xl font-bold text-navy-900">Chaîne nationale de confiance documentaire</h1>
  {isLoading?<p>Contrôle des droits…</p>:!isAuthorized?<p role="alert">Accès réservé au Super Administrateur actif.</p>:<>
   <Link href="/super-admin-archive-operations" className="inline-flex rounded-lg border border-orange-200 bg-orange-50 px-4 py-2 text-sm font-semibold">Exploitation et reprises des archives G35</Link>
   <div className="flex gap-3 flex-wrap items-center"><p className="text-sm text-slate-600">Gouvernance des clés d’archives, décisions indépendantes et preuves de restitution. Le portail citoyen reste libre.</p><button className="gradient-orange text-white px-4 py-2 rounded-lg" disabled={busy} onClick={()=>setRefresh(n=>n+1)}>Actualiser</button></div>
   {error&&<p className="rounded-lg bg-amber-50 border border-amber-200 p-3" role="alert">{error}</p>}
   {notice&&<p role="status" className="text-sm bg-navy-50 border rounded-lg p-3">{notice}</p>}
   {!data?(error?null:<p role="status">Chargement du registre…</p>):<>
    <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">{counters.map((k,i)=><section key={k} className="bg-white border border-slate-200 rounded-xl p-4"><p className="text-sm text-slate-600">{counterLabels[i]}</p><p className="text-2xl font-bold">{data[k].toLocaleString('fr-FR')}</p></section>)}</div>
    <section className="bg-white border rounded-xl p-4 space-y-3"><h2 className="font-semibold">Registre institutionnel — séquence {data.sequence}</h2>
     <p className="text-xs break-all">Empreinte du dernier événement : {data.ledger_head}</p><p className="text-xs text-slate-600">Cette empreinte doit être corroborée par le point de contrôle indépendant hors ligne ; elle ne le remplace pas.</p>
     {data.keys.length===0?<p>Aucune clé d’archive activée.</p>:<ul className="space-y-2">{data.keys.map(k=><li key={k.key_id} className="border-b pb-2"><strong>{stateLabel[k.state]}</strong> <code className="text-xs break-all">{k.key_id}</code></li>)}</ul>}
    </section>
    <section className="bg-white border rounded-xl p-4 space-y-3"><h2 className="font-semibold">Nouvelle demande institutionnelle</h2>
     <form className="grid sm:grid-cols-2 gap-3" onSubmit={e=>{e.preventDefault();void run('request');}}>
      <label className="text-sm">Décision<select className={input} value={action} onChange={e=>{setAction(e.target.value as Action);setKey('');setSpki('');}} disabled={busy}>{Object.entries(actions).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
      {(action==='activate'||action==='rotate')?<label className="text-sm">Nouvelle clé publique Ed25519 (SPKI Base64)<input className={input+' font-mono'} required maxLength={60} value={spki} onChange={e=>setSpki(e.target.value)} disabled={busy} autoComplete="off" spellCheck={false}/></label>:<label className="text-sm">Clé concernée<select className={input} required value={key} onChange={e=>setKey(e.target.value)} disabled={busy}><option value="">Sélectionner</option>{data.keys.filter(k=>k.state==='active'||(action==='revoke'&&k.state==='retired')).map(k=><option key={k.key_id} value={k.key_id}>{stateLabel[k.state]} — {k.key_id.slice(0,12)}…</option>)}</select></label>}
      {action==='revoke'&&<label className="text-sm">Motif<select className={input} value={reason} onChange={e=>setReason(e.target.value)} disabled={busy}><option value="compromise">Compromission</option><option value="administrative_revocation">Révocation administrative</option></select></label>}
      <p className="text-sm text-slate-600">Ne saisissez jamais de clé privée, de mot de passe ou de données personnelles. La rotation désigne automatiquement la clé active précédente.</p>
      <button className="gradient-orange rounded-lg px-4 py-2 text-white" disabled={busy||action==='rotate'&&!data.keys.some(k=>k.state==='active')}>Soumettre à approbation</button>
     </form>
    </section>
    <section className="bg-white border rounded-xl p-4 space-y-3"><h2 className="font-semibold">Demandes non exécutées</h2><p className="text-xs text-slate-600">Les 50 plus récentes. Une décision approuvée n’est pas active avant l’attestation cryptographique.</p>
     {data.requests.length===0?<p>Aucune demande.</p>:data.requests.map(r=><article key={r.id} className="border rounded-lg p-3 space-y-2"><p className="font-medium">{actions[r.action]} — {reasonLabel[r.reason]}</p><p className="break-all text-xs font-mono">{r.key_id}</p>{r.predecessor&&<p className="break-all text-xs">Prédécesseur : {r.predecessor}</p>}<p className="text-sm">{r.approved?'Approuvée — attestation requise':'En attente d’approbation indépendante'}</p>{r.can_approve&&<button type="button" disabled={busy} onClick={()=>void run('approve',r.id)} className="border rounded-lg px-3 py-2">Approuver la demande</button>}{r.executable&&<button type="button" disabled={busy} onClick={()=>void run('prepare',r.id)} className="border rounded-lg px-3 py-2">Préparer le corps à signer hors ligne</button>}</article>)}
     {prepared&&<label className="block text-sm">Corps approuvé à transmettre aux deux gardiens habilités<textarea className={input+' font-mono'} readOnly value={prepared} rows={10}/></label>}
    </section>
   </>}
  </>}
 </main></div>;
}
