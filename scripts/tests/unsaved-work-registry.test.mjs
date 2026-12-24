import assert from 'node:assert/strict';
import test from 'node:test';

import {
  getUnsavedWork,
  setUnsavedWork,
  subscribeToUnsavedWork,
} from '../../artifacts/tkd365pro/src/lib/unsavedWorkRegistry.ts';

test('tracks unsaved forms and notifies the update banner', () => {
  const itemId = 'registry-test-form';
  const notifications = [];
  const unsubscribe = subscribeToUnsavedWork(() => notifications.push(getUnsavedWork()));

  try {
    setUnsavedWork(itemId, 'Formulaire test', true);
    assert.equal(getUnsavedWork().some((item) => item.id === itemId), true);
    assert.equal(notifications.length, 1);

    setUnsavedWork(itemId, 'Formulaire test', true);
    assert.equal(notifications.length, 1);

    setUnsavedWork(itemId, 'Formulaire test', false);
    assert.equal(getUnsavedWork().some((item) => item.id === itemId), false);
    assert.equal(notifications.length, 2);
  } finally {
    unsubscribe();
    setUnsavedWork(itemId, 'Formulaire test', false);
  }
});
