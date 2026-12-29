import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {sha256} from '../release/candidate-sql-inventory.mjs';
import {splitSql} from './source-catalog.mjs';
const manifest=JSON.parse(readFileSync(new URL('./phase386-structure.json',import.meta.url),'utf8'));
export function verifyPhase386(root,candidate){
 let count=0;
 for(const item of manifest){
  const source=readFileSync(join(root,item.path),'utf8');
  if(sha256(source)!==item.sha256)throw Error('Phase386 source changed: '+item.path);
  for(const ddl of item.statements){
   if(!source.includes(ddl)||!candidate.includes(ddl)||splitSql(ddl).length!==1||! /^(ALTER TABLE public\.(competition_categories|competition_workflow_states|federation_ranking_points_history|athlete_federal_rankings)|CREATE UNIQUE INDEX IF NOT EXISTS uq_federal_ranking_key)\s/i.test(ddl))throw Error("Phase386 extract mismatch");
   count++;
  }
 }
 return count;
}
