'use client';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'wouter';
import { ShieldCheck, FileCheck2, QrCode, BadgeCheck, AlertTriangle } from 'lucide-react';
import { documentKinds, parseVerificationFragment, validatePublicDocumentReceipt, verificationArgs, type Category, type PublicDocumentReceipt, type VerificationInput } from '@/lib/publicDocumentVerification';

const periodLabels={not_started:'Période indiquée non commencée',within_dates:'Dans les dates indiquées',elapsed:'Période indiquée terminée'};
const stateLabels={issued:'Preuve de délivrance authentifiée',current:'Document authentifié — courant',superseded:'Document authentifié — remplacé',revoked:'Document authentifié — révoqué'};

export default function PublicDocumentPortal({initialCategory='document'}:{initialCategory?:Category}) {
 const [input,setInput]=useState<VerificationInput>({category:initialCategory,reference:'',fingerprint:'',number:''});
 const [result,setResult]=useState<PublicDocumentReceipt|null>(null);
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const request=useRef(0);
 const inFlight=useRef(false);
 const abort=useRef<AbortController|null>(null);
 useEffect(()=>{
  const fragment=window.location.hash;
  if(fragment)setInput(parseVerificationFragment(fragment,initialCategory));
  if(fragment||window.location.search)window.history.replaceState(null,'',window.location.pathname);
  const clear=()=>{request.current++;abort.current?.abort();inFlight.current=false;setBusy(false);setResult(null);setError('La connexion est nécessaire pour un contrôle fiable.');};
  const onPageShow=(event:PageTransitionEvent)=>{if(event.persisted){request.current++;abort.current?.abort();inFlight.current=false;setBusy(false);setResult(null);}};
  window.addEventListener('offline',clear);window.addEventListener('pageshow',onPageShow);
  return()=>{window.removeEventListener('offline',clear);window.removeEventListener('pageshow',onPageShow);request.current++;abort.current?.abort();inFlight.current=false;};
 },[initialCategory]);
 function update(patch:Partial<VerificationInput>){setInput(old=>({...old,...patch}));setResult(null);setError('');}
 function selectCategory(category:Category){if(category===input.category)return;setInput({category,reference:'',fingerprint:'',number:''});setResult(null);setError('');}
 async function verify(){
  if(inFlight.current)return;
  setResult(null);setError('');
  if(navigator.onLine===false){setError('Une connexion Internet est nécessaire.');return;}
  let args:ReturnType<typeof verificationArgs>;
  try{args=verificationArgs(input);}catch{setError('Renseignez les références exactes et l’empreinte SHA-256 complète figurant sur le document.');return;}
  inFlight.current=true;setBusy(true);const id=++request.current;
  const controller=new AbortController();abort.current=controller;
  const timer=window.setTimeout(()=>controller.abort(),15000);
  try{
   const response=await fetch('/api/public/verify-document',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(args),cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:controller.signal});
   const data=await response.json();
   if(id!==request.current)return;
   if((!response.ok&&response.status!==429)||!navigator.onLine)throw Error('Unavailable');
   setResult(validatePublicDocumentReceipt(data));
  }catch{if(id===request.current)setError('Vérification indisponible. Réessayez en ligne.');}
  finally{window.clearTimeout(timer);if(id===request.current){inFlight.current=false;setBusy(false);abort.current=null;}}
 }
 const control='mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:ring-2 focus:ring-orange-500 disabled:opacity-60';
 const verified=result?.status==='verified'?result:null;
 return <main className="min-h-screen bg-navy-50 text-navy-900">
  <header className="bg-navy-900 text-white"><div className="mx-auto max-w-5xl px-5 py-5 flex flex-wrap justify-between items-center gap-3">
   <Link href="/tkd365-landing" className="font-extrabold tracking-wide text-xl">TKD365 <span className="text-orange-400">Pro</span></Link>
   <span className="text-sm flex items-center gap-2"><ShieldCheck size={18}/> Vérification institutionnelle publique</span>
  </div></header>
  <div className="max-w-5xl mx-auto px-4 py-8 sm:py-12">
   <div className="max-w-3xl mb-7"><p className="font-semibold uppercase tracking-wider text-xs text-orange-700">Accès libre · gratuit · sans compte</p>
    <h1 className="text-3xl sm:text-4xl font-bold mt-2">Vérifier un document sportif</h1>
    <p className="text-slate-600 mt-3">Contrôlez l’authenticité d’une licence, d’un diplôme ou d’un document fédéral à partir des références imprimées ou d’un QR Code officiel.</p>
   </div>
   <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,330px)] items-start">
    <section className="bg-white border border-slate-200 rounded-2xl shadow-sm p-5 sm:p-7 space-y-5">
     <div role="group" aria-label="Type de document" className="grid grid-cols-2 gap-3">
      {(['license','document'] as const).map(category=><button key={category} type="button" disabled={busy} aria-pressed={input.category===category}
       onClick={()=>selectCategory(category)} className={'rounded-xl border p-3 text-sm text-left font-semibold flex items-center gap-2 '+(input.category===category?'bg-orange-50 border-orange-500 text-orange-800':'border-slate-200 text-slate-700')}>
       {category==='license'?<BadgeCheck size={20}/>:<FileCheck2 size={20}/>} {category==='license'?'Licence sportive':'Diplôme / document'}
      </button>)}
     </div>
     <form onSubmit={e=>{e.preventDefault();void verify();}} autoComplete="off" className="space-y-4">
      <label className="block font-medium text-sm">Référence UUID du document
       <input required maxLength={36} value={input.reference} disabled={busy} onChange={e=>update({reference:e.target.value})} autoCapitalize="none" spellCheck={false} className={control} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"/>
      </label>
      {input.category==='license'&&<label className="block font-medium text-sm">Numéro exact imprimé sur la licence
       <input required maxLength={120} value={input.number} disabled={busy} onChange={e=>update({number:e.target.value})} spellCheck={false} className={control}/>
      </label>}
      <label className="block font-medium text-sm">Empreinte SHA-256 (64 caractères)
       <input required maxLength={64} value={input.fingerprint} disabled={busy} onChange={e=>update({fingerprint:e.target.value})} autoCapitalize="none" spellCheck={false} className={control+' font-mono'} placeholder="Empreinte imprimée sur le document"/>
      </label>
      <button disabled={busy} type="submit" className="gradient-orange text-white rounded-lg px-5 py-3 w-full font-semibold disabled:opacity-60">{busy?'Contrôle en cours…':'Vérifier gratuitement'}</button>
     </form>
     {error&&<p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">{error}</p>}
     {result&&result.status!=='verified'&&<div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm"><strong>{result.status==='busy'?'Service momentanément très sollicité':'Document non vérifié'}</strong><p className="mt-1">{result.status==='busy'?'Réessayez dans une minute. Aucun compte n’est nécessaire.':'Vérifiez les références exactes du document. Un échec ne prouve pas une fraude.'}</p></div>}
     {verified&&<div role="status" className={'rounded-xl border p-4 space-y-2 '+(verified.document_state==='revoked'?'border-red-300 bg-red-50':verified.document_state==='superseded'?'border-amber-300 bg-amber-50':'border-green-300 bg-green-50')}>
      <h2 className="font-bold flex items-center gap-2">{verified.document_state==='revoked'||verified.document_state==='superseded'?<AlertTriangle size={20}/>:<ShieldCheck size={20}/>} {stateLabels[verified.document_state]}</h2>
      <p className="text-sm">{documentKinds[verified.kind]}{verified.version!==null?' · Version '+verified.version:''}</p>
      {verified.kind==='license'&&<p className="text-sm">{periodLabels[verified.period]}</p>}
      <p className="text-sm font-medium">Ce résultat ne confirme ni l’identité du porteur, ni son droit de participation actuel, ni l’intégrité du fichier PDF ou imprimé.</p>
      <details className="text-xs"><summary className="cursor-pointer font-semibold">Reçu du contrôle et empreinte d’intégrité</summary><p className="mt-2">Contrôlé le {new Date(verified.checked_at).toLocaleString('fr-FR',{timeZone:'UTC'})} UTC</p><p className="break-all">Reçu : {verified.receipt_id}</p><p className="break-all">Scellement SHA-256 : {verified.seal}</p><p>Ce reçu n’est pas une signature électronique qualifiée.</p></details>
     </div>}
    </section>
    <aside className="space-y-4">
     <section className="rounded-2xl bg-white border border-slate-200 p-5 space-y-3"><QrCode className="text-orange-600" size={28}/><h2 className="font-bold">Vérification par QR Code</h2><p className="text-sm text-slate-600">Scannez le QR imprimé avec l’appareil photo de votre téléphone. Ouvrez le lien officiel et comparez la référence et l’empreinte au document. Pour une licence, saisissez aussi son numéro exact.</p></section>
     <section className="rounded-2xl bg-white border border-slate-200 p-5 space-y-3"><ShieldCheck size={28} className="text-orange-600"/><h2 className="font-bold">Confidentialité</h2><p className="text-sm text-slate-600">Aucun nom, date de naissance, photo, dossier personnel ou historique d’alias n’est affiché. Les références ne sont pas des critères de recherche de personnes.</p><p className="text-xs text-slate-500">Service en ligne uniquement. Les résultats ne sont pas conservés sur cet appareil par le portail.</p></section>
     <Link href="/tkd365-landing" className="text-sm font-semibold underline">Retour à l’accueil</Link>
    </aside>
   </div>
  </div>
 </main>;
}
