import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LOWEST_LEVEL, qualityFor, QualityGovernor } from '../../src/lib/quality.ts';

type Phone = (level: number) => number;

/** Runs `frames` frames on a phone whose frame time depends on the current level. */
const run = (governor: QualityGovernor, phone: Phone, frames: number): number[] => {
  const changes: number[] = [];
  let level = 0;
  for (let i = 0; i < frames; i++) {
    const next = governor.frame(phone(level));
    if (next === null) continue;
    level = next;
    changes.push(next);
  }
  return changes;
};
const feed = (governor: QualityGovernor, seconds: number, frames: number): number[] => run(governor, () => seconds, frames);

const PIXELS = [1, 0.64, 0.41, 0.25, 0.15];
const slowPhone: Phone = (level) => 0.006 + 0.18 * PIXELS[level]!;
const middlingPhone: Phone = (level) => 0.004 + 0.04 * PIXELS[level]!;

test('a phone that keeps up stays at full quality', () => {
  assert.deepEqual(feed(new QualityGovernor(), 1 / 60, 600), []);
});

test('a slow phone steps down one level at a time and stops at the lowest', () => {
  assert.deepEqual(run(new QualityGovernor(), slowPhone, 600), [1, 2, 3, LOWEST_LEVEL]);
});

test('it stops stepping down as soon as the phone keeps up', () => {
  assert.deepEqual(run(new QualityGovernor(), middlingPhone, 600), [1, 2]);
});

test('a very slow phone does not have to finish thirty frames before it gets help', () => {
  assert.equal(run(new QualityGovernor(), (level) => 0.02 + 0.8 * PIXELS[level]!, 10)[0], 1);
});

test('a phone held at 30 frames a second to save power gets its sharpness back', () => {
  assert.deepEqual(feed(new QualityGovernor(), 1 / 30, 600), [1, 2, 0]);
});

test('a few hiccups while other things load do not lower the quality', () => {
  const governor = new QualityGovernor();
  const changes: number[] = [];
  for (let i = 0; i < 600; i++) {
    const level = governor.frame(i % 10 === 0 ? 0.18 : 1 / 60);
    if (level !== null) changes.push(level);
  }
  assert.deepEqual(changes, []);
});

test('one long hitch, such as returning from another app, is not taken for a slow phone', () => {
  const governor = new QualityGovernor();
  feed(governor, 1 / 60, 30);
  assert.equal(governor.frame(4), null);
  assert.deepEqual(feed(governor, 1 / 60, 200), []);
});

test('the picture is as sharp as the screen, within a pixel budget', () => {
  assert.equal(qualityFor(390, 700, 3, 0).pixelRatio, 2);
  assert.equal(qualityFor(390, 700, 1.5, 0).pixelRatio, 1.5);
  assert.ok(qualityFor(2560, 1440, 2, 0).pixelRatio < 1);
  assert.ok(qualityFor(390, 700, 3, 2).pixelRatio < qualityFor(390, 700, 3, 1).pixelRatio);
});

test('the lens is only given up on the lowest level', () => {
  for (let level = 0; level <= LOWEST_LEVEL; level++) assert.equal(qualityFor(390, 700, 2, level).lens, level < LOWEST_LEVEL);
});
