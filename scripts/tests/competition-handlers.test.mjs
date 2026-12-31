import assert from "node:assert/strict";
import { test } from "node:test";

let client;
// Factory seam instead of `mock.module` (unsupported by the tsx loader on Node 20).
const { setSupabaseClientFactory } = await import("../../artifacts/api-server/src/legacy/supabaseServer.ts");
setSupabaseClientFactory(async () => client);
const { POST: federal } = await import("../../artifacts/api-server/src/legacy/routes/competition/compute-federal-rankings/route.ts");
const { POST: transition } = await import("../../artifacts/api-server/src/legacy/routes/competition/workflow-transition/route.ts");

function fixture(phase) {
  const state = {
    id: "workflow-state",
    competition_id: "00000000-0000-4000-8000-000000000001",
    phase,
    completed_steps: [],
    last_transition_at: "before-transition",
    last_transition_by: "previous-user",
    notes: "previous note",
    federal_ranking_snapshotted: false,
  };
  const tables = {
    competition_workflow_states: state,
    user_profiles: { role: "federation" },
    competitions: { name: "Test" },
    director_results_approvals: { approval_status: "signed", signature_hash: "test" },
    competition_categories: [{ category_name: "A", name: "A", comp_type: "Kyorugi", is_active: true }],
    competition_final_results: [{ category_name: "A", event_type: "Kyorugi", final_rank: 1, medal: "gold" }],
    kyorugi_final_results: [{ category_name: "A", final_rank: 1, medal: "gold" }],
    athlete_federal_rankings: [],
  };
  const calls = [];
  client = {
    auth: { getUser: async () => ({ data: { user: { id: "staff" } } }) },
    failure: null,
    compensationFailure: false,
    async rpc(name, args) {
      calls.push(name);
      if (name === 'phase386_rank') {
        if (client.failure) return { error: { code: client.failure, message: 'private simulation' } };
        if (client.malformed) return { data: { status: 'applied' } };
        const skipped = state.federal_ranking_snapshotted;
        state.federal_ranking_snapshotted = true;
        return { data: { status: 'applied', competition_id: args.p_competition, skipped,
          rows_snapshotted: 2, athletes_ranked: 2, top_rankings: [] } };
      }
      if (name === 'phase383_publication_ready') return name === client.failure ? { error: { message: 'simulation' } } : { data: client.publicationReady ?? true };
      return name === client.failure ? { error: { message: "simulation" } } : { data: 1 };
    },
    from(table) {
      let operation = "read", payload;
      const filters = [];
      return {
        select() { return this; },
        eq(column, value) {
          if (table === "competition_workflow_states") {
            filters.push(row => row[column] === value);
          }
          return this;
        },
        ilike() { return this; },
        order() { return this; },
        not() { return this; },
        contains() { return this; }, limit() { return this; }, maybeSingle() { return this; },
        insert(value) { operation = "insert"; payload = value; return this; },
        update(value) { operation = "update"; payload = value; return this; },
        then(resolve) {
          const key = `${operation}:${table}`;
          calls.push(key);
          if (client.failure === `throw:${key}`) throw new Error("simulated thrown insert failure");
          if (client.failure === key) return resolve({ error: { message: "simulation" } });
          let stateMatches = true;
          if (operation === "update" && table === "competition_workflow_states") {
            if (client.compensationFailure && payload?.last_transition_at === "before-transition") {
              return resolve({ error: { message: "compensation simulation" } });
            }
            stateMatches = filters.every(filter => filter(state));
            if (stateMatches) Object.assign(state, payload);
          }
          resolve({
            data: operation === "update" && table === "competition_workflow_states"
              ? (stateMatches ? [{ id: state.id }] : [])
              : table === "competition_workflow_states"
                ? structuredClone(state)
                : tables[table],
            count: table === "competition_archive_snapshots" ? 0 : 1,
          });
        },
      };
    },
  };
  return { state, calls, tables };
}

const request = (body = {}) => ({ json: async () => ({ competition_id: "00000000-0000-4000-8000-000000000001", ...body }) });

test("workflow rejects malformed UUID and unknown fields before authentication", async () => {
  const response = await transition({ json: async () => ({ competition_id: "not-a-uuid", target_phase: "open", extra: true }) });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /champs inconnus/i);
});

