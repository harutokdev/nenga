import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BEAT, CUE } from '../../src/scene/reply/cues.ts';
import { ALOFT, beatAt, cameraLift, HIGH, kiteAt, RISE, rideHeight, WAITING } from '../../src/scene/reply/flight.ts';

const FRAME = 1 / 60;
const frames = (from: number, to: number): number[] => Array.from({ length: Math.round((to - from) / FRAME) }, (_, i) => from + i * FRAME);

test('turning, writing and seal fall on beats, and the last chord on the end', () => {
  const beats = { turn: 4, bloom: 5, message: 7, greeting: 12, signature: 14, seal: 15, end: 16 } as const;
  for (const [cue, beat] of Object.entries(beats)) {
    assert.ok(Math.abs(beatAt(CUE[cue as keyof typeof beats]) - beat) < 0.01, `${cue} is at beat ${beatAt(CUE[cue as keyof typeof beats])}`);
  }
});

test('nobody waits for the music: it only rings out after the letter is complete', () => {
  assert.ok(CUE.end - CUE.seal <= BEAT + 0.01);
  assert.ok(CUE.outro - CUE.end < 3.5);
});

test('the kite starts with the picture and arrives with the letter towards the reader', () => {
  assert.ok(kiteAt(0, 0).facing > 0.95);
  assert.ok(kiteAt(0, 0).position.distanceTo(WAITING) < 0.1);
  for (const t of frames(CUE.message, CUE.outro + 5)) {
    const { facing, position } = kiteAt(t, t);
    assert.ok(facing < -0.95, `turned away at ${t}`);
    assert.ok(position.distanceTo(HIGH) < 0.12, `drifted off at ${t}`);
  }
});

test('nothing jumps on the way up', () => {
  for (const t of frames(-0.5, CUE.end)) {
    const [a, b] = [kiteAt(t, t + 2), kiteAt(t + FRAME, t + FRAME + 2)];
    assert.ok(a.position.distanceTo(b.position) < 0.16, `the kite jumps at ${t}`);
    assert.ok(a.turn.angleTo(b.turn) < 0.13, `the kite snaps round at ${t}`);
    assert.ok(Math.abs(cameraLift(t + FRAME) - cameraLift(t)) < 0.16, `the camera jumps at ${t}`);
    assert.ok(Math.abs(rideHeight(t + FRAME, t + FRAME) - rideHeight(t, t)) < 0.16, `the cloud jumps at ${t}`);
  }
});

test('the sheep land where the clouds are', () => {
  assert.ok(Math.abs(rideHeight(CUE.settled, 0) - ALOFT) < 0.01);
  assert.equal(cameraLift(CUE.settled), RISE);
});

test('the wind never stops', () => {
  const [a, b] = [kiteAt(CUE.outro + 10, 30), kiteAt(CUE.outro + 11, 31)];
  assert.ok(a.position.distanceTo(b.position) + a.turn.angleTo(b.turn) > 0.02);
});
