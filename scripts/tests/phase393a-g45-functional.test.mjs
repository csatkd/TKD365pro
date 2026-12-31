import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {g45Sources,buildG45} from '../schema/phase393a-g45-structure.mjs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const page=read('artifacts/tkd365pro/src/app/club-finance/page.tsx');
const finance=read('scripts/schema/phase393a-g45-finance-candidate.sql');
const club=read('scripts/schema/phase393a-g45-club-candidate.sql');
test('finance loads authoritative scope, explicit club and year, no direct transaction mutations',()=>{
 assert.match(page,/rpc\('g45_finance_clubs'\)/);
 assert.match(page,/from\('club_transactions'\)\.select\('\*'\)\.eq\('club_id', clubId\)\.eq\('year', selectedYear\)/);
 assert.match(page,/from\('club_budgets'\)\.select\('\*'\)\.eq\('club_id', clubId\)/);
 assert.doesNotMatch(page,/from\('club_transactions'\)\.(insert|update|delete)/);
 assert.doesNotMatch(page,/from\('club_budgets'\)\.delete/);
});
test('finance fail closed on scope changes, offline, stale data or mismatched response',()=>{
 assert.match(page,/profile\?\.isActive && !profile\.isIndependentOrganizer/);
 assert.match(page,/profile\?\.role === 'club'/);
 assert.match(page,/activeKey\.current !== dataKey/);
 assert.match(page,/tx\.some\(t => t\.club_id !== clubId\)/);
 assert.match(page,/navigator\.onLine/);
 assert.match(page,/useUnsavedWork\('club-finance-operation'/);
 assert.match(page,/Aucune écriture financière n’est mise en file hors ligne/);
 assert.doesNotMatch(page,/localStorage|sessionStorage|indexedDB/);
});
test('pending booking is narrowed before actor and club dereference',()=>{
 assert.match(page,/if \(unresolved && unresolved\.actor === user\.id && unresolved\.club === clubId/);
 assert.doesNotMatch(page,/if \(unresolved\?\.actor === user\.id && unresolved\.club === clubId/);
});
test('booking uses stable operation ID, verifies reply, and exact replay is server guarded',()=>{
 assert.match(page,/p_id: id, p_club: clubId/);
 assert.match(page,/data !== id/);
 assert.match(page,/unresolvedBooking\.current = \{ actor: user.id, club: clubId, id \}/);
 assert.match(finance,/Operation identifier conflict/);
 assert.match(finance,/IS NOT DISTINCT FROM \(p_date,p_type,p_category/);
 assert.match(finance,/pg_advisory_xact_lock/);
});
test('closure, journal, counter-entry and role boundary are fail-closed',()=>{
 assert.match(finance,/reversal_of uuid UNIQUE/);
 assert.match(finance,/Posted financial record immutable/);
 assert.match(finance,/Accounting period is closed/);
 assert.match(finance,/Pending transactions/);
 assert.match(finance,/sha256\(convert_to/);
 assert.match(finance,/g45_journal_immutable/);
 assert.match(finance,/p\.role::text='club'/);
 assert.match(finance,/REVOKE ALL ON public\.club_transactions FROM authenticated/);
});
test('badge and federation templates use database authority; historic permissive SQL not replayed',()=>{
 assert.match(club,/WHERE x\.club_id=c AND x\.qr_token=p_qr_token::uuid/);
 assert.match(club,/CASE WHEN decision='granted' THEN m\.full_name END/);
 assert.match(club,/Unique federation authority required/);
 assert.match(club,/g45_template_authority\(federation_id\)/);
 assert.doesNotMatch(club,/USING\s*\(true\)/i);
 assert.equal(g45Sources.length,4);
 for(const [, , pin] of g45Sources)assert.match(pin,/^[a-f0-9]{64}$/);
 assert.throws(()=>buildG45({statements:new Map()}),/source mismatch/);
});

test('G45.03: every finance RPC checks the requested club before reading or mutating',()=>{
 for(const fn of ['g45_finance_book','g45_finance_reverse','g45_finance_archive_budget','g45_finance_close']){
  const start=finance.indexOf('CREATE FUNCTION public.'+fn+'(');
  assert.notEqual(start,-1,fn+' exists');
  const next=finance.indexOf('CREATE FUNCTION public.',start+1);
  const body=finance.slice(start,next<0?finance.length:next);
  assert.match(body,/g45_finance_write\(p_club\)/,fn+' requires actor-club authority');
 }
 assert.match(finance,/WHERE id=p_id AND club_id=p_club/);
 assert.match(finance,/WHERE club_id=p_club AND year=p_year AND month=p_month/);
});
test('G45.03: cross-club updates and direct transaction writes are denied at the database boundary',()=>{
 assert.match(finance,/USING\(tkd23_private\.g45_finance_write\(club_id\) AND archived_at IS NULL\) WITH CHECK\(tkd23_private\.g45_finance_write\(club_id\) AND archived_at IS NULL\)/);
 assert.match(finance,/REVOKE ALL ON public\.club_transactions FROM authenticated/);
 assert.match(finance,/CREATE POLICY g45_transaction_read ON public\.club_transactions FOR SELECT TO authenticated USING\(tkd23_private\.g44_finance_scope\(club_id\)\)/);
 assert.match(finance,/NEW\.club_id IS DISTINCT FROM OLD\.club_id/);
 assert.match(finance,/NEW\.created_by IS DISTINCT FROM OLD\.created_by/);
});
test('G45.03: league and federation scope remains read-only in the finance client',()=>{
 assert.match(page,/const canWrite = !!clubId && profile\?\.role === 'club'/);
 assert.match(page,/const allowed = profile\?\.role === 'club' \? clubs\.filter\(\(c: ClubScope\) => c\.club_id === profile\.clubId\) : clubs/);
 assert.match(page,/c\.can_write/);
 assert.match(page,/\.eq\('club_id', clubId\)/);
});

test('G45.04: PostgreSQL multi-club probes cover foreign budget, period and closure access',()=>{
 const probes=read('scripts/schema/phase393a-g45-probes.sql');
 assert.match(probes,/G45\.04 club B finance isolation/);
 assert.match(probes,/G45\.04 foreign close/);
 assert.match(probes,/G45\.04 foreign budget insert/);
 assert.match(probes,/g45_finance_periods\(c1,2025\)/);
});

test('G45.05: PostgreSQL probes enforce immutable budget ownership and creator',()=>{
 const probes=read('scripts/schema/phase393a-g45-probes.sql');
 assert.match(probes,/G45 budget club reassignment/);
 assert.match(probes,/G45 budget creator reassignment/);
 assert.match(probes,/G45 budget identity mutated/);
});
test('G45.05: league and federation scopes are exact, read-only and isolated',()=>{
 const probes=read('scripts/schema/phase393a-g45-probes.sql');
 assert.match(probes,/club_id NOT IN\(c1,c2\)/);
 assert.match(probes,/club_id NOT IN\(c1,c2,c3\)/);
 assert.match(probes,/G45 league close/);
 assert.match(probes,/G45 federation write/);
 assert.match(probes,/G45 foreign federation own scope/);
 assert.match(probes,/club_id=c4 AND NOT can_write/);
});
test('G45.05: federal template insertion restores the authorized federation identity',()=>{
 const probes=read('scripts/schema/phase393a-g45-probes.sql');
 const foreignScope=probes.indexOf("G45 foreign federation own scope");
 const templateInsert=probes.indexOf("INSERT INTO public.event_templates(name,discipline)");
 assert.ok(foreignScope>=0 && templateInsert>foreignScope);
 assert.match(probes.slice(foreignScope,templateInsert),/PERFORM set_config\('fixture\.uid',a\[4\]::text,true\);/);
});

test('G45.06: failed caller transaction rolls back both finance row and audit evidence',()=>{
 const probes=read('scripts/schema/phase393a-g45-probes.sql');
 assert.match(probes,/G45 rollback sentinel/);
 assert.match(probes,/G45 transaction and audit were not rolled back atomically/);
 assert.match(probes,/phase393a_g45_finance_journal/);
 assert.match(probes,/EXECUTE 'RESET ROLE'/);
 assert.match(probes,/count\(\*\) INTO audit_before/);
 assert.match(probes,/EXECUTE 'SET LOCAL ROLE authenticated'/);
});
test('G45.06: finance mutations serialize by club and audit through transactional triggers',()=>{
 assert.match(finance,/pg_advisory_xact_lock/);
 for(const fn of ['g45_finance_book','g45_finance_reverse','g45_finance_archive_budget','g45_finance_close']){
  const start=finance.indexOf('CREATE FUNCTION public.'+fn+'(');
  assert.notEqual(start,-1,fn+' exists');
  const next=finance.indexOf('CREATE FUNCTION public.',start+1);
  const body=finance.slice(start,next<0?finance.length:next);
  assert.match(body,/g45_finance_lock\(p_club\)/,fn+' serializes club writes');
 }
 assert.match(finance,/CREATE TRIGGER g45_transaction_audit AFTER INSERT OR UPDATE ON public\.club_transactions/);
 assert.match(finance,/CREATE TRIGGER g45_budget_audit AFTER INSERT OR UPDATE ON public\.club_budgets/);
 assert.match(finance,/CREATE TRIGGER g45_period_audit AFTER INSERT ON public\.phase393a_g45_finance_periods/);
 assert.match(finance,/CREATE TRIGGER g45_journal_immutable BEFORE UPDATE OR DELETE ON public\.phase393a_g45_finance_journal/);
});





test('G45.11: compiled browser fixtures cover club budget retry and scoped finance mutation RPCs',()=>{
 const browser=read('scripts/tests/quality-browser.test.mjs');
 assert.match(browser,/G45 club budget creation binds the club and creator/);
 assert.match(browser,/G45 club finance maps reversal, budget archive and month close/);
 assert.match(browser,/attempts\[0\]\.club_id,financeClub/);
 assert.match(browser,/g45_finance_archive_budget/);
 assert.match(browser,/g45_finance_close/);
});
test('G45.10: concurrent period closure reconciles only committed postings and audit evidence',()=>{
 const runner=read('scripts/schema/run-business-rehearsal.mjs');
 assert.match(runner,/phase393a-g45-period-close-race/);
 assert.match(runner,/g45_finance_close/);
 assert.match(runner,/G45 period close snapshot or post-closure guard mismatch/);
 assert.match(runner,/snapshotConcordance:'passed'/);
 assert.match(runner,/postClosureWrite:'denied'/);
});
test('G45.09: independent club actors book concurrently with reconciled totals and journals',()=>{
 const runner=read('scripts/schema/run-business-rehearsal.mjs');
 assert.match(runner,/phase393a-g45-multiclub-load/);
 assert.match(runner,/g45SessionFor/);
 assert.match(runner,/g45BookFor/);
 assert.match(runner,/concurrent multi-club totals or audit mismatch/);
 assert.match(runner,/concurrentBookings:8/);
});
test('G45.09: concurrent finance reads and writes cannot cross club boundaries',()=>{
 const runner=read('scripts/schema/run-business-rehearsal.mjs');
 assert.match(runner,/g45CrossReadA/);
 assert.match(runner,/g45CrossReadB/);
 assert.match(runner,/g45CrossWrite/);
 assert.match(runner,/crossClubRead:'denied'/);
 assert.match(runner,/crossClubWrite:'denied'/);
 assert.match(runner,/Finance scope denied/);
});
test('G45.08: simultaneous reversals are idempotent and produce one balanced correction',()=>{
 const runner=read('scripts/schema/run-business-rehearsal.mjs');
 assert.match(runner,/phase393a-g45-operation-races/);
 assert.match(runner,/g45_finance_reverse/);
 assert.match(runner,/G45 concurrent reversal idempotency failed/);
 assert.match(runner,/reversalEffects:1/);
 assert.match(runner,/reversalNetAmount:0/);
 assert.match(runner,/g45LastOutput/);
});
test('G45.08: simultaneous budget archives replay once and retain two audit events',()=>{
 const runner=read('scripts/schema/run-business-rehearsal.mjs');
 assert.match(runner,/g45_finance_archive_budget/);
 assert.match(runner,/G45 concurrent budget archive replay failed/);
 assert.match(runner,/archiveAuditRows:2/);
 assert.ok(runner.includes("g45BudgetId=query"));
 assert.ok(runner.includes("set_config('fixture.uid'"));
 assert.ok(runner.includes("gset"));
 assert.match(runner,/concurrentArchiveReplay:'passed'/);
 assert.match(runner,/g45LastOutput/);
});
test('G45.07: disposable PostgreSQL rehearsal runs independent sessions for finance races',()=>{
 const runner=read('scripts/schema/run-business-rehearsal.mjs');
 assert.match(runner,/stage='phase393a-g45-concurrency'/);
 assert.match(runner,/const g45Session=sql=>concurrentSql\(/);
 assert.match(runner,/Promise\.all\(\[g45Book\(g45ReplayId/);
 assert.match(runner,/G45 concurrent exact replay failed/);
 assert.match(runner,/G45 concurrent conflict failed/);
 assert.match(runner,/G45 concurrent closure inconsistent/);
 assert.match(runner,/phase393a-g45-concurrency\.json/);
 assert.match(runner,/sessionsPerRace:2/);
});

test('G45.07.02: finance locks are isolated per club and released after abrupt session loss',()=>{
 const runner=read('scripts/schema/run-business-rehearsal.mjs');
 assert.match(runner,/phase393a-g45-lock-isolation/);
 assert.match(runner,/lockIsolation!=='false:true'/);
 assert.match(runner,/phase393a-g45-interrupted-lock/);
 assert.match(runner,/kill\('SIGKILL'\)/);
 assert.match(runner,/lock not released after abrupt session loss/);
 assert.match(runner,/attempt<50/);
 assert.match(runner,/g45Released/);
});
test('G45.07.02: bounded eight-session load reconciles transactions and audit rows',()=>{
 const runner=read('scripts/schema/run-business-rehearsal.mjs');
 assert.match(runner,/phase393a-g45-bounded-load/);
 assert.match(runner,/length:8/);
 assert.match(runner,/boundedLoadSessions:8/);
 assert.match(runner,/finance load inconsistent/);
 assert.match(runner,/coalesce\(sum\(amount\),0\)=8/);
 assert.match(runner,/clubLockIsolation:'passed'/);
 assert.match(runner,/interruptedSessionLockRelease:'passed'/);
});
test('G45.07: concurrency proof stays synthetic, disposable and publication-blocked',()=>{
 const runner=read('scripts/schema/run-business-rehearsal.mjs');
 const start=runner.indexOf("stage='phase393a-g45-concurrency'");
 const end=runner.indexOf("stage='phase393a-g29-concurrency'",start);
 assert.ok(start>=0 && end>start);
 const section=runner.slice(start,end);
 assert.match(section,/g45-race@synthetic\.invalid/);
 assert.match(section,/productionAccess:0/);
 assert.match(section,/publication:'blocked'/);
 assert.match(section,/g45_finance_close/);
});


test('G45.12: final reception requires exact-SHA business/full agreement for every finance proof',()=>{
 const reception=read('scripts/release/g45-reception.mjs');
 for(const file of ['phase393a-g45-functional.json','phase393a-g45-contract-ledger.json','phase393a-g45-concurrency.json','phase393a-g45-operation-races.json','phase393a-g45-multiclub-concurrency.json','phase393a-g45-period-close-race.json']){
  assert.ok(reception.includes(file), 'missing reception proof '+file);
 }
 assert.match(reception,/business\.revision===revision&&full\.revision===revision/);
 assert.ok(reception.includes('isDeepStrictEqual(stable(business),stable(full))'));
 assert.match(reception,/acceptedPosts/);
 assert.match(reception,/rejectedAfterClose/);
 assert.ok(reception.includes('delete copy.acceptedPosts'));
 assert.ok(reception.includes('delete copy.transactionAuditRows'));
 assert.match(reception,/G45_BROWSER_RESULT==='success'/);
});
test('G45.12: final reception gates bounded concurrency, reversal, archive, multi-club and period close',()=>{
 const reception=read('scripts/release/g45-reception.mjs');
 for(const key of ['clubLockIsolation','interruptedSessionLockRelease','boundedLoad','concurrentReversal','concurrentArchiveReplay','crossClubRead','crossClubWrite','snapshotConcordance','postClosureWrite']){
  assert.ok(reception.includes(key),'missing G45 reception assertion '+key);
 }
 assert.match(reception,/publication==='blocked'/);
 assert.match(reception,/externalAttestation/);
 assert.match(reception,/runtimeCompatibility/);
});
