// G44: only immutable, reviewed structural statements; no legacy policy, DROP,
// trigger, sample data or notification. This module is for the local fixture.
import {createHash} from 'node:crypto';
const finance='.migration-backup/supabase/migrations/20260607141000_club_finance_tracking.sql';
const template='.migration-backup/supabase/migrations/20260828192415_event_templates_crud.sql';
const records=[
 [finance,'type','public.club_transaction_type','9546bb599bb842ee04cde885554f482248605a5596a545d053d5245441a5a638'],
 [finance,'type','public.club_transaction_status','94692d4a335578ef9c48e86288efa49dcc87218dea85095bcb50c72bf2b97f8b'],
 [finance,'type','public.club_budget_category','9dd18ce71772f8b7064f1d3232cd6447d9d76295aa32e69a5a2ab7088b921f48'],
 [finance,'table','public.club_budgets','45e4a1c4c2beb1ba061296f97922d9ed1c858464705dca5f3ff9ce34faa8632d'],
 [finance,'table','public.club_transactions','39cd4291321d9ebe565c6008dc876f2c0e8cb9ecca610f921da4c32f9c2582a0'],
 [template,'table','public.event_templates','f04440b49dd3c4927b8a38ada26aafd5ef2aecf754eff4bec633b7736a7ea212'],
 ['supabase/fixes/20261217_add_club_logo_url.sql','alter-table','public.clubs','8412b1c9c8dd503a4908751835a329b1560b649666e13e3ad07493626367f15d'],
 ['supabase/fixes/20261217_add_ligue_logo_url.sql','alter-table','public.ligues','74cae2c0cbc2a15864e1f9155b26c4747f02db6f0886c77b71bfb0291e491b63'],
];
export const g44Sources=Object.freeze(records.map(entry=>Object.freeze([...entry])));
export const g44Tables=Object.freeze(['club_budgets','club_transactions','event_templates']);
export function buildG44(catalog){
 const statements=g44Sources.map(([path,kind,object,pin])=>{
  const s=catalog?.statements?.get(path+':'+pin);
  if(!s||s.kind!==kind||s.object!==object||s.variant!=='unspecified'||createHash('sha256').update(s.sql).digest('hex')!==pin)throw Error('G44 source mismatch: '+object);
  return s.sql;
 });
 return [...statements,...g44Tables.map(t=>'ALTER TABLE public.'+t+' ENABLE ROW LEVEL SECURITY; REVOKE ALL ON public.'+t+' FROM PUBLIC,anon,authenticated,service_role;')].join('\n');
}
