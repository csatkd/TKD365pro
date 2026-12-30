import {readFileSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
const read=(dir,file)=>JSON.parse(readFileSync('quality-results/'+dir+'/'+file,'utf8'));
const requireProof=(ok,message)=>{if(!ok)throw Error('G44 NO-GO: '+message);};
const names=['phase393a-g44-functional.json','phase393a-g44-contract-ledger.json'];
const [functional,ledger]=names.map(file=>{
 const a=read('business',file),b=read('full',file);
 requireProof(isDeepStrictEqual(a,b),'business/full divergence: '+file);
 requireProof(a.revision===process.env.GITHUB_SHA,'revision mismatch: '+file);
 return a;
});
requireProof(['G40_QUICK_RESULT','G40_BUSINESS_RESULT','G40_FULL_RESULT'].every(k=>process.env[k]==='success'),'upstream job not successful');
for(const k of ['financeIsolation','licenseWorkflowAndGateway','directPassportAndIssuanceDenied','gradeGatewayAndPrivacy','syntheticRollback'])requireProof(functional[k]==='passed',k);
requireProof(functional.productionAccess===0&&functional.publication==='blocked'&&functional.externalAttestation==='not-provided'&&functional.runtimeCompatibility==='not-qualified','scope mismatch');
requireProof(functional.tableCount===functional.rlsTables&&ledger.resolvedObjects===3&&ledger.resolvedOriginalColumns===2&&ledger.critical.remaining===0&&ledger.critical.newlyVisibleColumns===0&&isDeepStrictEqual(functional.current,ledger.current),'contract or RLS mismatch');
console.log(JSON.stringify({revision:functional.revision,scope:'automated-isolated-reception-only',agreement:'business/full',publication:'blocked',externalAttestation:'not-provided',runtimeCompatibility:'not-qualified',current:ledger.current,rlsTables:functional.rlsTables,resolvedObjects:ledger.resolvedObjects,resolvedOriginalColumns:ledger.resolvedOriginalColumns},null,2));
