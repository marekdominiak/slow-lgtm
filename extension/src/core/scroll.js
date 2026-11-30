(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.ReviewNudge = Object.assign(root.ReviewNudge || {}, api);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function createScrollMonitor({
    speedThresholdVhPerSec = 3.2,
    sustainedMs = 650,
    cooldownMs = 90000,
    maxNudgesPerPr = 2,
    windowMs = 450,
    jumpSuppressionMs = 400
  } = {}) {
    let samples = [];
    let fastSince = null;
    let lastNudgeAt = -Infinity;
    let nudgesShown = 0;
    let suppressUntil = -Infinity;
    let lastScrollY = null;

    function configure(opts = {}) {
      if (Number.isFinite(opts.speedThresholdVhPerSec)) {
        speedThresholdVhPerSec = opts.speedThresholdVhPerSec;
      }
      if (Number.isFinite(opts.sustainedMs)) {
        sustainedMs = opts.sustainedMs;
      }
      if (Number.isFinite(opts.cooldownMs)) {
        cooldownMs = opts.cooldownMs;
      }
      if (Number.isFinite(opts.maxNudgesPerPr)) {
        maxNudgesPerPr = opts.maxNudgesPerPr;
      }
    }

    function suppressProgrammaticJump(now = Date.now()) {
      suppressUntil = Math.max(suppressUntil, now + jumpSuppressionMs);
      samples = [];
      fastSince = null;
    }

    function reset(nextNudgesShown = 0) {
      samples = [];
      fastSince = null;
      lastScrollY = null;
      nudgesShown = nextNudgesShown;
    }

    function onScroll({ scrollY, viewportHeight, now = Date.now(), enabled = true, thresholdMet = false }) {
      const vh = Math.max(200, Number(viewportHeight) || 800);
      if (lastScrollY === null) {
        lastScrollY = scrollY;
        return { triggered: false, speedVhPerSec: 0 };
      }

      const deltaPx = Math.abs(scrollY - lastScrollY);
      lastScrollY = scrollY;

      if (!enabled || thresholdMet || now < suppressUntil) {
        fastSince = null;
        return { triggered: false, speedVhPerSec: 0 };
      }

      // Single huge jump (> 3.5 viewports in one tick) is usually scrollbar drag, End key, or anchor jump
      if (deltaPx > vh * 3.5) {
        suppressProgrammaticJump(now);
        return { triggered: false, speedVhPerSec: 0 };
      }

      samples.push({ ts: now, deltaPx });
      const cutoff = now - windowMs;
      while (samples.length > 0 && samples[0].ts < cutoff) {
        samples.shift();
      }

      const totalDelta = samples.reduce((sum, s) => sum + s.deltaPx, 0);
      const spanMs = samples.length >= 2 ? Math.max(120, now - samples[0].ts) : windowMs;
      const speedVhPerSec = totalDelta / vh / (spanMs / 1000);

      if (speedVhPerSec >= speedThresholdVhPerSec) {
        if (fastSince === null) {
          fastSince = now;
        }
        const sustained = now - fastSince;
        const cooldownElapsed = now - lastNudgeAt >= cooldownMs;
        if (sustained >= sustainedMs && cooldownElapsed && nudgesShown < maxNudgesPerPr) {
          lastNudgeAt = now;
          nudgesShown += 1;
          fastSince = null;
          samples = [];
          return {
            triggered: true,
            speedVhPerSec: Number(speedVhPerSec.toFixed(2)),
            nudgesShown
          };
        }
      } else {
        fastSince = null;
      }

      return {
        triggered: false,
        speedVhPerSec: Number(speedVhPerSec.toFixed(2)),
        nudgesShown
      };
    }

    return {
      configure,
      suppressProgrammaticJump,
      reset,
      onScroll,
      getState() {
        return { nudgesShown, lastNudgeAt };
      }
    };
  }

  return {
    createScrollMonitor
  };
});
