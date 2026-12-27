import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { inventoryConsumers, SOURCE_ROOTS } from './schema-consumer-inventory.mjs';

if(process.argv.length!==2)throw Error('No arguments accepted');
const root=fileURLToPath(new URL('../../',import.meta.url));
// Files must be tracked in the tested Git checkout; never traverse real data,
// ignored files or arbitrary paths supplied through environment variables.
const result=spawnSync('git',['ls-files','-z','--',...SOURCE_ROOTS],{
  cwd:root,encoding:'utf8',timeout:15000,maxBuffer:8*1024*1024,
  env:{PATH:process.env.PATH??'/usr/bin:/bin',LANG:'C',LC_ALL:'C',GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null'},
});
if(result.error||result.status!==0)throw Error('Cannot enumerate tracked source files');
const report=inventoryConsumers(root,result.stdout.split('\0').filter(Boolean));
const out=join(root,'quality-results/full');mkdirSync(out,{recursive:true});
writeFileSync(join(out,'schema-consumer-inventory.json'),JSON.stringify(report,null,2)+'\n');
console.log('SCHEMA_CONSUMER_INVENTORY_PASSED:',JSON.stringify(report.summary));
