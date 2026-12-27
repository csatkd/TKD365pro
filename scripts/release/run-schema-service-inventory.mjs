import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { inventoryConsumers, SOURCE_ROOTS } from './schema-consumer-inventory.mjs';
import { inventoryServices } from './schema-service-inventory.mjs';
if(process.argv.length!==2)throw Error('No arguments accepted');
const root=fileURLToPath(new URL('../../',import.meta.url));
const result=spawnSync('git',['ls-files','-z','--',...SOURCE_ROOTS],{
  cwd:root,encoding:'utf8',timeout:15000,maxBuffer:8*1024*1024,
  env:{PATH:process.env.PATH??'/usr/bin:/bin',LANG:'C',LC_ALL:'C',GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null'},
});
if(result.error||result.status!==0)throw Error('Cannot enumerate tracked source files');
const consumers=inventoryConsumers(root,result.stdout.split('\0').filter(Boolean));
const report=inventoryServices(root,consumers);
const out=join(root,'quality-results/full');mkdirSync(out,{recursive:true});
writeFileSync(join(out,'schema-service-inventory.json'),JSON.stringify(report,null,2)+'\n');
console.log('SCHEMA_SERVICE_INVENTORY_PASSED:',JSON.stringify(report.summary));
