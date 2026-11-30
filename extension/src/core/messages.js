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

  function formatDuration(totalSeconds) {
    const secs = Math.max(0, Math.round(Number(totalSeconds) || 0));
    if (secs < 60) return `${secs}s`;
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return rem === 0 ? `${mins}m` : `${mins}m ${rem}s`;
  }

  function renderTemplate(template, vars) {
    if (typeof template !== 'string') return '';
    const map = vars && typeof vars === 'object' ? vars : {};
    return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key) => {
      if (Object.prototype.hasOwnProperty.call(map, key) && map[key] !== undefined && map[key] !== null) {
        return String(map[key]);
      }
      return match;
    });
  }

  function createMessageRotator(randomFn) {
    const rand = typeof randomFn === 'function' ? randomFn : Math.random;
    const bags = new Map();
    const lastPicked = new Map();

    function next(category, pool) {
      if (!Array.isArray(pool) || pool.length === 0) return '';
      if (pool.length === 1) return pool[0];

      let bag = bags.get(category);
      if (!bag || bag.length === 0) {
        bag = pool.slice();
        // Fisher-Yates shuffle
        for (let i = bag.length - 1; i > 0; i--) {
          const j = Math.floor(rand() * (i + 1));
          const tmp = bag[i];
          bag[i] = bag[j];
          bag[j] = tmp;
        }
        // Avoid repeating the exact same message across bag boundaries
        const prev = lastPicked.get(category);
        if (prev && bag[bag.length - 1] === prev) {
          const swapIdx = 0;
          const tmp = bag[bag.length - 1];
          bag[bag.length - 1] = bag[swapIdx];
          bag[swapIdx] = tmp;
        }
        bags.set(category, bag);
      }

      const chosen = bag.pop();
      // If pool was edited in Options and chosen is no longer in pool, refresh
      if (!pool.includes(chosen)) {
        bags.delete(category);
        return next(category, pool);
      }
      lastPicked.set(category, chosen);
      return chosen;
    }

    function reset(category) {
      if (category) {
        bags.delete(category);
        lastPicked.delete(category);
      } else {
        bags.clear();
        lastPicked.clear();
      }
    }

    return { next, reset };
  }

  return {
    formatDuration,
    renderTemplate,
    createMessageRotator
  };
});
