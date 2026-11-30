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

  const HUMOR_PACKS = {
    playful: {
      id: 'playful',
      name: 'Playful (Default)',
      tagline: 'Lighthearted nudges with gentle wit.',
      messages: {
        approveMerge: [
          '{lines} lines changed and you spent {seconds}s. Looks good, huh? Really {action}?',
          'Speedrun world record? {seconds}s for {lines} lines. Sure you want to {action}?',
          'Your scroll wheel is still smoking ({seconds}s on {lines} lines). Really {action}?',
          'That AI-sized diff ({lines} lines) barely had time to say hello ({seconds}s). {actionLabel} anyway?',
          'LGTM stands for "Looks Good To Me", not "Let\'s Gamble This Merge" ({seconds}s / {lines} lines).'
        ],
        scrollFast: [
          'Whoa, Mach 3 scrolling! Are you reading the diff or checking if your mouse wheel still works?',
          'Slow down, speed reader! Even Neo needed a second to see the Matrix.',
          'Easy on the turbo scroll! That diff has feelings (and possibly an off-by-one bug).',
          'Blink and you\'ll miss the subtle race condition hiding three screens up.'
        ],
        readDescription: [
          'Skipped the plot? There\'s a PR description waiting on the Overview tab.',
          'Jumping straight into the diff without reading the description — brave, or chaotic neutral?',
          'Quick tip: the PR description might explain *why* this exists before you judge *how* it\'s written.'
        ],
        niceReview: [
          'Nice review! Genuine human attention detected ({seconds}s across {filesViewed} files).',
          'Certified non-rubber-stamp review ({seconds}s). Your future self says thanks!',
          'Thorough review unlocked ({seconds}s, {filesViewed} files checked). Carry on, legend.'
        ],
        unresolvedComments: [
          '{unresolvedCount} unresolved comments ({botUnresolvedCount} from AI bots) are still sitting there. Feeling lucky?',
          'Heads up: {unresolvedCount} open review threads haven\'t been resolved yet. Really {action}?',
          'An AI reviewer left {botUnresolvedCount} unresolved comments — bold move ignoring the machines!'
        ],
        uncheckedChecklist: [
          '{uncheckedTasks} of {totalTasks} PR checklist items are still unchecked. Decorative checkboxes, or worth a glance?',
          'Plot twist: nobody checked off the PR template checklist ({uncheckedTasks} unchecked). Still {action}?'
        ]
      }
    },
    sarcastic: {
      id: 'sarcastic',
      name: 'Dry Sarcasm',
      tagline: 'Deadpan roasting for rubber-stamp connoisseurs.',
      messages: {
        approveMerge: [
          'Oh wow, {seconds}s for {lines} lines? Truly a once-in-a-generation mind. Really {action}?',
          'Incredible. You audited {lines} lines in {seconds}s by sheer telepathy. Go ahead and {action}?',
          'Sure, ship {lines} lines after {seconds}s. What\'s the worst that could happen on a Friday at 4:55 PM?',
          'No need to read those {lines} lines — production is basically a staging environment anyway ({seconds}s).',
          'Ah yes, the classic "{seconds}-second vibes check" on a {lines}-line AI PR. Really {action}?',
          'Even the LLM spent longer hallucinating these {lines} lines than you spent reading them ({seconds}s).',
          '10-line PR: 45 comments about variable naming. {lines}-line PR: {seconds}s and "LGTM 🚀". Classic.'
        ],
        scrollFast: [
          'You must be a super-fast reader. Like, Guinness Book of World Records fast.',
          'Impressive technique: if you scroll fast enough, the bugs blur into clean code.',
          'Ah, the "absorb architecture via peripheral vision at 60fps" method. Classic.',
          'Scanning code at warp speed — compilers hate this one weird trick.'
        ],
        readDescription: [
          'Who needs context? Reading the PR description is purely for mortals.',
          'Skipping the description entirely. Bold of you to assume the code explains *why* it exists.',
          'The author wrote a whole description on Overview, and you chose vibes instead.'
        ],
        niceReview: [
          'Wait — you actually read the diff ({seconds}s, {filesViewed} files)? I\'m honestly speechless.',
          'Look at you, doing real engineering ({seconds}s). I have nothing sarcastic left to say.',
          'Actual human review detected ({seconds}s). Rare sighting in the wild.'
        ],
        unresolvedComments: [
          '{unresolvedCount} unresolved comments ({botUnresolvedCount} from bots), and we\'re just pretending they don\'t exist? Bold.',
          'The AI bot left {botUnresolvedCount} comments and you resolved zero. Peak human-AI collaboration.',
          '{unresolvedCount} open threads still waiting for a reply. Sure, let\'s {action} and pray.'
        ],
        uncheckedChecklist: [
          'Zero checkboxes ticked? Love a PR template treated as pure modern art ({uncheckedTasks} unchecked).',
          '{uncheckedTasks} unchecked checklist items. I\'m sure "tested locally" was implied spiritually.'
        ]
      }
    },
    speedReader: {
      id: 'speedReader',
      name: 'Speed-Reader Roast',
      tagline: 'Pure awe at your supernatural reading velocity.',
      messages: {
        approveMerge: [
          'You must be a super-fast reader — {lines} lines absorbed in {seconds}s! Really {action}?',
          'At {lines} lines per {seconds}s, you could read War and Peace before your coffee cools. {actionLabel}?',
          'Photographic memory activated: {lines} lines processed in {seconds}s flat. Sure about {action}?',
          'Blink-and-approve world championship: {seconds}s for {lines} lines. Lock in your {action}?'
        ],
        scrollFast: [
          'You must be a super-fast reader! My eyeballs are dizzy just watching your scrollbar.',
          'Whoa — 1,000 lines per second! Did you install a neural link or just oil the scroll wheel?',
          'Speed-reading champion detected. Mind slowing down to mortal velocity for a sec?'
        ],
        readDescription: [
          'Too fast for the PR description? Even speed-readers check the cover before the plot.',
          'Zoomed straight past Overview! There\'s a real description waiting back there.'
        ],
        niceReview: [
          'Took your time ({seconds}s across {filesViewed} files) — proof that slowing down works!',
          'Mortal-speed thorough review ({seconds}s). Quality over velocity unlocked.'
        ],
        unresolvedComments: [
          'Read so fast you flew right past {unresolvedCount} unresolved comments ({botUnresolvedCount} from bots)!',
          'Speedrun alert: {unresolvedCount} open review comments still unresolved.'
        ],
        uncheckedChecklist: [
          'Too fast for checkboxes too? {uncheckedTasks} of {totalTasks} PR checklist items are still open.',
          'Wait — {uncheckedTasks} checklist boxes got left behind in your slipstream!'
        ]
      }
    },
    architect: {
      id: 'architect',
      name: 'Software Architect',
      tagline: 'Marek-style trade-offs, coupling, and production war stories.',
      messages: {
        approveMerge: [
          '{lines} lines in {seconds}s — did you check the failure modes, or just the indentation? Really {action}?',
          'In {seconds}s you approved {lines} lines of coupling we\'ll maintain for 5 years. Really {action}?',
          'Looks clean at 30,000 feet ({seconds}s / {lines} lines), but what happens when the downstream times out?',
          'It depends — mostly on whether anyone actually read these {lines} lines ({seconds}s). {actionLabel}?'
        ],
        scrollFast: [
          'Careful — hidden temporal coupling loves to hide right where you just scrolled past.',
          'Scrolling fast skips the edge cases, and production *always* finds the edge cases.'
        ],
        readDescription: [
          'Always read the "why" before the "how" — there\'s context waiting in the PR description.',
          'Architecture starts with intent. Peek at the PR description on Overview first!'
        ],
        niceReview: [
          'Thoughtful review ({seconds}s, {filesViewed} files). That\'s how technical debt stays out of main.',
          'Solid engineering discipline ({seconds}s). Your on-call rotation appreciates this.'
        ],
        unresolvedComments: [
          '{unresolvedCount} unresolved comments ({botUnresolvedCount} from bots) — open questions tend to become 3am pages.',
          'Before you {action}: {unresolvedCount} review threads are still unresolved.'
        ],
        uncheckedChecklist: [
          '{uncheckedTasks} of {totalTasks} verification checklist items aren\'t checked yet. Worth a quick sanity check?',
          'Template checklist still has {uncheckedTasks} unchecked items — migrations, tests, and rollback all good?'
        ]
      }
    },
    antiProxy: {
      id: 'antiProxy',
      name: 'No Meat-Proxy / LGTM Roast',
      tagline: 'Classic dev-community roasts for auto-approvers and rubber-stamp proxies.',
      messages: {
        approveMerge: [
          'Don\'t be a meat-proxy! You\'re an engineer, not a carbon-based `200 OK` auto-approve webhook ({seconds}s on {lines} lines).',
          '10-line PR: 45 comments and a design meeting. {lines}-line PR: {seconds}s and "LGTM 🚀". Really {action}?',
          'Compliance cosplay detected: AI wrote {lines} lines, CI turned green, and you spent {seconds}s clicking {action}.',
          'Congratulations, you\'re officially a passenger in your own codebase ({lines} lines in {seconds}s). Really {action}?',
          'LGTM = "Lord Guide This Migration" ({seconds}s on {lines} lines). Ship it and let Monday\'s on-call sort it out?',
          'If you auto-approve {lines} lines in {seconds}s, we could replace your review button with a 3-line cron job.',
          'Green CI means it compiled — not that {lines} unread lines won\'t melt production at 4:55 PM on Friday.',
          'Auto-approving every MR turns code review into shared blame in `git blame`. Spend more than {seconds}s first?'
        ],
        scrollFast: [
          'Classic senior-dev poker face: scrolling aggressively at 60fps, nodding slowly, preparing to type "LGTM, nice refactor!"',
          'You\'re scrolling so fast you\'re basically a human `git merge --no-verify`.',
          'Eyes glazed over at line 12? Slow down before you rubber-stamp a recursive infinite loop.',
          'Scrolling past 400 lines thinking "I ain\'t reading all that, CI is green" — we see you!'
        ],
        readDescription: [
          'Skipping the PR description to hit Approve faster? Don\'t be a blind auto-approve proxy — read the "why" first.',
          'No description read yet — sure you want to co-sign a diff without knowing what problem it solves?'
        ],
        niceReview: [
          'Not a rubber-stamp proxy! Real human review detected ({seconds}s across {filesViewed} files). Respect.',
          'You actually read the code ({seconds}s) instead of just typing "LGTM 🚀". Your team owes you coffee.'
        ],
        unresolvedComments: [
          'The AI bots left {botUnresolvedCount} unresolved comments and you\'re clicking {action} anyway. The bots: "Am I a joke to you?"',
          '{unresolvedCount} open threads still unresolved — ignoring them now just turns them into a post-mortem ticket later.',
          'Rubber-stamping past {unresolvedCount} unresolved comments ({botUnresolvedCount} from bots)? Bold compliance cosplay.'
        ],
        uncheckedChecklist: [
          '{uncheckedTasks} of {totalTasks} checklist boxes unchecked — "tested locally" was clearly approved in spirit only.',
          'PR template has {uncheckedTasks} unchecked items. Sure you want to co-sign a blank checklist?'
        ]
      }
    },
    philosophical: {
      id: 'philosophical',
      name: 'Philosophical & Reflective',
      tagline: 'Quiet Stoic and craftsmanship reflections on attention, ownership, and time.',
      messages: {
        approveMerge: [
          'If nobody reads these {lines} lines before they enter main, who truly understands the system anymore? ({seconds}s — really {action}?)',
          'To {action} in {seconds}s what a machine wrote in seconds is to inherit a house you never walked through ({lines} lines).',
          'Speed is often the illusion of progress; the real cost is paid later in silence ({seconds}s on {lines} lines). Really {action}?',
          'When machines write faster than humans think, attention becomes the rarest craft of all. Spend a moment more before you {action}?',
          'You are not merely clicking {action} on {lines} lines — you are signing a quiet contract with your future self ({seconds}s).',
          'Code is read far more often than it is written, unless nobody reads it at all. {lines} lines in {seconds}s — really {action}?'
        ],
        scrollFast: [
          'Fast scrolling feels like moving forward, yet little is truly seen. Pause for a breath.',
          'The eye can skim a thousand lines and still miss the single assumption that matters.',
          'Haste is the enemy of clarity — let one function settle before moving to the next.'
        ],
        readDescription: [
          'Every diff is an answer to a question. The PR description holds the question.',
          'Without knowing the intent, we can only judge the syntax. Take a brief look at Overview first.'
        ],
        niceReview: [
          'Presence over velocity ({seconds}s across {filesViewed} files). Good craft is quiet, deliberate, and rare.',
          'Thank you for giving this change real attention ({seconds}s). Systems stay sane because someone cared enough to look.'
        ],
        unresolvedComments: [
          '{unresolvedCount} unanswered questions do not vanish when merged — they simply wait for a less convenient hour.',
          'Even an imperfect bot ({botUnresolvedCount} open notes) can point at a blind spot. Worth a glance before you {action}?'
        ],
        uncheckedChecklist: [
          'A checklist left unchecked ({uncheckedTasks} of {totalTasks}) is a quiet bet against Murphy\'s Law.',
          'Rituals like checklists exist because memory is fragile ({uncheckedTasks} unchecked). Still {action}?'
        ]
      }
    }
  };

  const DEFAULT_MESSAGES = HUMOR_PACKS.playful.messages;

  const DEFAULT_SETTINGS = {
    enabled: true,
    observeOnly: false,
    humorPack: 'playful',
    nudgeOnApprove: true,
    nudgeOnMerge: true,
    nudgeOnUnresolvedComments: true,
    nudgeOnUncheckedChecklist: true,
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
    messages: cloneMessages(DEFAULT_MESSAGES)
  };

  function cloneMessages(msgs) {
    return {
      approveMerge: msgs.approveMerge.slice(),
      scrollFast: msgs.scrollFast.slice(),
      readDescription: msgs.readDescription.slice(),
      niceReview: msgs.niceReview.slice(),
      unresolvedComments: msgs.unresolvedComments.slice(),
      uncheckedChecklist: msgs.uncheckedChecklist.slice()
    };
  }

  function getPackMessages(packId) {
    const pack = HUMOR_PACKS[packId] || HUMOR_PACKS.playful;
    return cloneMessages(pack.messages);
  }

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
    const packId =
      typeof src.humorPack === 'string' && (HUMOR_PACKS[src.humorPack] || src.humorPack === 'custom')
        ? src.humorPack
        : DEFAULT_SETTINGS.humorPack;
    const baseMsgs = HUMOR_PACKS[packId] ? HUMOR_PACKS[packId].messages : DEFAULT_MESSAGES;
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
      humorPack: packId,
      nudgeOnApprove:
        src.nudgeOnApprove !== undefined
          ? Boolean(src.nudgeOnApprove)
          : DEFAULT_SETTINGS.nudgeOnApprove,
      nudgeOnMerge:
        src.nudgeOnMerge !== undefined ? Boolean(src.nudgeOnMerge) : DEFAULT_SETTINGS.nudgeOnMerge,
      nudgeOnUnresolvedComments:
        src.nudgeOnUnresolvedComments !== undefined
          ? Boolean(src.nudgeOnUnresolvedComments)
          : DEFAULT_SETTINGS.nudgeOnUnresolvedComments,
      nudgeOnUncheckedChecklist:
        src.nudgeOnUncheckedChecklist !== undefined
          ? Boolean(src.nudgeOnUncheckedChecklist)
          : DEFAULT_SETTINGS.nudgeOnUncheckedChecklist,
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
        approveMerge: sanitizeStringArray(rawMsgs.approveMerge, baseMsgs.approveMerge),
        scrollFast: sanitizeStringArray(rawMsgs.scrollFast, baseMsgs.scrollFast),
        readDescription: sanitizeStringArray(rawMsgs.readDescription, baseMsgs.readDescription),
        niceReview: sanitizeStringArray(rawMsgs.niceReview, baseMsgs.niceReview),
        unresolvedComments: sanitizeStringArray(
          rawMsgs.unresolvedComments,
          baseMsgs.unresolvedComments
        ),
        uncheckedChecklist: sanitizeStringArray(
          rawMsgs.uncheckedChecklist,
          baseMsgs.uncheckedChecklist
        )
      }
    };
  }

  function parseImportedHumorPack(jsonText) {
    let parsed;
    try {
      parsed = typeof jsonText === 'string' ? JSON.parse(jsonText) : jsonText;
    } catch {
      return null;
    }
    if (!parsed || typeof parsed !== 'object') return null;
    const msgs = parsed.messages && typeof parsed.messages === 'object' ? parsed.messages : parsed;
    const keys = [
      'approveMerge',
      'scrollFast',
      'readDescription',
      'niceReview',
      'unresolvedComments',
      'uncheckedChecklist'
    ];
    const hasAtLeastOne = keys.some((k) => Array.isArray(msgs[k]) && msgs[k].length > 0);
    if (!hasAtLeastOne) return null;

    const base = DEFAULT_MESSAGES;
    const normalized = {};
    for (const k of keys) {
      normalized[k] = sanitizeStringArray(msgs[k], base[k]);
    }
    return {
      name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : 'Custom Pack',
      messages: normalized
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
    HUMOR_PACKS,
    DEFAULT_MESSAGES,
    DEFAULT_SETTINGS,
    getPackMessages,
    parseImportedHumorPack,
    normalizeSettings,
    prunePrStatsMap,
    pruneOverrideLog,
    normalizeOriginPattern
  };
});
