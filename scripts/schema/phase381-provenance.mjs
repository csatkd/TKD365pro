import {sha256} from '../release/candidate-sql-inventory.mjs';
const sources=[
 ['20260614200000_license_registry_bracket_workflow.sql','1afdfad6b1ad66bc5eed1a93a6dd765b37c61cb228e1b0fe5ca5215d28f933b5','ALTER TABLE public.bracket_approval_requests ADD COLUMN IF NOT EXISTS bracket_id UUID REFERENCES public.competition_brackets(id) ON DELETE SET NULL;'],
 ['20261031220000_bout_events_pairings_support.sql','0ac70fae57c97de9f96ab2f958126598bfa6100201967c718d66d88cc8d5e034','ALTER TABLE public.bout_events ADD COLUMN IF NOT EXISTS pairing_id UUID REFERENCES public.kyorugi_match_pairings(id) ON DELETE CASCADE;'],
 ['20261031220000_bout_events_pairings_support.sql','c6a5ba4a4c96c308afb0e2e8cab7cf67306d698175cc623a1479b927caf94ca3','ALTER TABLE public.bout_events ALTER COLUMN bout_id DROP NOT NULL;'],
];
const normal=s=>s.replace(/\s+/g,' ').trim().toLowerCase();
export function verifyPhase381(catalog,candidate){
 for(const [path,hash,ddl] of sources){
  const s=catalog.statements.get('.migration-backup/supabase/migrations/'+path+':'+hash);
  if(!s||s.kind!=='alter-table'||sha256(s.sql)!==hash||!normal(s.sql).endsWith(normal(ddl))||!normal(candidate).includes(normal(ddl)))throw Error('Phase381 source mismatch');
 }
 return sources.length;
}
