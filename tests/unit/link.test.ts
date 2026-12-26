import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cardUrl, decodeCard, draftUrl, encodeCard, readCard, readDraft } from '../../src/lib/link.ts';

const card = { to: 'ゆきこ', honorific: 'さん', from: 'みちこ' } as const;

test('a card survives the trip through its link', () => {
  assert.deepEqual(decodeCard(encodeCard(card)), card);
});

test('names with rare and combined characters survive', () => {
  for (const to of ['髙橋', '山﨑', '𠮷田', '渡邉󠄀', 'José', "O'Neil & Co. <b>", '佐藤 美智子', '👨‍👩‍👧 山田家']) {
    assert.equal(decodeCard(encodeCard({ ...card, to }))?.to, to);
  }
});

test('links contain only characters no messenger cuts off or re-encodes', () => {
  const code = encodeCard({ to: 'ゆきこ〜！？', honorific: '様', from: '佐々木 美智子' });
  assert.match(code, /^[A-Za-z0-9_-]*[A-Za-z0-9]$/);
});

test('a card for a group has no addressee', () => {
  const open = { to: '', honorific: '', from: 'みちこ' } as const;
  assert.deepEqual(decodeCard(encodeCard(open)), open);
});

test('a damaged link is recognised instead of showing garbled names', () => {
  const code = encodeCard(card);
  assert.equal(decodeCard(code.slice(0, -3)), null);
  assert.equal(decodeCard(`${code.slice(0, 5)}x${code.slice(6)}`), null);
  for (const bad of ['', '1', 'こんにちは', '%E3%81', 'a'.repeat(5000), '0'.repeat(40)]) assert.equal(decodeCard(bad), null);
});

test('names from a link are cleaned like typed ones', () => {
  const code = encodeCard({ to: '  ゆき\u0000こ\u202e\n', honorific: 'さん', from: 'あ'.repeat(60) });
  const read = decodeCard(code);
  assert.equal(read?.to, 'ゆきこ');
  assert.equal(Array.from(read?.from ?? '').length, 16);
});

test('the card travels in the fragment, which never reaches a server', () => {
  const url = cardUrl('https://example.github.io/nenga/?utm=1#old', card);
  assert.ok(url.startsWith('https://example.github.io/nenga/#'));
  assert.deepEqual(readCard(new URL(url)), card);
  assert.equal(readCard(new URL('https://example.github.io/nenga/')), null);
});

test('names handed to the reply page are a draft there, not a card that somebody sent', () => {
  const url = new URL(draftUrl('https://example.github.io/nenga/reply.html?utm=1', card));
  assert.equal(url.pathname, '/nenga/reply.html');
  assert.equal(url.search, '?write', 'another address, so that the browser loads the page even from its own twin');
  assert.deepEqual(readDraft(url), card);
  assert.equal(readCard(url), null);
});

test('a sent card is not a draft, and a damaged draft is none', () => {
  assert.equal(readDraft(new URL(cardUrl('https://example.github.io/nenga/reply.html', card))), null);
  assert.equal(readDraft(new URL(draftUrl('https://example.github.io/nenga/reply.html', card).slice(0, -2))), null);
});

test('a draft may still lack the name of its writer', () => {
  const nameless = { to: 'みちこ', honorific: 'さん', from: '' } as const;
  assert.deepEqual(readDraft(new URL(draftUrl('https://example.github.io/nenga/reply.html', nameless))), nameless);
  const blank = { to: '', honorific: 'さん', from: '' } as const;
  assert.deepEqual(readDraft(new URL(draftUrl('https://example.github.io/nenga/', blank))), blank);
});
