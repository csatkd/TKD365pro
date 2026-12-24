import assert from 'node:assert/strict';
import test from 'node:test';

import {
  deleteScoreDraft,
  listScoreDrafts,
  readScoreDraft,
  saveScoreDraft,
  subscribeToScoreDrafts,
} from '../../artifacts/tkd365pro/src/lib/scoreDraftStore.ts';

function createStorage() {
  const values = new Map();
  return {
    get length() { return values.size; },
    key(index) { return [...values.keys()][index] ?? null; },
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) {
      if (this.failWrites) throw new Error('quota');
      values.set(key, String(value));
    },
    removeItem(key) { values.delete(key); },
    failWrites: false,
  };
}

function installWindow(storage) {
  const original = globalThis.window;
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: storage },
  });
  return () => {
    if (original === undefined) delete globalThis.window;
    else Object.defineProperty(globalThis, 'window', { configurable: true, value: original });
  };
}

const scope = {
  userId: 'referee-1',
  competitionId: 'competition-1',
  slotId: 'slot-7',
  discipline: 'kyorugi',
  tatamiNumber: 2,
  categoryName: '-58 kg',
  roundName: 'Demi-finale',
  matchId: 'match-7',
};

test('restores drafts after reload without mixing accounts, competitions, slots, or disciplines', () => {
  const storage = createStorage();
  const restoreWindow = installWindow(storage);
  const value = { red_score: 5, blue_score: 2, notes: 'Point à vérifier' };

  try {
    saveScoreDraft(scope, value);
    assert.deepEqual(readScoreDraft(scope)?.value, value);
    assert.equal(readScoreDraft({ ...scope, userId: 'referee-2' }), null);
    assert.equal(readScoreDraft({ ...scope, competitionId: 'competition-2' }), null);
    assert.equal(readScoreDraft({ ...scope, slotId: 'slot-8' }), null);
    assert.equal(readScoreDraft({ ...scope, discipline: 'casse' }), null);

    const listed = listScoreDrafts('referee-1');
    assert.equal(listed.drafts.length, 1);
    assert.equal(listed.drafts[0].tatamiNumber, 2);
    assert.equal(listScoreDrafts('referee-2').drafts.length, 0);
  } finally {
    restoreWindow();
  }
});

test('deletes only the explicitly selected draft and not another account’s draft', () => {
  const storage = createStorage();
  const restoreWindow = installWindow(storage);
  const otherAccountScope = { ...scope, userId: 'referee-2' };

  try {
    saveScoreDraft(scope, { red_score: 3 });
    saveScoreDraft(otherAccountScope, { red_score: 6 });
    deleteScoreDraft(scope);

    assert.equal(readScoreDraft(scope), null);
    assert.deepEqual(readScoreDraft(otherAccountScope)?.value, { red_score: 6 });
  } finally {
    restoreWindow();
  }
});

test('stores an official Poomsae draft with its assigned judge and named tatami', () => {
  const storage = createStorage();
  const restoreWindow = installWindow(storage);
  const poomsaeScope = {
    ...scope,
    slotId: 'poomsae:registration-9:round:2',
    discipline: 'poomsae',
    tatamiNumber: null,
    tatamiLabel: 'Aire centrale',
    judgeNumber: 3,
    categoryName: 'Cadets',
    roundName: 'Demi-finales',
    matchId: 'registration-9',
  };
  const value = {
    score: { technique: 8.1, presentation: 8.4, accuracy: 8.2, deductions: 0, notes: '' },
    baselineUpdatedAt: null,
    assignment: { judgeNumber: 3, tatamiLabel: 'Aire centrale' },
  };

  try {
    saveScoreDraft(poomsaeScope, value);
    assert.deepEqual(readScoreDraft(poomsaeScope)?.value, value);
    assert.equal(listScoreDrafts(scope.userId).drafts[0]?.tatamiLabel, 'Aire centrale');
    assert.equal(listScoreDrafts(scope.userId).drafts[0]?.judgeNumber, 3);
  } finally {
    restoreWindow();
  }
});

test('keeps unreadable drafts in storage and reports them instead of silently removing them', () => {
  const storage = createStorage();
  const restoreWindow = installWindow(storage);
  const key = 'tkd365-unsent-score-draft-v1:referee-1:competition-1:slot-7:kyorugi';
  storage.setItem(key, '{invalid json');

  try {
    assert.throws(() => readScoreDraft(scope), /illisible.*conservé/i);
    assert.deepEqual(listScoreDrafts('referee-1'), { drafts: [], unreadableCount: 1 });
    assert.equal(storage.getItem(key), '{invalid json');
  } finally {
    restoreWindow();
  }
});

test('reports storage quota errors and notifies the draft list when data changes', () => {
  const storage = createStorage();
  const restoreWindow = installWindow(storage);
  const notifications = [];
  const unsubscribe = subscribeToScoreDrafts(scope.userId, () => notifications.push(listScoreDrafts(scope.userId)));

  try {
    saveScoreDraft(scope, { red_score: 1 });
    assert.equal(notifications.length, 1);
    deleteScoreDraft(scope);
    assert.equal(notifications.length, 2);
    storage.failWrites = true;
    assert.throws(() => saveScoreDraft(scope, { red_score: 2 }), /n’a pas pu enregistrer/i);
    assert.equal(notifications.length, 2);
  } finally {
    unsubscribe();
    restoreWindow();
  }
});
