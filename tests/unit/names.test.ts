import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addressee, cleanName, hasHonorific, replyTo, splitName } from '../../src/lib/names.ts';

test('typed names are trimmed, and invisible characters and extra spaces removed', () => {
  assert.equal(cleanName('  佐藤　　美智子 '), '佐藤 美智子');
  assert.equal(cleanName('ゆき\u200bこ\u202e'), 'ゆきこ');
  assert.equal(cleanName('\n\t'), '');
});

test('long names are cut at whole characters', () => {
  assert.equal(cleanName('𠮷'.repeat(20)), '𠮷'.repeat(16));
  assert.equal(cleanName('👨‍👩‍👧'.repeat(20)), '👨‍👩‍👧'.repeat(16));
});

test('an honorific is recognised so that it is never doubled', () => {
  for (const name of ['ゆきこさん', 'お母さん', '山田先生', '皆様', 'みなさま', 'けんちゃん', '太郎くん', '田中君', '佐藤殿', '山田家', '佐藤家御一同']) {
    assert.equal(hasHonorific(name), true, name);
  }
  for (const name of ['ゆきこ', '美智子', '佐藤', 'さん', '様', 'ママ']) assert.equal(hasHonorific(name), false, name);
});

test('the addressee is written with exactly one honorific', () => {
  assert.equal(addressee('ゆきこ', 'さん'), 'ゆきこさん');
  assert.equal(addressee('ゆきこさん', 'さん'), 'ゆきこさん');
  assert.equal(addressee('佐藤 美智子', '様'), '佐藤 美智子 様');
  assert.equal(addressee('ばあば', ''), 'ばあば');
  assert.equal(addressee('', 'さん'), '');
});

test('a reply swaps sender and receiver', () => {
  assert.deepEqual(replyTo({ to: 'ゆきこ', honorific: 'さん', from: 'みちこ' }), { to: 'みちこ', honorific: 'さん', from: 'ゆきこ' });
  assert.deepEqual(replyTo({ to: 'お母さん', honorific: '', from: '太郎' }), { to: '太郎', honorific: 'さん', from: '' });
  assert.deepEqual(replyTo({ to: '', honorific: '', from: 'みちこ' }), { to: 'みちこ', honorific: 'さん', from: '' });
});

test('Latin names may be twice as long, because their letters are half as wide', () => {
  assert.equal(cleanName('Christopher Williams'), 'Christopher Williams');
  assert.equal(cleanName('あ'.repeat(30)), 'あ'.repeat(16));
  assert.equal(cleanName('a'.repeat(50)), 'a'.repeat(32));
});

test('a short name stays on one line', () => {
  assert.deepEqual(splitName('佐藤 健一・美智子'), ['佐藤 健一・美智子']);
  assert.deepEqual(splitName('Christopher Lee'), ['Christopher Lee']);
});

test('a long name is broken near its middle, after a dot or space if there is one', () => {
  assert.deepEqual(splitName('健一・美智子・大輝・さくら'), ['健一・美智子', '大輝・さくら']);
  assert.deepEqual(splitName('株式会社ひらく 営業部一同'), ['株式会社ひらく', '営業部一同']);
  assert.deepEqual(splitName('あいうえおかきくけこさし'), ['あいうえおか', 'きくけこさし']);
  assert.deepEqual(splitName('あ・いうえおかきくけこさ'), ['あ・いうえお', 'かきくけこさ']);
});
