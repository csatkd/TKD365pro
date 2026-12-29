'use client';
import React,{useState,useEffect,useRef} from 'react';
import {createClient} from '@/lib/supabase/client';
type Club={club:string;gold:number;silver:number;bronze:number;rank:number};
type Row={name:string;club:string|null;category:string;rank:number;discipline?:string;kind?:string;medal:string|null;points?:number};
type Receipt={status:'current'|'superseded';document_id:string;version:number;digest:string;issued_at:string;payload:{competition_id:string;competition:string;date:string;individual:Row[];collective:Row[];collective_clubs:Club[]}};
const validClub=(x:any):x is Club=>x&&typeof x.club==='string'&&['gold','silver','bronze','rank'].every(k=>Number.isSafeInteger(x[k])&&x[k]>=0)&&x.rank>0;
const validRow=(x:any):x is Row=>x&&typeof x.name==='string'&&(typeof x.club==='string'||x.club===null)&&typeof x.category==='string'&&Number.isSafeInteger(x.rank)&&x.rank>0&&x.medal===(x.rank===1?'gold':x.rank===2?'silver':x.rank===3?'bronze':null);
const validReceipt=(x:any,id:string):x is Receipt=>x&&['current','superseded'].includes(x.status)&&typeof x.document_id==='string'&&/^[0-9a-f-]{36}$/.test(x.document_id)&&Number.isSafeInteger(x.version)&&x.version>0&&/^[0-9a-f]{64}$/.test(x.digest)&&typeof x.issued_at==='string'&&x.payload?.competition_id===id&&typeof x.payload.competition==='string'&&Array.isArray(x.payload.individual)&&x.payload.individual.every(validRow)&&Array.isArray(x.payload.collective)&&x.payload.collective.every(validRow)&&Array.isArray(x.payload.collective_clubs)&&x.payload.collective_clubs.every(validClub);
const e=(s:unknown)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
function printable(d:Receipt){
 const table=(rows:Row[])=>'<table><thead><tr><th>Discipline / type</th><th>Catégorie</th><th>Nom</th><th>Club</th><th>Place</th><th>Médaille</th><th>Points individuels</th></tr></thead><tbody>'+rows.map(r=>'<tr>'+[r.discipline??r.kind,r.category,r.name,r.club,r.rank,r.medal,r.points??'—'].map(v=>'<td>'+e(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
 return '<!doctype html><html lang="fr"><meta charset="utf-8"><title>TKD365 Pro — Palmarès</title><style>body{font:14px system-ui;margin:32px;color:#172b4d}table{border-collapse:collapse;width:100%;margin-bottom:20px}td,th{border:1px solid #bbb;padding:6px;text-align:left}h1{color:#172b4d}small{overflow-wrap:anywhere}</style><h1>TKD365 Pro — Palmarès officiel</h1><h2>'+e(d.payload.competition)+'</h2><p>Version '+e(d.version)+' · '+e(d.issued_at)+' · '+(d.status==='current'?'Courante au moment de la vérification':'REMPLACÉE — historique')+'</p><small>Identifiant : '+e(d.document_id)+' · Empreinte SHA-256 du contenu : '+e(d.digest)+'</small><h2>Individuel</h2>'+table(d.payload.individual)+'<h2>Collectif</h2>'+table(d.payload.collective)+'<h2>Clubs — médailles collectives</h2><table><thead><tr><th>Rang</th><th>Club</th><th>Or</th><th>Argent</th><th>Bronze</th></tr></thead><tbody>'+d.payload.collective_clubs.map(c=>'<tr>'+[c.rank,c.club,c.gold,c.silver,c.bronze].map(v=>'<td>'+e(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></html>';
}
export default function OfficialAwardDocument({competitionId}:{competitionId:string}){
 const [clubs,setClubs]=useState<Club[]>([]),[message,setMessage]=useState(''),[reference,setReference]=useState(''),[busy,setBusy]=useState(false);
 const version=useRef(0);useEffect(()=>()=>{version.current++;},[]);
 async function read(open:boolean){
  if(navigator.onLine===false){setMessage('Connexion requise pour vérifier la version officielle.');return;}
  const ticket=++version.current;setBusy(true);setMessage('');
  try{const {data,error}=await createClient().rpc('phase389_award',{p_competition:competitionId,p_operation:'read',p_request:reference.trim()||null});if(ticket!==version.current)return;
   if(error||!data||!Array.isArray(data.collective_clubs)||!data.collective_clubs.every(validClub))throw Error('Document officiel indisponible.');
   setClubs(data.collective_clubs);
   if(data.status==='unissued'){setMessage('Aucun palmarès émis pour cette référence.');return;}
   if(!validReceipt(data,competitionId))throw Error('Reçu officiel invalide.');
   setMessage('Version '+data.version+' · '+(data.status==='current'?'courante':'remplacée — historique')+' · '+data.document_id+' · '+data.digest);
   if(open){const url=URL.createObjectURL(new Blob([printable(data)],{type:'text/html;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='TKD365-palmares-'+data.document_id+'-v'+data.version+'.html';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
  }catch(e){if(ticket===version.current){setClubs([]);setMessage(e instanceof Error?e.message:'Document indisponible.');}}finally{if(ticket===version.current)setBusy(false);}
 }
 return <section className="bg-white border rounded-xl p-4 space-y-2"><h2 className="font-semibold">Palmarès officiel versionné</h2><p className="text-sm text-gray-600">Vérifier la version courante ou une référence historique avant impression PDF.</p><label className="block text-sm">Référence historique (facultatif)<input className="block border rounded p-2 w-full" value={reference} disabled={busy} onChange={e=>{setReference(e.target.value);setMessage('');}}/></label><div className="flex flex-wrap gap-2"><button className="border rounded px-3 py-2 text-sm" disabled={busy} onClick={()=>void read(false)}>Vérifier</button><button className="border rounded px-3 py-2 text-sm" disabled={busy} onClick={()=>void read(true)}>Télécharger pour impression PDF</button></div>{message&&<p role="status" className="text-xs break-all">{message}</p>}{clubs.length>0&&<div><h3 className="font-medium text-sm">Classement collectif des clubs (médailles)</h3>{clubs.map(c=><p className="text-sm" key={c.club}>{c.rank}. {c.club} — Or {c.gold} · Argent {c.silver} · Bronze {c.bronze}</p>)}</div>}</section>;
}
