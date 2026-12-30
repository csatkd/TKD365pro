import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {isDeepStrictEqual} from 'node:util';
const revision=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const read=(dir,file)=>JSON.parse(readFileSync('quality-results/'+dir+'/'+file,'utf8'));
const demand=(ok,why)=>{if(!ok)throw Error('G45 NO-GO: '+why);};
const [result,ledger,race]=['phase393a-g45-functional.json','phase393a-g45-contract-ledger.json','phase393a-g45-concurrency.json'].map(file=>{
 const a=read('business',file),b=read('full',file);
 demand(a.revision===revision&&isDeepStrictEqual(a,b),'report divergence: '+file);return a;
});
demand(['G40_QUICK_RESULT','G40_BUSINESS_RESULT','G40_FULL_RESULT'].every(k=>process.env[k]==='success'),'upstream failure');
for(const k of ['financialJournal','counterEntries','periodClosure','financialScope','badgePrivacy','federalTemplates','rpcContract','syntheticRollback'])demand(result[k]==='passed',k);
demand(race.productionAccess===0&&race.publication==='blocked'&&race.exactReplay==='passed'&&race.changedReplay==='passed'&&race.closureSerialization==='passed','concurrency');
demand(result.productionAccess===0&&result.publication==='blocked'&&result.externalAttestation==='not-provided'&&result.runtimeCompatibility==='not-qualified','scope');
demand(result.tableCount===result.rlsTables&&result.reconciledHistorical.length===5&&ledger.critical.remaining===0&&ledger.critical.newlyVisibleColumns===0&&isDeepStrictEqual(result.current,ledger.current),'schema');
console.log(JSON.stringify({revision,scope:'automated-isolated-reception-only',agreement:'business/full',publication:'blocked',externalAttestation:'not-provided',runtimeCompatibility:'not-qualified',current:ledger.current,rlsTables:result.rlsTables,resolvedObjects:ledger.resolvedObjects,resolvedOriginalColumns:ledger.resolvedOriginalColumns,reconciledHistorical:result.reconciledHistorical,concurrency:'passed'},null,2));
