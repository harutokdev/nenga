import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CardNames } from '../../src/lib/names.ts';
import { readStep, stateOf } from '../../src/lib/steps.ts';

const card: CardNames = { to: 'ゆきこ', honorific: 'さん', from: '佐藤 美智子' };

test('a step survives being stored in the browser history', () => {
  for (const name of ['done', 'preview', 'edit', 'another', 'seen'] as const) {
    assert.deepEqual(readStep(structuredClone(stateOf({ name, card }))), { name, card });
  }
});

test('anything else in the history counts as the first step', () => {
  const { code } = stateOf({ name: 'done', card });
  for (const state of [null, undefined, 'done', 3, {}, { name: 'done' }, { name: 'other', code }, { name: 'done', code: `${code}x` }]) {
    assert.equal(readStep(state), null);
  }
});