test("workflow rejects oversized notes and ambiguous phase aliases", async () => {
  const tooLong = await transition(request({ target_phase: "open", notes: "x".repeat(2001) }));
  assert.equal(tooLong.status, 400);
  const bothAliases = await transition(request({ target_phase: "open", target_step: "enrollment" }));
  assert.equal(bothAliases.status, 400);
});

test("a non-staff role cannot advance the competition workflow", async () => {
  const { state, calls, tables } = fixture("draft");
  tables.user_profiles.role = "club";
  const response = await transition(request({ target_phase: "open" }));
  assert.equal(response.status, 403);
  assert.equal(state.phase, "draft");
  assert.ok(calls.every(call => call.startsWith("read:")));
});

test("publication fails closed when approved Kyorugi registrations have no proven result link", async () => {
  const { state, calls, tables } = fixture("results");
  tables.competition_workflow_audit_log = {
    metadata: { action: "compute_club_rankings", clubs_count: 1 },
    transitioned_at: "2026-12-31T00:00:00.000Z",
  };
  tables.club_medal_leaderboard = [{
    club_name: "CSA Synthétique",
    rank_position: 1,
    gold_medals: 1,
    silver_medals: 0,
    bronze_medals: 0,
    total_points: 7,
  }];
  tables.athlete_competition_entries = [{
    id: "kyorugi-registration-1",
    competition_type: "kyorugi",
    admin_approval_status: "approved",
  }];
  const response = await transition(request({ target_phase: "published" }));
  assert.equal(response.status, 422);
  assert.equal(state.phase, "results");
  assert.equal(calls.includes("update:competition_final_results"), false);
});

test("official results remain untouched when the workflow-state write fails", async () => {
  const { state, calls, tables } = fixture("results");
  // This test must pass publication prerequisites so it reaches the simulated
  // workflow-state write failure instead of stopping at the G45.15 ranking gate.
  tables.competition_workflow_audit_log = {
    metadata: { action: "compute_club_rankings", clubs_count: 1 },
    transitioned_at: "2026-12-31T00:00:00.000Z",
  };
  tables.club_medal_leaderboard = [{
    club_name: "CSA Synthétique",
    rank_position: 1,
    gold_medals: 1,
    silver_medals: 0,
    bronze_medals: 0,
    total_points: 7,
  }];
  state.federal_ranking_snapshotted = true;
  tables.kyorugi_registrations = [{ id: "kyorugi-registration-1", competition_id: state.competition_id, registration_status: "approved" }];
  tables.kyorugi_final_results = [{ registration_id: "kyorugi-registration-1", competition_id: state.competition_id, category_name: "A", final_rank: 1, medal: "gold" }];
  client.failure = "update:competition_workflow_states";
  const response = await transition(request({
    target_phase: "published",
    notes: "Signature directeur vérifiée",
  }));
  assert.equal(response.status, 500);
  assert.equal(state.phase, "results");
  assert.equal(calls.includes("update:competition_final_results"), false);
  assert.equal(calls.includes("insert:competition_workflow_audit_log"), false);
});

test("a forced phase transition is rolled back when its audit insert fails", async () => {
  const { state, calls } = fixture("draft");
  client.failure = "insert:competition_workflow_audit_log";
  const response = await transition(request({
    target_phase: "closed",
    force: true,
    notes: "Emergency correction",
  }));

  const body = await response.json();
  assert.equal(response.status, 500);
  assert.equal(state.phase, "draft");
  assert.ok(calls.includes("insert:competition_workflow_audit_log"));
  assert.equal(body.audit_recorded, false);
  assert.equal(body.transition_applied, false);
  assert.deepEqual(body.recovery, { status: "rolled_back" });
});

test("a thrown audit insert also triggers the transition rollback", async () => {
  const { state } = fixture("draft");
  client.failure = "throw:insert:competition_workflow_audit_log";
  const response = await transition(request({
    target_phase: "closed",
    force: true,
    notes: "Emergency correction",
  }));

  assert.equal(response.status, 500);
  assert.equal(state.phase, "draft");
  assert.equal((await response.json()).transition_applied, false);
});

test("an unconfirmed rollback exposes the phase and recovery details", async () => {
  const { state } = fixture("draft");
  client.failure = "insert:competition_workflow_audit_log";
  client.compensationFailure = true;
  const response = await transition(request({
    target_phase: "closed",
    force: true,
    notes: "Emergency correction",
  }));

  assert.equal(response.status, 500);
  assert.equal(state.phase, "closed");
  const body = await response.json();
  assert.equal(body.audit_recorded, false);
  assert.equal(body.transition_applied, null);
  assert.equal(body.recovery.status, "manual_action_required");
  assert.equal(body.recovery.phase_state, "unknown");
  assert.equal(body.recovery.competition_id, "00000000-0000-4000-8000-000000000001");
  assert.equal(body.recovery.previous_phase, "draft");
  assert.equal(body.recovery.attempted_phase, "closed");
});

