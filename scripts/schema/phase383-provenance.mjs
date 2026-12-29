import {sha256} from '../release/candidate-sql-inventory.mjs';
import {splitSql} from './source-catalog.mjs';
const path='.migration-backup/supabase/migrations/20260727175000_rls_match_scores_bracket_protests.sql';
const hash='ef47332eb4af2100393b38998646407e459cf81b3c26819f1132f6530f3d5891';
const extracts=['bout_id uuid','category_name text','round_name text','tatami_number integer'].map(x=>'ALTER TABLE public.match_scores ADD COLUMN IF NOT EXISTS '+x+';');
export function verifyPhase383(catalog,candidate){
 const row=catalog.statements.get(path+':'+hash);
 if(!row||row.kind!=='opaque-do'||sha256(row.sql)!==hash)throw Error('Phase383 historical source mismatch');
 for(const ddl of extracts)if(!row.sql.includes(ddl)||!candidate.includes(ddl)||splitSql(ddl).length!==1)throw Error('Phase383 extract mismatch');
 return extracts.length;
}
