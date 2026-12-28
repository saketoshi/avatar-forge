import assert from "node:assert/strict";
import { test } from "node:test";
import { morph } from "../research/device-bench/src/looks/splat-morphs.mjs";
import { irisSplats } from "../research/device-bench/src/looks/splat-paint.mjs";
import { endedHow, FrameMeter, verdict, VoiceMeter } from "../research/device-bench/src/metrics.mjs";

test("frame meter: rate, slow seconds, phases, and no slow frame for hidden time", () => {
  const m = new FrameMeter();
  let now = 1000;
  m.tick(now);
  for (let i = 0; i < 600; i++) m.tick((now += 1000 / 60));                    // 10 s at 60
  for (let i = 0; i < 200; i++) m.tick((now += 50), "talking");                // 10 s at 20
  m.pause();
  m.tick((now += 60000), "talking");                                           // a minute in another app
  m.tick((now += 200), "talking");
  const s = m.summary();
  assert.equal(s.seconds, 20.2);
  assert.equal(s.fpsIdle, 60);
  assert.equal(s.fpsTalking, 19.7);
  assert.equal(s.slowSecondFps, 20);
  assert.equal(s.longestFrameMs, 200);
  assert.equal(s.longFrames, 1);
  assert.equal(s.fpsEvery10s.length, 2);
  assert.ok(Math.abs(s.fpsEvery10s[0] - 60) < 0.2 && Math.abs(s.fpsEvery10s[1] - 20) < 0.2);
});

test("frame meter: nothing measured gives no numbers", () => {
  const s = new FrameMeter().summary();
  assert.deepEqual([s.fps, s.fpsIdle, s.slowSecondFps], [null, null, null]);
});

test("voice meter: speed, and a gap when the next sentence comes too late", () => {
  const m = new VoiceMeter(), second = { audio: new Float32Array(1000), sampleRate: 1000, pause: 0.2 };
  m.asked(1, 0);
  m.made({ id: 1, ...second }, 100);  // heard until 1100, then a pause until 1300
  m.made({ id: 1, ...second }, 1200); // in time: heard until 2300, a pause until 2500
  m.made({ id: 1, ...second }, 3000); // late
  m.made({ id: 1, end: true }, 3001);
  m.made({ id: 9, ...second }, 10);   // not a line of this measurement
  m.firstSound.push(120, 900, 300); m.stops.push(40);
  const s = m.summary();
  assert.equal(s.gaps, 1);
  assert.equal(s.timesRealtime, 1);
  assert.deepEqual([s.firstSoundMs, s.firstSoundWorstMs, s.stopMs, s.stopWorstMs], [300, 900, 40, 40]);
});

test("verdict: targets, what was not measured, and a page the phone closed", () => {
  const good = { outcome: "done", frames: { fps: 29.7 }, voice: { firstSoundWorstMs: 1000, stopWorstMs: 200 } };
  assert.deepEqual(verdict(good), { survived: true, fps: true, firstSound: true, stop: true });
  assert.deepEqual(verdict({ ...good, frames: { fps: 29.4 }, voice: { firstSoundWorstMs: 1001, stopWorstMs: null } }), { survived: true, fps: false, firstSound: false, stop: null });
  assert.equal(verdict({ ...good, frames: { fps: 60, frames: 3600 }, drawn: 1200 }).fps, false); // the page ran on, the avatar did not
  assert.equal(verdict({ ...good, frames: { fps: 60, frames: 3600 }, drawn: 3602 }).fps, true);
  assert.equal(verdict({ outcome: "died" }).survived, false);
  assert.equal(verdict({ outcome: "stopped" }).survived, null);
  assert.equal(endedHow("running"), "died");
  assert.equal(endedHow("hidden"), "closed-in-background");
  assert.equal(endedHow("closed"), "stopped");
  assert.equal(endedHow("finished"), null);
});

test("splat morphs: only the shapes in use move the splats, from rest each time", () => {
  const rest = Float32Array.of(1, 2, 3), out = new Float32Array(3), shapes = [Float32Array.of(1, 0, 0), Float32Array.of(0, 4, 0)];
  assert.deepEqual([...morph(out, rest, shapes, [0.5, 0])], [1.5, 2, 3]);
  assert.deepEqual([...morph(out, rest, shapes, [0, 0.5])], [1, 4, 3]);
  assert.deepEqual([...rest], [1, 2, 3]);
});

test("splat paint: each iris splat once, a part before the whole", () => {
  assert.deepEqual(irisSplats({ right_iris: [[4, 6]], right_iris_north: [[5, 5]], left_iris_south: [[9, 10]] }), [
    [5, "Right", 0, 0.25], [4, "Right", 0.45, 0.65], [6, "Right", 0.45, 0.65], [9, "Left", 0.65, 0.9], [10, "Left", 0.65, 0.9],
  ]);
  assert.deepEqual(irisSplats(undefined), []);
});
