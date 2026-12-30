'use client';
import {useEffect,useRef,useState} from 'react';
import {QRCodeSVG} from 'qrcode.react';
import {publicVerificationUrl} from '@/lib/publicDocumentVerification';
import TopBar from '@/components/TopBar';
import GradePassport from '@/components/GradePassport';
import {useAuth} from '@/contexts/AuthContext';
import {createClient} from '@/lib/supabase/client';
import {kinds,statuses,uuidPattern,type Kind,type Status} from '@/lib/institutionalVerification';

type Row={id:string;competition_id:string;kind:Kind;version:number;status:Status;fingerprint:string};
type Receipt=Row&{token:string|null;payload:{competition:string;date:string;award_version:number;award_digest:string;details:Record<string,unknown>}};
export default function InstitutionalRegistry(){
 const {user}=useAuth();
 const [competition,setCompetition]=useState(()=>new URLSearchParams(window.location.search).get('competition')||''),[award,setAward]=useState(''),[result,setResult]=useState(''),[kind,setKind]=useState<Kind>('diplome_medaille'),[reason,setReason]=useState(''),[rows,setRows]=useState<Row[]>([]),[receipt,setReceipt]=useState<Receipt|null>(null),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const sequence=useRef(0), replay=useRef(new Map<string,string>());
 useEffect(()=>{sequence.current++;setRows([]);setReceipt(null);setBusy(false);replay.current.clear();return()=>{sequence.current++;};},[user?.id,competition]);
 async function action(operation:string,row?:Row){
  const ticket=++sequence.current;setMessage('');setReceipt(null);
  if(navigator.onLine===false){setMessage('Connexion requise. Aucune émission ou validation n’est mise en file hors ligne.');return;}
  if((operation!=='list'&&!uuidPattern.test(row?.competition_id||competition))||(competition!==''&&!uuidPattern.test(competition))||operation==='propose'&&(!uuidPattern.test(award)||(kind!=='pv_resultats'&&!uuidPattern.test(result)))){setMessage('Références UUID requises.');return;}
  const args:Record<string,unknown>={p_operation:operation,p_competition:row?.competition_id||competition||null};
  if(operation==='propose')Object.assign(args,{p_kind:kind,p_award:award,p_result:kind==='pv_resultats'?null:result});
  if(row)Object.assign(args,{p_record:row.id,p_fingerprint:row.fingerprint});
  if(operation==='revoke'){if(!reason.trim()){setMessage('Motif de révocation requis.');return;}args.p_reason=reason;}
  if(!['list','read'].includes(operation)){const key=JSON.stringify(args);const id=replay.current.get(key)||crypto.randomUUID();replay.current.set(key,id);args.p_request=id;}
  setBusy(true);
  try{const {data,error}=await createClient().rpc('phase39_registry',args);if(ticket!==sequence.current)return;if(error||!data)throw Error();
   if(operation==='list'){if(!Array.isArray(data.rows))throw Error();setRows(data.rows);}
   else{if(!uuidPattern.test(data.id)||!Object.hasOwn(kinds,data.kind)||!Object.hasOwn(statuses,data.status)||!data.payload||!/^[0-9a-f]{64}$/.test(data.fingerprint))throw Error();setReceipt(data);setRows(old=>[data,...old.filter(r=>r.id!==data.id)]);}
  }catch{if(ticket===sequence.current)setMessage('Opération non autorisée, conflit de version ou service indisponible.');}
  finally{if(ticket===sequence.current)setBusy(false);}
 }
 const input='block w-full border rounded p-2';
 return <div className="min-h-screen bg-navy-50"><div className="print:hidden"><TopBar/></div><main className="max-w-5xl mx-auto p-6 space-y-4">
 <section className="bg-white border rounded-xl p-5 space-y-3 print:hidden"><h1 className="text-xl font-bold text-navy-900">Registre institutionnel</h1><p className="text-sm">Les références de compétition, de palmarès et de résultat proviennent du parcours de publication. Les athlètes peuvent consulter uniquement leurs propres documents émis. Les opérations fédérales nécessitent une connexion et des droits vérifiés au serveur.</p>
 <label className="block">Compétition (facultative pour mes documents)<input className={input} value={competition} disabled={busy} onChange={e=>setCompetition(e.target.value.trim())}/></label>
 <button className="border rounded p-2" disabled={busy} onClick={()=>void action('list')}>Consulter les documents</button>
 <details><summary className="cursor-pointer font-medium">Proposer un document (autorité fédérale)</summary><div className="space-y-2 mt-2"><label>Type<select className={input} value={kind} onChange={e=>setKind(e.target.value as Kind)}>{Object.entries(kinds).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <label className="block">Référence du palmarès<input className={input} value={award} onChange={e=>setAward(e.target.value.trim())}/></label>{kind!=='pv_resultats'&&<label className="block">Référence du résultat individuel<input className={input} value={result} onChange={e=>setResult(e.target.value.trim())}/></label>}
 <button className="gradient-orange text-white rounded p-2" disabled={busy} onClick={()=>void action('propose')}>Proposer</button></div></details>
 <label className="block">Motif de révocation (fédéral)<input className={input} maxLength={2000} value={reason} onChange={e=>setReason(e.target.value)}/></label>
 {rows.map(r=><div className="border rounded p-3" key={r.id}><p>{kinds[r.kind]} — v{r.version} — {statuses[r.status]}</p><p className="text-xs break-all">{r.id}</p><div className="flex gap-2 flex-wrap"><button disabled={busy} onClick={()=>void action('read',r)}>Consulter</button>{r.status==='pending'&&<button disabled={busy} onClick={()=>void action('approve',r)}>Valider (second agent)</button>}{['current','superseded'].includes(r.status)&&<button disabled={busy} onClick={()=>void action('revoke',r)}>Révoquer</button>}</div></div>)}
 {message&&<p role="alert">{message}</p>}</section>
 {receipt&&<article className="bg-white border-2 border-navy-900 rounded-xl p-8 space-y-3 break-inside-avoid"><h2 className="font-bold text-xl text-navy-900">TKD365 Pro — {kinds[receipt.kind]}</h2><p className="font-bold">{statuses[receipt.status]} · Version {receipt.version}</p><p>{receipt.payload.competition} · {receipt.payload.date}</p>
 {Object.entries(receipt.payload.details).map(([k,v])=><p key={k}>{({name:'Nom',club:'Club',category:'Catégorie',discipline:'Discipline',rank:'Rang',medal:'Médaille',individual_count:'Résultats individuels',collective_count:'Résultats collectifs'} as Record<string,string>)[k]||k} : {String(v??'—')}</p>)}
 <p>Palmarès source v{receipt.payload.award_version}</p><p className="text-xs break-all">Empreinte : {receipt.fingerprint}</p>
 {receipt.token&&uuidPattern.test(receipt.token)&&<><QRCodeSVG value={publicVerificationUrl(window.location.origin,import.meta.env.BASE_URL,'document',receipt.token,receipt.fingerprint)} size={120}/><p className="text-xs break-all">Référence : {receipt.token}</p></>}
 <p className="text-xs">{receipt.status==='pending'?'BROUILLON NON CERTIFIÉ — validation indépendante requise.':'Extrait du registre applicatif, sans signature électronique qualifiée. Vérifier en ligne avant usage.'}</p><button className="print:hidden border rounded p-2" onClick={()=>window.print()}>Imprimer / PDF</button></article>}
 <GradePassport/>
 </main></div>;
}
