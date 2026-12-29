'use client';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'wouter';
import { createClient } from '@/lib/supabase/client';
import { validatePublicLicenseVerification, type PublicLicenseVerification } from '@/lib/publicLicenseVerification';
import { uuidPattern } from '@/lib/institutionalVerification';

const periods = {
  not_started: 'Période indiquée non commencée',
  elapsed: 'Période indiquée terminée',
  within_dates: 'Dans les dates indiquées',
} as const;

export default function VerifyLicense() {
  const [reference,setReference]=useState('');
  const [number,setNumber]=useState('');
  const [fingerprint,setFingerprint]=useState('');
  const [result,setResult]=useState<PublicLicenseVerification|null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const request=useRef(0);
  useEffect(()=>()=>{request.current++;},[]);
  async function verify(){
    if(busy)return;
    const id=++request.current;
    setResult(null);setError('');
    if(navigator.onLine===false){setError('Une connexion est nécessaire pour effectuer un contrôle fiable.');return;}
    if(!uuidPattern.test(reference.trim())||number.length<1||number.length>120||!/^[0-9a-f]{64}$/.test(fingerprint.trim().toLowerCase())){
      setError('Renseignez la référence UUID, le numéro exact et les 64 caractères de l’empreinte figurant sur la licence.');return;
    }
    setBusy(true);
    try{
      const {data,error:rpcError}=await createClient().rpc('phase393a_public_license_check',{
        p_license:reference.trim(),p_number:number,p_receipt_sha256:fingerprint.trim().toLowerCase(),
      });
      if(id!==request.current)return;
      if(rpcError)throw Error('Verification unavailable');
      setResult(validatePublicLicenseVerification(data));
    }catch{if(id===request.current)setError('Vérification indisponible. Réessayez en ligne.');}
    finally{if(id===request.current)setBusy(false);}
  }
  return <main className="min-h-screen bg-navy-50 px-4 py-8">
    <section className="max-w-lg mx-auto bg-white border rounded-xl p-6 space-y-5">
      <header className="space-y-1">
        <p className="text-sm font-semibold text-navy-700">TKD365 Pro</p>
        <h1 className="text-2xl font-bold text-navy-900">Vérifier une licence sportive</h1>
        <p className="text-sm text-slate-600">Service public gratuit, sans compte ni mot de passe. Munissez-vous de la licence et de son empreinte de vérification.</p>
      </header>
      <form onSubmit={e=>{e.preventDefault();void verify();}} className="space-y-4" autoComplete="off">
        <label className="block text-sm font-medium">Référence UUID du document
          <input required value={reference} maxLength={36} onChange={e=>{setReference(e.target.value);setResult(null);}} disabled={busy} autoComplete="off" autoCapitalize="none" spellCheck={false} className="block border rounded p-2 w-full mt-1" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"/>
        </label>
        <label className="block text-sm font-medium">Numéro exact figurant sur la licence
          <input required value={number} maxLength={120} onChange={e=>{setNumber(e.target.value);setResult(null);}} disabled={busy} autoComplete="off" spellCheck={false} className="block border rounded p-2 w-full mt-1"/>
        </label>
        <label className="block text-sm font-medium">Empreinte SHA-256 du reçu (64 caractères)
          <input required value={fingerprint} maxLength={64} onChange={e=>{setFingerprint(e.target.value);setResult(null);}} disabled={busy} autoComplete="off" autoCapitalize="none" spellCheck={false} className="block border rounded p-2 w-full mt-1 font-mono text-sm"/>
        </label>
        <button type="submit" disabled={busy} className="gradient-orange text-white rounded px-4 py-3 w-full font-semibold disabled:opacity-60">{busy?'Vérification…':'Vérifier en ligne'}</button>
      </form>
      {error&&<p role="alert" className="rounded border border-amber-200 bg-amber-50 p-3 text-sm">{error}</p>}
      {result&&<div role="status" className="rounded border p-4 space-y-2">
        <strong>{result.status==='verified'?'Preuve documentaire vérifiée':'Document non vérifié'}</strong>
        {result.status==='verified'?<><p className="text-sm">{periods[result.period]}</p><p className="text-sm">Cette preuve ne confirme ni l’identité du porteur ni son droit de participation actuel.</p></>:<p className="text-sm">Vérifiez les références imprimées. Si elles sont correctes, contactez la fédération.</p>}
      </div>}
      <p className="text-xs text-slate-600">Aucune fiche personnelle ou liste de licenciés n’est accessible depuis ce service.</p>
      <Link href="/verify-institutional" className="text-sm font-semibold text-navy-900 underline">Vérifier un autre document institutionnel</Link>
    </section>
  </main>;
}
