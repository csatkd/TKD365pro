import assert from 'node:assert/strict';
import test from 'node:test';

import { hasScoreDraftConflict } from '../../artifacts/tkd365pro/src/lib/scoreDraftConflict.ts';

test('a draft remains compatible with its original server version', () => {
  assert.equal(
    hasScoreDraftConflict({ updatedAt: '2026-12-24T10:00:00.000Z' }, '2026-12-24T10:00:00.000Z'),
    false,
  );
});

test('a server score changed after the draft baseline is reported as a conflict', () => {
  assert.equal(
    hasScoreDraftConflict({ updatedAt: '2026-12-24T10:05:00.000Z' }, '2026-12-24T10:00:00.000Z'),
    true,
  );
});

test('a score created on the server after a new local draft is reported as a conflict', () => {
  assert.equal(hasScoreDraftConflict({ updatedAt: '2026-12-24T10:05:00.000Z' }, null), true);
});

test('a server score deleted after the draft baseline is reported as a conflict', () => {
  assert.equal(hasScoreDraftConflict(null, '2026-12-24T10:00:00.000Z'), true);
});

test('a new local draft with no server score has no conflict', () => {
  assert.equal(hasScoreDraftConflict(null, null), false);
});
