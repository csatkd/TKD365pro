import assert from 'node:assert/strict';
import test from 'node:test';

import {
  guardBeforeUnload,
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

test('only unsaved work triggers the native before-unload warning', () => {
  const itemId = 'beforeunload-test-form';
  let prevented = false;
  const event = {
    returnValue: undefined,
    preventDefault() {
      prevented = true;
    },
  };

  assert.equal(guardBeforeUnload(event), false);
  assert.equal(prevented, false);

  setUnsavedWork(itemId, 'Score non soumis', true);
  try {
    assert.equal(guardBeforeUnload(event), true);
    assert.equal(prevented, true);
    assert.equal(event.returnValue, '');
  } finally {
    setUnsavedWork(itemId, 'Score non soumis', false);
  }

  prevented = false;
  event.returnValue = undefined;
  assert.equal(guardBeforeUnload(event), false);
  assert.equal(prevented, false);
});