for (const [code,status] of [["42501",403],["40001",409],["22023",422],["XX000",500]]) {
  test(`federal RPC failure ${code} is atomic and retry is idempotent`, async () => {
    const {state,calls}=fixture("published");
    client.failure=code;
    const failed=await federal(request());
    assert.equal(failed.status,status);
    assert.ok(!(await failed.json()).error.includes("private simulation"));
    assert.equal(state.federal_ranking_snapshotted,false);
    client.failure=null;
    assert.equal((await federal(request())).status,200);
    assert.equal((await (await federal(request({force:true}))).json()).skipped,true);
    assert.deepEqual(calls,["phase386_rank","phase386_rank","phase386_rank"]);
  });
}
test("federal route rejects unknown and malformed fields and receipt",async()=>{
  const {calls}=fixture("published");
  assert.equal((await federal(request({force:"true"}))).status,400);
  assert.equal((await federal(request({points:1000}))).status,400);
  assert.deepEqual(calls,[]);
  client.malformed=true;
  assert.equal((await federal(request())).status,502);
});

for (const [phase, target, forced, status] of [
  ["results", "published", true, 400], ["published", "archived", true, 400],
  ["scoring", "published", false, 400], ["results", "archived", false, 400],
  ["results", "published", false, 422], ["published", "archived", false, 422],
]) {
  test(`${phase} → ${target}: reject ${forced ? "force" : status === 400 ? "phase skip" : "missing prerequisite"}`, async () => {
    const { state, calls, tables } = fixture(phase);
    state.federal_ranking_snapshotted = true;
    if (status === 422 && target === "archived") {
      tables.kyorugi_registrations = [{ id: "kyorugi-registration-1", registration_status: "approved" }];
      tables.kyorugi_final_results = [{ registration_id: "kyorugi-registration-1", category_name: "A", final_rank: 1, medal: "gold", published_at: "2026-12-31T00:00:00.000Z" }];
    }
    if (status === 422 && target === "published") tables.director_results_approvals.signature_hash = "";
    const response = await transition(request({ target_phase: target, force: forced, notes: "test" }));
    assert.equal(response.status, status);
    if (status === 422 && target === "archived") {
      const { prerequisite_checks } = await response.json();
      assert.deepEqual(prerequisite_checks.filter(c => !c.passed).map(c => c.key), ["club_rankings_ready", "archive_snapshot_ready"]);
    }
    assert.equal(state.phase, phase);
    assert.ok(calls.every(key => key.startsWith("read:") || key === "phase383_publication_ready"));
  });
}

test("official publication fails closed on stale, malformed or unavailable server attestation", async () => {
  for (const [ready, failure, status] of [[false,null,422],[1,null,422],[true,"phase383_publication_ready",503]]) {
    const { state, calls } = fixture("results");
    client.publicationReady = ready;
    client.failure = failure;
    const response = await transition(request({ target_phase: "published" }));
    assert.equal(response.status, status);
    assert.equal(state.phase, "results");
    assert.ok(calls.includes("phase383_publication_ready"));
    assert.ok(calls.every(key => key.startsWith("read:") || key === "phase383_publication_ready"));
  }
});

