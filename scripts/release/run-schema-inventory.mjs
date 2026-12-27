import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { inventory, verifyLock } from './schema-source-inventory.mjs';

if(process.argv.length!==2)throw Error('No arguments accepted');
const root=fileURLToPath(new URL('../../',import.meta.url));
const report=inventory(root);
verifyLock(report.lock,JSON.parse(readFileSync(join(root,'docs/schema18-source-lock.json'),'utf8')));
const out=join(root,'quality-results/full');
mkdirSync(out,{recursive:true});
writeFileSync(join(out,'schema-source-inventory.json'),JSON.stringify(report,null,2)+'\n');
console.log('SCHEMA_SOURCE_INVENTORY_PASSED:',JSON.stringify(report.summary));
