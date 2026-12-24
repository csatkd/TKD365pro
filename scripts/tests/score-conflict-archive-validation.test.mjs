import assert from 'node:assert/strict';
import test from 'node:test';

import { validateScoreConflictArchiveRequest } from '../../artifacts/api-server/src/legacy/routes/competition/score-conflict-archive/validation.ts';

const competitionId = '00000000-0000-0000-0000-000000000001';
const actionId = '00000000-0000-0000-0000-000000000002';
const pairingId = '00000000-0000-0000-0000-000000000003';

const validRequest = {
  action_id: actionId,
  competition_id: competitionId,
  pairing_id: pairingId,
  discipline: 'kyorugi',
  score_payload: { red_score: 8, blue_score: 4 },
  pairing_snapshot: { id: pairingId, competition_id: competitionId, status: 'completed' },
  verified: true,
};

test('accepts a confirmed archive with matching competition and pairing', () => {
  const result = validateScoreConflictArchiveRequest(validRequest);
  assert.equal(result.error, null);
  assert.deepEqual(result.data, validRequest);
});

test('accepts free-entry scores and Casse attempt arrays', () => {
  const result = validateScoreConflictArchiveRequest({
    ...validRequest,
    pairing_id: null,
    discipline: 'casse',
    score_payload: [{ technique: 'yop tchagui', power_score: 4 }],
    pairing_snapshot: null,
  });
  assert.equal(result.error, null);
});

test('rejects an archive without the explicit verification confirmation', () => {
  const result = validateScoreConflictArchiveRequest({ ...validRequest, verified: false });
  assert.match(result.error, /confirmation de vérification/i);
});

test('rejects mismatched pairing, competition and malformed identifiers', () => {
  assert.match(
    validateScoreConflictArchiveRequest({
      ...validRequest,
      pairing_snapshot: { ...validRequest.pairing_snapshot, competition_id: '00000000-0000-0000-0000-000000000004' },
    }).error,
    /ne correspondent pas/i,
  );
  assert.match(
    validateScoreConflictArchiveRequest({ ...validRequest, action_id: 'not-a-uuid' }).error,
    /identifiant de score invalide/i,
  );
});

test('rejects oversized score and pairing snapshots', () => {
  assert.match(
    validateScoreConflictArchiveRequest({
      ...validRequest,
      score_payload: { note: 'x'.repeat(70_000) },
    }).error,
    /taille autorisée/i,
  );
  assert.match(
    validateScoreConflictArchiveRequest({
      ...validRequest,
      pairing_snapshot: { ...validRequest.pairing_snapshot, description: 'x'.repeat(26_000) },
    }).error,
    /trop volumineuses/i,
  );
});
