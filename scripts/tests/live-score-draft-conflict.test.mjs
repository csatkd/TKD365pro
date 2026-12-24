import assert from 'node:assert/strict';
import test from 'node:test';

import {
  hasPairingScoreConflict,
  snapshotPairingForScoreDraft,
} from '../../artifacts/tkd365pro/src/lib/liveScoreDraftConflict.ts';

const pairing = {
  id: 'match-21',
  status: 'in_progress',
  winner_name: null,
  score_red: '4',
  score_blue: '2',
  athlete_red: 'Athlète Rouge',
  athlete_blue: 'Athlète Bleu',
};

test('a live draft stays compatible while its match baseline is unchanged', () => {
  const baseline = snapshotPairingForScoreDraft(pairing);
  assert.equal(hasPairingScoreConflict(baseline, snapshotPairingForScoreDraft(pairing)), false);
});

test('a changed server score blocks restoring a stale live draft', () => {
  const baseline = snapshotPairingForScoreDraft(pairing);
  assert.equal(
    hasPairingScoreConflict(baseline, snapshotPairingForScoreDraft({ ...pairing, score_red: '5' })),
    true,
  );
});

test('a changed match status or winner blocks restoring a stale live draft', () => {
  const baseline = snapshotPairingForScoreDraft(pairing);
  assert.equal(
    hasPairingScoreConflict(baseline, snapshotPairingForScoreDraft({ ...pairing, status: 'completed' })),
    true,
  );
  assert.equal(
    hasPairingScoreConflict(baseline, snapshotPairingForScoreDraft({ ...pairing, winner_name: 'Athlète Rouge' })),
    true,
  );
});

test('a removed or replaced pairing blocks restoring a live draft', () => {
  const baseline = snapshotPairingForScoreDraft(pairing);
  assert.equal(hasPairingScoreConflict(baseline, null), true);
  assert.equal(
    hasPairingScoreConflict(baseline, snapshotPairingForScoreDraft({ ...pairing, id: 'match-22' })),
    true,
  );
});

test('a free-entry draft has no pairing conflict while no pairing is selected', () => {
  assert.equal(hasPairingScoreConflict(null, null), false);
  assert.equal(hasPairingScoreConflict(null, snapshotPairingForScoreDraft(pairing)), true);
});
