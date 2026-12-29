import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {sha256} from '../release/candidate-sql-inventory.mjs';
import {splitSql} from './source-catalog.mjs';
const manifest=JSON.parse(readFileSync(new URL('./phase385-structure.json',import.meta.url),'utf8'));
export function verifyPhase385(root,candidate){
 let count=0;
 for(const item of manifest){
  const source=readFileSync(join(root,item.path),'utf8');
  if(sha256(source)!==item.sha256)throw Error('Phase385 source changed: '+item.path);
  for(const ddl of item.statements){
   if(!source.includes(ddl)||!candidate.includes(ddl)||splitSql(ddl).length!==1||! /^CREATE TABLE IF NOT EXISTS public\.(federation_ranking_points_history|club_medal_leaderboard)\s*\(/i.test(ddl))throw Error("Phase385 extract mismatch");
   count++;
  }
 }
 return count;
}
