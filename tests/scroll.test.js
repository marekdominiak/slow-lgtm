'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createScrollMonitor } = require('../extension/src/core/scroll.js');

test('createScrollMonitor triggers on sustained fast scrolling in vh/s and enforces cooldown + cap', () => {
  const mon = createScrollMonitor({
    speedThresholdVhPerSec: 3.0,
    sustainedMs: 600,
    cooldownMs: 30000,
    maxNudgesPerPr: 2,
    windowMs: 400
  });

  const vh = 800;
  let y = 0;
  let now = 1000;
  mon.onScroll({ scrollY: y, viewportHeight: vh, now });

  // Scroll ~4 screens/sec (320px per 100ms = 3200px/s = 4 vh/s) for 800ms
  let triggeredCount = 0;
  for (let i = 0; i < 8; i++) {
    now += 100;
    y += 320;
    const res = mon.onScroll({ scrollY: y, viewportHeight: vh, now });
    if (res.triggered) triggeredCount += 1;
  }
  assert.equal(triggeredCount, 1);

  // Immediately continuing fast scroll during cooldown should NOT trigger again
  for (let i = 0; i < 8; i++) {
    now += 100;
    y += 320;
    const res = mon.onScroll({ scrollY: y, viewportHeight: vh, now });
    if (res.triggered) triggeredCount += 1;
  }
  assert.equal(triggeredCount, 1);

  // After cooldown elapses, sustained fast scroll triggers 2nd nudge
  now += 35000;
  for (let i = 0; i < 9; i++) {
    now += 100;
    y += 320;
    const res = mon.onScroll({ scrollY: y, viewportHeight: vh, now });
    if (res.triggered) triggeredCount += 1;
  }
  assert.equal(triggeredCount, 2);

  // Third time after another cooldown is suppressed by maxNudgesPerPr=2
  now += 35000;
  for (let i = 0; i < 9; i++) {
    now += 100;
    y += 320;
    const res = mon.onScroll({ scrollY: y, viewportHeight: vh, now });
    if (res.triggered) triggeredCount += 1;
  }
  assert.equal(triggeredCount, 2);
});

test('createScrollMonitor ignores programmatic jumps and stops when threshold is met', () => {
  const mon = createScrollMonitor({
    speedThresholdVhPerSec: 3.0,
    sustainedMs: 400,
    cooldownMs: 1000
  });

  let now = 1000;
  mon.onScroll({ scrollY: 0, viewportHeight: 800, now });

  // Single 5-screen jump (e.g. clicking file in tree or End key)
  now += 50;
  const jumpRes = mon.onScroll({ scrollY: 4000, viewportHeight: 800, now });
  assert.equal(jumpRes.triggered, false);

  // Threshold already met -> never triggers even on fast scroll
  let y = 4000;
  now += 1000;
  for (let i = 0; i < 8; i++) {
    now += 100;
    y += 400;
    const res = mon.onScroll({ scrollY: y, viewportHeight: 800, now, thresholdMet: true });
    assert.equal(res.triggered, false);
  }
});
