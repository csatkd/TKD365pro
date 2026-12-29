import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {sha256} from '../release/candidate-sql-inventory.mjs';
import {splitSql} from './source-catalog.mjs';
const manifest=JSON.parse(readFileSync(new URL('./phase384-structure.json',import.meta.url),'utf8'));
export function verifyPhase384(root,candidate){
 let count=0;
 for(const item of manifest){
  const source=readFileSync(join(root,item.path),'utf8');
  if(sha256(source)!==item.sha256)throw Error('Phase384 source changed: '+item.path);
  for(const ddl of item.statements){
   if(!source.includes(ddl)||!candidate.includes(ddl)||splitSql(ddl).length!==1||! /^(CREATE TABLE (IF NOT EXISTS )?public\.(bracket_matches|competition_protests|bracket_rollback_log|formal_appeal_timeline_events|leaderboard_publish_log|bracket_advancement_log)\s*\(|ALTER TABLE public\.bracket_matches\s+ADD COLUMN IF NOT EXISTS bout_id\b|ALTER TABLE public\.competition_protests\s+ADD (COLUMN|CONSTRAINT competition_protests_status_check)\b)/i.test(ddl))throw Error('Phase384 extract mismatch');
   count++;
  }
 }
 return count;
}
