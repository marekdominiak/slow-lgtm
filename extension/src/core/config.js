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

  const STORAGE_KEYS = {
    SETTINGS: 'rn_settings_v1',
    PR_STATS: 'rn_pr_stats_v1',
    OVERRIDE_LOG: 'rn_override_log_v1',
    CUSTOM_HOSTS: 'rn_custom_hosts_v1'
  };

  const MAX_PR_RECORDS = 200;
  const MAX_OVERRIDE_LOGS = 200;

  const DEFAULT_MESSAGES = {
    approveMerge: [
      '{lines} lines changed and you spent {seconds}s. Looks good, huh? Really {action}?',
      'Speedrun world record? {seconds}s for {lines} lines. Sure you want to {action}?',
      'Your scroll wheel is still smoking ({seconds}s on {lines} lines). Really {action}?',
      'That AI-sized diff ({lines} lines) barely had time to say hello ({seconds}s). {actionLabel} anyway?',
      'Bold move: {lines} lines reviewed in {seconds}s. Even a compiler takes longer. Really {action}?',
      'Plot twist: line 42 might summon a production incident. {seconds}s on {lines} lines — really {action}?',
      'LGTM stands for "Looks Good To Me", not "Let\'s Gamble This Merge" ({seconds}s / {lines} lines).'
    ],
    scrollFast: [
      'Whoa, Mach 3 scrolling! Are you reading the diff or checking if your mouse wheel still works?',
      'Slow down, speed reader! Even Neo needed a second to see the Matrix.',
      'Scrolling past bugs at warp speed — they can\'t hurt you if you don\'t see them, right?',
      'Easy on the turbo scroll! That diff has feelings (and possibly an off-by-one bug).',
      'Blink and you\'ll miss the subtle race condition hiding three screens up.'
    ],
    readDescription: [
      'Skipped the plot? There\'s a PR description waiting on the Overview tab.',
      'Jumping straight into the diff without reading the description — brave, or chaotic neutral?',
      'Quick tip: the PR description might explain *why* this exists before you judge *how* it\'s written.',
      'No spoilers, right? Just a gentle nudge that the PR description has context over on Overview.'
    ],
    niceReview: [
      'Nice review! Genuine human attention detected ({seconds}s across {filesViewed} files).',
      'Certified non-rubber-stamp review ({seconds}s). Your future self says thanks!',
      'Thorough review unlocked ({seconds}s, {filesViewed} files checked). Carry on, legend.'
    ]
  };

  const DEFAULT_SETTINGS = {
    enabled: true,
    observeOnly: false,
    nudgeOnApprove: true,
    nudgeOnMerge: true,
    scrollNudgeEnabled: true,
    descriptionNudgeEnabled: true,
    niceReviewBadgeEnabled: true,
    showStatusPill: true,
    skipOwnPrMerge: true,
    secondsPerLine: 0.35,
    minSeconds: 15,
    maxSeconds: 240,
    minLinesToNudge: 15,
    deletionWeight: 0.3,
    idleTimeoutSec: 25,
    scrollSpeedVhPerSec: 3.2,
    scrollSustainedMs: 650,
    scrollCooldownSec: 90,
    maxScrollNudgesPerPr: 2,
    descriptionMinChars: 40,
    descriptionDwellSec: 4,
    fileDwellSec: 3,
    snoozedRepos: [],
    messages: {
      approveMerge: DEFAULT_MESSAGES.approveMerge.slice(),
      scrollFast: DEFAULT_MESSAGES.scrollFast.slice(),
      readDescription: DEFAULT_MESSAGES.readDescription.slice(),
      niceReview: DEFAULT_MESSAGES.niceReview.slice()
    }
  };

  function clampNumber(value, min, max, fallback) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  function sanitizeStringArray(arr, fallback) {
    if (!Array.isArray(arr)) return fallback.slice();
    const cleaned = arr
      .map((item) => (typeof item === 'string' ? item.trim() : ''))
      .filter(Boolean);
    return cleaned.length > 0 ? cleaned : fallback.slice();
  }

  function normalizeSettings(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const rawMsgs = src.messages && typeof src.messages === 'object' ? src.messages : {};
    const minSeconds = clampNumber(src.minSeconds, 3, 600, DEFAULT_SETTINGS.minSeconds);
    const maxSeconds = Math.max(
      minSeconds,
      clampNumber(src.maxSeconds, 10, 1800, DEFAULT_SETTINGS.maxSeconds)
    );

    const snoozedRepos = Array.isArray(src.snoozedRepos)
      ? Array.from(
          new Set(
            src.snoozedRepos
              .map((r) => (typeof r === 'string' ? r.trim().toLowerCase() : ''))
              .filter(Boolean)
          )
        )
      : [];

    return {
      enabled: src.enabled !== undefined ? Boolean(src.enabled) : DEFAULT_SETTINGS.enabled,
      observeOnly: Boolean(src.observeOnly),
      nudgeOnApprove:
        src.nudgeOnApprove !== undefined
          ? Boolean(src.nudgeOnApprove)
          : DEFAULT_SETTINGS.nudgeOnApprove,
      nudgeOnMerge:
        src.nudgeOnMerge !== undefined ? Boolean(src.nudgeOnMerge) : DEFAULT_SETTINGS.nudgeOnMerge,
      scrollNudgeEnabled:
        src.scrollNudgeEnabled !== undefined
          ? Boolean(src.scrollNudgeEnabled)
          : DEFAULT_SETTINGS.scrollNudgeEnabled,
      descriptionNudgeEnabled:
        src.descriptionNudgeEnabled !== undefined
          ? Boolean(src.descriptionNudgeEnabled)
          : DEFAULT_SETTINGS.descriptionNudgeEnabled,
      niceReviewBadgeEnabled:
        src.niceReviewBadgeEnabled !== undefined
          ? Boolean(src.niceReviewBadgeEnabled)
          : DEFAULT_SETTINGS.niceReviewBadgeEnabled,
      showStatusPill:
        src.showStatusPill !== undefined
          ? Boolean(src.showStatusPill)
          : DEFAULT_SETTINGS.showStatusPill,
      skipOwnPrMerge:
        src.skipOwnPrMerge !== undefined
          ? Boolean(src.skipOwnPrMerge)
          : DEFAULT_SETTINGS.skipOwnPrMerge,
      secondsPerLine: clampNumber(src.secondsPerLine, 0.05, 10, DEFAULT_SETTINGS.secondsPerLine),
      minSeconds,
      maxSeconds,
      minLinesToNudge: clampNumber(src.minLinesToNudge, 0, 500, DEFAULT_SETTINGS.minLinesToNudge),
      deletionWeight: clampNumber(src.deletionWeight, 0, 1, DEFAULT_SETTINGS.deletionWeight),
      idleTimeoutSec: clampNumber(src.idleTimeoutSec, 5, 180, DEFAULT_SETTINGS.idleTimeoutSec),
      scrollSpeedVhPerSec: clampNumber(
        src.scrollSpeedVhPerSec,
        1,
        15,
        DEFAULT_SETTINGS.scrollSpeedVhPerSec
      ),
      scrollSustainedMs: clampNumber(
        src.scrollSustainedMs,
        200,
        5000,
        DEFAULT_SETTINGS.scrollSustainedMs
      ),
      scrollCooldownSec: clampNumber(
        src.scrollCooldownSec,
        10,
        600,
        DEFAULT_SETTINGS.scrollCooldownSec
      ),
      maxScrollNudgesPerPr: clampNumber(
        src.maxScrollNudgesPerPr,
        1,
        10,
        DEFAULT_SETTINGS.maxScrollNudgesPerPr
      ),
      descriptionMinChars: clampNumber(
        src.descriptionMinChars,
        10,
        500,
        DEFAULT_SETTINGS.descriptionMinChars
      ),
      descriptionDwellSec: clampNumber(
        src.descriptionDwellSec,
        1,
        60,
        DEFAULT_SETTINGS.descriptionDwellSec
      ),
      fileDwellSec: clampNumber(src.fileDwellSec, 1, 60, DEFAULT_SETTINGS.fileDwellSec),
      snoozedRepos,
      messages: {
        approveMerge: sanitizeStringArray(rawMsgs.approveMerge, DEFAULT_MESSAGES.approveMerge),
        scrollFast: sanitizeStringArray(rawMsgs.scrollFast, DEFAULT_MESSAGES.scrollFast),
        readDescription: sanitizeStringArray(
          rawMsgs.readDescription,
          DEFAULT_MESSAGES.readDescription
        ),
        niceReview: sanitizeStringArray(rawMsgs.niceReview, DEFAULT_MESSAGES.niceReview)
      }
    };
  }

  function prunePrStatsMap(map, limit = MAX_PR_RECORDS) {
    if (!map || typeof map !== 'object') return {};
    const entries = Object.entries(map);
    if (entries.length <= limit) return map;
    entries.sort((a, b) => ((b[1] && b[1].updatedAt) || 0) - ((a[1] && a[1].updatedAt) || 0));
    return Object.fromEntries(entries.slice(0, limit));
  }

  function pruneOverrideLog(list, limit = MAX_OVERRIDE_LOGS) {
    if (!Array.isArray(list)) return [];
    if (list.length <= limit) return list;
    return list.slice(list.length - limit);
  }

  function normalizeOriginPattern(input) {
    if (typeof input !== 'string') return null;
    const trimmed = input.trim();
    if (!trimmed) return null;
    const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed);
    const withScheme = hasScheme ? trimmed : `https://${trimmed}`;
    try {
      const url = new URL(withScheme);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
      if (!url.hostname) return null;
      return `${url.origin}/*`;
    } catch {
      return null;
    }
  }

  return {
    STORAGE_KEYS,
    MAX_PR_RECORDS,
    MAX_OVERRIDE_LOGS,
    DEFAULT_MESSAGES,
    DEFAULT_SETTINGS,
    normalizeSettings,
    prunePrStatsMap,
    pruneOverrideLog,
    normalizeOriginPattern
  };
});
