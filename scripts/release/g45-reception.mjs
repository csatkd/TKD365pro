import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {isDeepStrictEqual} from 'node:util';
const revision=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const read=(dir,file)=>JSON.parse(readFileSync('quality-results/'+dir+'/'+file,'utf8'));
const demand=(ok,why)=>{if(!ok)throw Error('G45 NO-GO: '+why);};
const files=['phase393a-g45-functional.json','phase393a-g45-contract-ledger.json','phase393a-g45-concurrency.json','phase393a-g45-operation-races.json','phase393a-g45-multiclub-concurrency.json','phase393a-g45-period-close-race.json'];
const reports=files.map(file=>{
 const business=read('business',file),full=read('full',file);
 demand(business.revision===revision&&full.revision===revision,'stale SHA: '+file);
 const stable=x=>{
  const copy=structuredClone(x);
  if(file==='phase393a-g45-period-close-race.json'){
   delete copy.acceptedPosts;
   delete copy.rejectedAfterClose;
   delete copy.transactionAuditRows;
  }
  return copy;
 };
 demand(isDeepStrictEqual(stable(business),stable(full)),'report divergence: '+file);
 if(file==='phase393a-g45-period-close-race.json'){
  demand([business,full].every(x=>Number.isInteger(x.acceptedPosts)&&Number.isInteger(x.rejectedAfterClose)&&x.acceptedPosts>=0&&x.rejectedAfterClose>=0&&x.acceptedPosts+x.rejectedAfterClose===5&&x.transactionAuditRows===x.acceptedPosts+1),'period-close race counts');
 }
 return business;
});
const [result,ledger,race,operations,multiclub,periodClose]=reports;
demand(['G40_QUICK_RESULT','G40_BUSINESS_RESULT','G40_FULL_RESULT'].every(k=>process.env[k]==='success'),'upstream workflow failure');
demand(process.env.G45_BROWSER_RESULT==='success','G45 browser contract suite did not pass');
for(const k of ['financialJournal','counterEntries','periodClosure','financialScope','badgePrivacy','federalTemplates','rpcContract','syntheticRollback'])demand(result[k]==='passed',k);
demand(race.productionAccess===0&&race.publication==='blocked'&&race.exactReplay==='passed'&&race.changedReplay==='passed'&&race.closureSerialization==='passed'&&race.clubLockIsolation==='passed'&&race.interruptedSessionLockRelease==='passed'&&race.boundedLoad==='passed'&&race.boundedLoadSessions===8,'concurrency');
demand(operations.productionAccess===0&&operations.publication==='blocked'&&operations.concurrentReversal==='passed'&&operations.reversalEffects===1&&operations.reversalNetAmount===0&&operations.concurrentArchiveReplay==='passed'&&operations.archiveAuditRows===2,'operation races');
demand(multiclub.productionAccess===0&&multiclub.publication==='blocked'&&multiclub.clubs===2&&multiclub.actors===2&&multiclub.concurrentBookings===8&&multiclub.clubAIncome===40&&multiclub.clubBIncome===80&&multiclub.clubAJournalRows===4&&multiclub.clubBJournalRows===4&&multiclub.crossClubRead==='denied'&&multiclub.crossClubWrite==='denied','multi-club isolation');
demand(periodClose.productionAccess===0&&periodClose.publication==='blocked'&&periodClose.competingPostSessions===5&&periodClose.snapshotConcordance==='passed'&&periodClose.periodAuditRows===1&&periodClose.postClosureWrite==='denied','period-close race');
demand(result.productionAccess===0&&result.publication==='blocked'&&result.externalAttestation==='not-provided'&&result.runtimeCompatibility==='not-qualified','scope');
demand(result.tableCount===result.rlsTables&&result.reconciledHistorical.length===5&&ledger.critical.remaining===0&&ledger.critical.newlyVisibleColumns===0&&isDeepStrictEqual(result.current,ledger.current),'schema');
console.log(JSON.stringify({revision,scope:'automated-isolated-reception-only',agreement:'business/full',publication:'blocked',externalAttestation:'not-provided',runtimeCompatibility:'not-qualified',current:ledger.current,rlsTables:result.rlsTables,resolvedObjects:ledger.resolvedObjects,resolvedOriginalColumns:ledger.resolvedOriginalColumns,reconciledHistorical:result.reconciledHistorical,concurrency:'passed',operationRaces:'passed',multiClubIsolation:'passed',periodCloseRace:'passed',browserContracts:'passed'},null,2));
