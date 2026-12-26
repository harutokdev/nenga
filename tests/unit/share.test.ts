import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lineShareUrl, replyMessage, shareMessage } from '../../src/lib/share.ts';

const url = 'https://example.github.io/nenga/#MOOChuOBjeOBkwrjgb_jgaHjgZM1x';

test('the message greets, says what the link is, and ends with the bare link', () => {
  const message = shareMessage(url, 'みちこ');
  assert.ok(message.startsWith('あけましておめでとうございます'));
  assert.ok(message.includes('みちこ'));
  assert.ok(message.endsWith(`\n${url}`));
});

test('the message of a reply gives thanks and cannot be taken for a new card', () => {
  const message = replyMessage(url, 'ゆきこ');
  assert.ok(message.startsWith('年賀状をありがとうございます'));
  assert.ok(message.includes('ゆきこより、お返し'));
  assert.ok(!message.includes('あけましておめでとう'));
  assert.ok(message.endsWith(`\n${url}`));
});

test('LINE receives the whole link, fragment included', () => {
  const share = new URL(lineShareUrl(shareMessage(url, 'みちこ')));
  assert.equal(share.origin + share.pathname, 'https://line.me/R/share');
  assert.equal(share.hash, '');
  assert.equal(share.searchParams.get('text'), shareMessage(url, 'みちこ'));
});
