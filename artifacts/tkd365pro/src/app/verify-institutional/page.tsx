'use client';
import {useEffect,useRef,useState} from 'react';
import {createClient} from '@/lib/supabase/client';
import {kinds,statuses,uuidPattern,validateVerification,type Verification} from '@/lib/institutionalVerification';

export default function VerifyInstitutional(){
 const [token,setToken]=useState(''),[receipt,setReceipt]=useState<Verification|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const request=useRef(0);
 useEffect(()=>{const t=new URLSearchParams(window.location.hash.slice(1)).get('token');if(t){setToken(t);window.history.replaceState(null,'',window.location.pathname+window.location.search);}return()=>{request.current++;};},[]);
 async function verify(){
  const id=++request.current;setReceipt(null);setError('');
  if(navigator.onLine===false){setError('Connexion requise : aucun statut hors ligne ne fait foi.');return;}
  if(!uuidPattern.test(token.trim())){setError('Référence invalide.');return;}
  setBusy(true);
  try{const {data,error}=await createClient().rpc('phase39_check',{p_token:token.trim()});if(id!==request.current)return;if(error)throw Error();setReceipt(validateVerification(data));}
  catch{if(id===request.current)setError('Vérification indisponible. Réessayez en ligne.');}
  finally{if(id===request.current)setBusy(false);}
 }
 return <main className="min-h-screen bg-navy-50 p-6"><section className="max-w-lg mx-auto bg-white border rounded-xl p-6 space-y-4"><h1 className="text-xl font-bold text-navy-900">TKD365 Pro — Vérification institutionnelle</h1>
 <p className="text-sm">Vérifiez la référence et comparez l’empreinte complète figurant sur le document. Un QR valide ne prouve pas à lui seul l’identité du porteur ni l’intégrité du fichier imprimé.</p>
 <form onSubmit={e=>{e.preventDefault();void verify();}} className="space-y-3"><label className="block text-sm">Référence QR<input value={token} onChange={e=>{setToken(e.target.value);setReceipt(null);}} disabled={busy} autoComplete="off" className="block border rounded p-2 w-full"/></label><button disabled={busy} className="gradient-orange text-white rounded px-4 py-2">Vérifier en ligne</button></form>
 {error&&<p role="alert">{error}</p>}{receipt&&<div role="status" className="border rounded p-3"><strong>{statuses[receipt.status]}</strong>{'fingerprint' in receipt&&<><p>{kinds[receipt.kind]} — version {receipt.version}</p><p className="break-all text-xs">{receipt.fingerprint}</p></>}</div>}
 </section></main>;
}