const {POST: reconcileFederal} = await import("../../artifacts/api-server/src/legacy/routes/competition/reconcile-federal-rankings/route.ts");
test("federal reconciliation rejects arbitrary points, malformed digest and bypass fields",async()=>{
 const {calls}=fixture('published');
 assert.equal((await reconcileFederal(request({kind:'adopt',operation:'preview',points:100}))).status,400);
 assert.equal((await reconcileFederal(request({kind:'adopt',operation:'approve',request_id:"00000000-0000-4000-8000-000000000002",digest:'bad'}))).status,400);
 assert.equal((await reconcileFederal(request({kind:'repair',operation:'preview',force:true}))).status,400);
 assert.deepEqual(calls,[]);
});
test("federal reconciliation uses scoped RPC, masks errors, rejects malformed receipts",async()=>{
 fixture('published');
 const args=[]; const id="00000000-0000-4000-8000-000000000002"; const digest="a".repeat(64);
 client.rpc=async(name,p)=>{args.push([name,p]);return {data:{status:'approved',request_id:id,digest,replayed:false}}};
 const response=await reconcileFederal(request({kind:'adopt',operation:'approve',request_id:id,digest}));
 assert.equal(response.status,200);
 assert.deepEqual(args,[['phase387_reconcile',{p_competition:"00000000-0000-4000-8000-000000000001",p_kind:'adopt',p_operation:'approve',p_request:id,p_digest:digest}]]);
 client.rpc=async()=>({error:{code:'42501',message:'secret SQL details'}});
 const forbidden=await reconcileFederal(request({kind:'repair',operation:'preview'}));
 assert.equal(forbidden.status,403);assert.ok(!(await forbidden.json()).error.includes('secret SQL'));
 client.rpc=async()=>({data:{status:'approved',request_id:id,digest:'b'.repeat(64),replayed:false}});
 assert.equal((await reconcileFederal(request({kind:'adopt',operation:'approve',request_id:id,digest}))).status,502);
});

const {POST: postPublication}=await import("../../artifacts/api-server/src/legacy/routes/competition/post-publication-review/route.ts");
test('post-publication rejects client scores, unknown mode and unqualified approval',async()=>{
 const {calls}=fixture('published');
 const id='00000000-0000-4000-8000-000000000002';
 assert.equal((await postPublication(request({mode:'appeal',operation:'submit',request_id:id,result_id:id,reason:'test',points:99}))).status,400);
 assert.equal((await postPublication(request({mode:'appeal',operation:'constructor'}))).status,400);
 assert.equal((await postPublication(request({mode:'appeal',operation:'approve',request_id:id,digest:'bad'}))).status,400);
 assert.deepEqual(calls,[]);
});
test('post-publication sends only scoped arguments and masks SQL errors',async()=>{
 fixture('published');
 const id='00000000-0000-4000-8000-000000000002';const digest='c'.repeat(64);let args;
 client.rpc=async(name,p)=>{args=[name,p];return {data:{status:'approved',request_id:id,replayed:false}}};
 assert.equal((await postPublication(request({mode:'appeal',operation:'approve',request_id:id,digest}))).status,200);
 assert.deepEqual(args,['phase388_appeal',{p_competition:'00000000-0000-4000-8000-000000000001',p_operation:'approve',p_request:id,p_digest:digest,p_result:null,p_reason:null}]);
 client.rpc=async()=>({error:{code:'42501',message:'private SQL'}});
 const fail=await postPublication(request({mode:'collective',operation:'preview'}));
 assert.equal(fail.status,403);assert.ok(!(await fail.json()).error.includes('private SQL'));
});
test('complex review rejects duplicate ranks payload IDs and client points, passes only allowed fields',async()=>{
 fixture('published');
 const id='00000000-0000-4000-8000-000000000002',a='00000000-0000-4000-8000-000000000003',b='00000000-0000-4000-8000-000000000004';
 const base={mode:'complex',operation:'propose',request_id:id,reason:'Decision'};
 assert.equal((await postPublication(request({...base,changes:[{result_id:a,rank:2},{result_id:a,rank:1}]}))).status,400);
 assert.equal((await postPublication(request({...base,changes:[{result_id:a,rank:2,points:100},{result_id:b,rank:1}]}))).status,400);
 let args;client.rpc=async(name,p)=>{args=[name,p];return {data:{status:'proposed',request_id:id,digest:'a'.repeat(64),replayed:false}}};
 const changes=[{result_id:a,rank:3},{result_id:b,rank:1}];
 assert.equal((await postPublication(request({...base,changes}))).status,200);
 assert.equal(args[0],'phase389_review');assert.deepEqual(args[1].p_changes,changes);
});
test('document issuance validates receipt and masks errors',async()=>{
 fixture('published');const id='00000000-0000-4000-8000-000000000002';let args;
 client.rpc=async(name,p)=>{args=[name,p];return {data:{status:'current',document_id:id,version:1,digest:'a'.repeat(64)}}};
 assert.equal((await postPublication(request({mode:'document',operation:'issue',request_id:id}))).status,200);
 assert.equal(args[0],'phase389_issue');assert.equal(args[1].p_operation,undefined);
 client.rpc=async()=>({data:{status:'current',document_id:id,version:0,digest:'a'.repeat(64)}});
 assert.equal((await postPublication(request({mode:'document',operation:'issue',request_id:id}))).status,502);
});
