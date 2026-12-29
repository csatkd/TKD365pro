// Explicitly opt in to a LOCAL clamd test. No files from disk, no Supabase,
// no external service, no real athlete records, no sample execution.
import { scanWithClamd, scannerEndpoint } from '../../artifacts/api-server/src/legacy/routes/documents/access/clamd.ts';

if(process.argv.length!==3||process.argv[2]!=='--synthetic-local-clamd'){
  console.error('Use --synthetic-local-clamd only against a dedicated local rehearsal daemon.');
  process.exit(1);
}
const endpoint=scannerEndpoint(process.env);
if(!endpoint){console.error('Local scanner not configured. NO-GO.');process.exit(1);}
const benign=Buffer.from('%PDF-1.4\n% TKD365 synthetic harmless control\n%%EOF\n');
// EICAR standard harmless signature, assembled in memory, never written or executed.
const signature=Buffer.from(['X5O!P%@AP[4','\\PZX54(P^)7CC)7}$','EICAR-STANDARD-ANTIVIRUS-','TEST-FILE!$H+H*'].join(''),'ascii');
if(signature.length!==68)throw Error('Incorrect synthetic signature');
const clean=await scanWithClamd(benign,endpoint);
const detected=await scanWithClamd(signature,endpoint);
signature.fill(0);
if(clean!=='clean'||detected!=='infected'){
  console.error('CLAMD_REHEARSAL_FAILED: clean / detection criteria not met. NO-GO.');
  process.exit(1);
}
console.log('CLAMD_REHEARSAL_PASSED: harmless control accepted; standard test signature detected; no actual document.');
