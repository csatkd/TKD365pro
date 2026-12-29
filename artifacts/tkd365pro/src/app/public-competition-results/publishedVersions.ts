type Result={id:string;final_rank:number;medal:'gold'|'silver'|'bronze'|null};
export type CollectiveStanding={result_id:string;category:string;kind:'pair'|'team';name:string;club:string;rank:number;medal:'gold'|'silver'|'bronze'|null};
export function applyPublishedVersions<T extends Result>(original:T[],payload:unknown):{results:T[];collective:CollectiveStanding[];rectified:number}{
 if(!payload||typeof payload!=='object')throw Error('Version officielle indisponible.');
 const p=payload as Record<string,unknown>;
 if(!Array.isArray(p.changes)||!Array.isArray(p.collective))throw Error('Version officielle invalide.');
 const ids=new Set(original.map(x=>x.id));const changes=new Map<string,{rank:number;medal:'gold'|'silver'}>();
 for(const c of p.changes){
  if(!c||typeof c.result_id!=='string'||!ids.has(c.result_id)||changes.has(c.result_id)||![1,2].includes(c.rank)||c.medal!==(c.rank===1?'gold':'silver')||!Number.isSafeInteger(c.points)||c.points<0)throw Error('Contre-écriture incohérente.');
  changes.set(c.result_id,{rank:c.rank,medal:c.medal});
 }
 const collective:CollectiveStanding[]=[];const seen=new Set<string>();
 for(const v of p.collective){
  if(!v||typeof v.result_id!=='string'||seen.has(v.result_id)||!['pair','team'].includes(v.kind)||typeof v.name!=='string'||typeof v.club!=='string'||typeof v.category!=='string'||!Number.isSafeInteger(v.rank)||v.rank<1||v.medal!==(v.rank===1?'gold':v.rank===2?'silver':v.rank===3?'bronze':null))throw Error('Classement collectif invalide.');
  seen.add(v.result_id);collective.push({result_id:v.result_id,category:v.category,kind:v.kind,name:v.name,club:v.club,rank:v.rank,medal:v.medal});
 }
 return {results:original.map(r=>{const c=changes.get(r.id);return c?{...r,final_rank:c.rank,medal:c.medal}:r;}),collective,rectified:changes.size};
}
