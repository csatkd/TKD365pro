// G45: reviewed historical DDL only; never execute historical ACLs, functions, data or destructive statements.
import {createHash} from 'node:crypto';
const badge='supabase/fixes/20261217_club_member_access_badges.sql';
export const g45Sources=Object.freeze([
 [badge,'public.club_member_badge_designs','b9be6842704ccef3fc42a6fd9902d578ab695a5b966cc5fbbe15a43c5dbb0f0e'],
 [badge,'public.club_member_access_badges','14f3c5dc49a4dddb2cb0a87f1b3d0bf36490b00f12a720f644a75046372325d9'],
 [badge,'public.club_member_access_badge_scans','edff24d450a115c26b79a4e59bab9ef51025f3159aa82d9530ce953253ec1d8b'],
 ['.migration-backup/supabase/migrations/20260509040000_kyorugi_age_weight_templates.sql','public.kyorugi_age_weight_templates','49ba10f60adc2771add5e8cb6b923fadeebbe104d23a879044e7a6a5cfba88ab']
].map(x=>Object.freeze(x)));
export function buildG45(catalog){
 return g45Sources.map(([path,object,pin])=>{
  const s=catalog.statements.get(path+':'+pin);
  if(!/^[a-f0-9]{64}$/.test(pin)||!s||s.object!==object||s.kind!=='table'||s.variant!=='unspecified'||createHash('sha256').update(s.sql).digest('hex')!==pin)throw Error('G45 source mismatch: '+object);
  return s.sql+'\nALTER TABLE '+object+' ENABLE ROW LEVEL SECURITY; REVOKE ALL ON '+object+' FROM PUBLIC,anon,authenticated,service_role;';
 }).join('\n');
}
