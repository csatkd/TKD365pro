import assert from 'node:assert/strict';
import { test } from 'node:test';

let currentUser = { id: 'referee-1' };
const rpcCalls = [];
let rpcResult = {
  data: {
    audit_id: '00000000-0000-0000-0000-000000000010',
    archived_at: '2026-12-24T12:30:00.000Z',
  },
  error: null,
};

// Factory seam instead of `mock.module` (unsupported by the tsx loader on Node 20).
const { setSupabaseClientFactory } = await import('../../artifacts/api-server/src/legacy/supabaseServer.ts');
setSupabaseClientFactory(async () => ({
  auth: {
    getUser: async () => ({
      data: { user: currentUser },
      error: currentUser ? null : { message: 'No test session' },
    }),
  },
  rpc: async (name, args) => {
    rpcCalls.push({ name, args });
    return rpcResult;
  },
}));

const { POST } = await import('../../artifacts/api-server/src/legacy/routes/competition/score-conflict-archive/route.ts');

const competitionId = '00000000-0000-0000-0000-000000000001';
const actionId = '00000000-0000-0000-0000-000000000002';
const pairingId = '00000000-0000-0000-0000-000000000003';
const requestBody = {
  action_id: actionId,
  competition_id: competitionId,
  pairing_id: pairingId,
  discipline: 'kyorugi',
  score_payload: { red_score: 8, blue_score: 4 },
  pairing_snapshot: { id: pairingId, competition_id: competitionId },
  verified: true,
};

test('records server-authenticated archive data and returns the immutable audit reference', async () => {
  rpcCalls.length = 0;
  currentUser = { id: 'referee-1' };
  rpcResult = {
    data: {
      audit_id: '00000000-0000-0000-0000-000000000010',
      archived_at: '2026-12-24T12:30:00.000Z',
    },
    error: null,
  };

  const response = await POST(new Request('http://localhost/api/competition/score-conflict-archive', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(requestBody),
  }));

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    success: true,
    audit_id: '00000000-0000-0000-0000-000000000010',
    archived_at: '2026-12-24T12:30:00.000Z',
  });
  assert.equal(rpcCalls.length, 1);
  assert.equal(rpcCalls[0].name, 'record_live_score_conflict_archive');
  assert.equal(rpcCalls[0].args.p_action_id, actionId);
  assert.equal(rpcCalls[0].args.p_verified, true);
  assert.equal('p_actor_id' in rpcCalls[0].args, false);
});

test('rejects unauthenticated and unconfirmed archive requests before calling Supabase', async () => {
  rpcCalls.length = 0;
  currentUser = null;
  const unauthenticated = await POST(new Request('http://localhost/api/competition/score-conflict-archive', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(requestBody),
  }));
  assert.equal(unauthenticated.status, 401);
  assert.equal(rpcCalls.length, 0);

  currentUser = { id: 'referee-1' };
  const unconfirmed = await POST(new Request('http://localhost/api/competition/score-conflict-archive', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...requestBody, verified: false }),
  }));
  assert.equal(unconfirmed.status, 400);
  assert.equal(rpcCalls.length, 0);
});

test('explains that archiving is unavailable when the Supabase migration is missing', async () => {
  rpcCalls.length = 0;
  currentUser = { id: 'referee-1' };
  rpcResult = {
    data: null,
    error: { code: 'PGRST202', message: 'function missing from schema cache' },
  };

  const response = await POST(new Request('http://localhost/api/competition/score-conflict-archive', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(requestBody),
  }));

  const result = await response.json();
  assert.equal(response.status, 503);
  assert.match(result.error, /migration Supabase/);
  assert.doesNotMatch(result.error, /schema cache/);
  assert.equal(rpcCalls.length, 1);
});
