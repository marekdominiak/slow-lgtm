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

  const NOISY_FILE_PATTERNS = [
    /(^|\/)package-lock\.json$/i,
    /(^|\/)yarn\.lock$/i,
    /(^|\/)pnpm-lock\.yaml$/i,
    /(^|\/)bun\.lockb?$/i,
    /(^|\/)cargo\.lock$/i,
    /(^|\/)go\.sum$/i,
    /(^|\/)poetry\.lock$/i,
    /(^|\/)gemfile\.lock$/i,
    /(^|\/)composer\.lock$/i,
    /(^|\/)podfile\.lock$/i,
    /\.min\.(js|css)$/i,
    /\.map$/i,
    /\.snap$/i,
    /(^|\/)(dist|vendor|node_modules)\//i
  ];

  function isNoisyFilePath(filePath) {
    if (typeof filePath !== 'string' || !filePath.trim()) return false;
    const normalized = filePath.trim().replace(/\\/g, '/');
    return NOISY_FILE_PATTERNS.some((re) => re.test(normalized));
  }

  function computeEffectiveLines({
    additions = 0,
    deletions = 0,
    noisyAdditions = 0,
    noisyDeletions = 0,
    deletionWeight = 0.3
  } = {}) {
    const safeAdd = Math.max(0, Number(additions) || 0);
    const safeDel = Math.max(0, Number(deletions) || 0);
    const safeNoisyAdd = Math.min(safeAdd, Math.max(0, Number(noisyAdditions) || 0));
    const safeNoisyDel = Math.min(safeDel, Math.max(0, Number(noisyDeletions) || 0));
    const weight = Math.min(1, Math.max(0, Number(deletionWeight)));

    const realAdd = safeAdd - safeNoisyAdd;
    const realDel = safeDel - safeNoisyDel;
    const noisyCredit = (safeNoisyAdd + safeNoisyDel * weight) * 0.1;

    return Math.round(realAdd + realDel * weight + noisyCredit);
  }

  function computeRequiredSeconds(effectiveLines, settings) {
    const lines = Math.max(0, Number(effectiveLines) || 0);
    const minLines = settings && Number.isFinite(settings.minLinesToNudge) ? settings.minLinesToNudge : 15;
    if (lines < minLines) return 0;

    const secondsPerLine = settings && Number.isFinite(settings.secondsPerLine) ? settings.secondsPerLine : 0.35;
    const minSeconds = settings && Number.isFinite(settings.minSeconds) ? settings.minSeconds : 15;
    const maxSeconds = settings && Number.isFinite(settings.maxSeconds) ? settings.maxSeconds : 240;

    // Gentle sublinear taper above 250 effective lines so huge refactors stay realistic
    const taperedLines = lines <= 250 ? lines : 250 + Math.sqrt((lines - 250) * 80);
    const raw = taperedLines * secondsPerLine;
    return Math.round(Math.min(maxSeconds, Math.max(minSeconds, raw)));
  }

  function extractSubstantiveDescription(rawText) {
    if (typeof rawText !== 'string') {
      return { text: '', charCount: 0, isSubstantive: false, preview: '' };
    }
    // Strip HTML comments (common in PR templates)
    let cleaned = rawText.replace(/<!--[\s\S]*?-->/g, ' ');
    // Drop boilerplate empty checklist lines and generic template headers
    const lines = cleaned
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => {
        if (!line) return false;
        if (/^[-*]\s*\[\s\]\s*/.test(line)) return false;
        if (
          /^#{1,6}\s*(description|summary|changes|checklist|testing|how has this been tested|type of change|screenshots|related issues?)\s*:?$/i.test(
            line
          )
        ) {
          return false;
        }
        if (/^(n\/a|none|tbd|wip|\.+|-+)$/i.test(line)) return false;
        return true;
      });

    cleaned = lines.join(' ').replace(/\s+/g, ' ').trim();
    const preview = cleaned.length > 180 ? `${cleaned.slice(0, 177).trim()}...` : cleaned;
    return {
      text: cleaned,
      charCount: cleaned.length,
      isSubstantive: cleaned.length > 0,
      preview
    };
  }

  function createActiveTimer({
    idleTimeoutMs = 25000,
    unfocusedGraceMs = 35000,
    initialDiffMs = 0,
    initialOverviewMs = 0,
    now = Date.now()
  } = {}) {
    let visible = true;
    let focused = true;
    let onDiff = false;
    let lastActivityAt = now;
    let lastTickAt = now;
    let diffActiveMs = Math.max(0, Number(initialDiffMs) || 0);
    let overviewActiveMs = Math.max(0, Number(initialOverviewMs) || 0);
    let activeNow = true;

    function isEngaged(ts) {
      if (!visible) return false;
      const limit = focused ? idleTimeoutMs : Math.max(idleTimeoutMs, unfocusedGraceMs);
      return ts - lastActivityAt <= limit;
    }

    function advance(ts) {
      const dt = Math.max(0, Math.min(5000, ts - lastTickAt));
      lastTickAt = ts;
      activeNow = isEngaged(ts);
      if (!activeNow || dt === 0) return { dt: 0, active: false };

      if (onDiff) {
        diffActiveMs += dt;
      } else {
        overviewActiveMs += dt;
      }
      return { dt, active: true };
    }

    return {
      tick(ts = Date.now()) {
        return advance(ts);
      },
      recordActivity(ts = Date.now()) {
        advance(ts);
        lastActivityAt = ts;
        activeNow = visible;
      },
      setVisible(isVis, ts = Date.now()) {
        advance(ts);
        visible = Boolean(isVis);
        if (visible) {
          lastTickAt = ts;
        }
      },
      setFocused(isFoc, ts = Date.now()) {
        advance(ts);
        focused = Boolean(isFoc);
      },
      setOnDiff(isDiff, ts = Date.now()) {
        advance(ts);
        onDiff = Boolean(isDiff);
      },
      setIdleTimeoutMs(ms) {
        if (Number.isFinite(ms) && ms >= 5000) {
          idleTimeoutMs = ms;
          unfocusedGraceMs = Math.max(ms, ms + 10000);
        }
      },
      getSnapshot(ts = Date.now()) {
        return {
          diffActiveMs,
          overviewActiveMs,
          diffActiveSec: Math.floor(diffActiveMs / 1000),
          overviewActiveSec: Math.floor(overviewActiveMs / 1000),
          isActive: isEngaged(ts),
          visible,
          focused,
          onDiff
        };
      }
    };
  }

  function evaluateActionNudge({
    action,
    totalLines = 0,
    effectiveLines = 0,
    diffActiveMs = 0,
    overviewActiveMs = 0,
    settings,
    isOwnPr = false,
    isSnoozed = false,
    bypassActive = false
  }) {
    if (!settings || !settings.enabled) {
      return { shouldNudge: false, reason: 'disabled', requiredSeconds: 0, activeSeconds: 0 };
    }
    if (settings.observeOnly) {
      return { shouldNudge: false, reason: 'observe_only', requiredSeconds: 0, activeSeconds: 0 };
    }
    if (isSnoozed) {
      return { shouldNudge: false, reason: 'repo_snoozed', requiredSeconds: 0, activeSeconds: 0 };
    }
    if (bypassActive) {
      return { shouldNudge: false, reason: 'bypass_active', requiredSeconds: 0, activeSeconds: 0 };
    }
    if (action === 'approve' && !settings.nudgeOnApprove) {
      return { shouldNudge: false, reason: 'approve_disabled', requiredSeconds: 0, activeSeconds: 0 };
    }
    if (action === 'merge' && !settings.nudgeOnMerge) {
      return { shouldNudge: false, reason: 'merge_disabled', requiredSeconds: 0, activeSeconds: 0 };
    }
    if (action === 'merge' && isOwnPr && settings.skipOwnPrMerge) {
      return { shouldNudge: false, reason: 'own_pr_merge', requiredSeconds: 0, activeSeconds: 0 };
    }

    const requiredSeconds = computeRequiredSeconds(effectiveLines, settings);
    // Give full weight to diff time; if user never visited diff, overview time does not bail them out.
    const diffSec = Math.floor(Math.max(0, diffActiveMs) / 1000);
    const overviewBonus = diffSec > 0 ? Math.min(15, Math.floor(Math.max(0, overviewActiveMs) / 1000 * 0.25)) : 0;
    const activeSeconds = diffSec + overviewBonus;

    if (requiredSeconds <= 0) {
      return { shouldNudge: false, reason: 'below_min_lines', requiredSeconds: 0, activeSeconds, totalLines };
    }
    if (activeSeconds >= requiredSeconds) {
      return { shouldNudge: false, reason: 'threshold_met', requiredSeconds, activeSeconds, totalLines };
    }

    return {
      shouldNudge: true,
      reason: 'below_threshold',
      requiredSeconds,
      activeSeconds,
      shortfallSeconds: requiredSeconds - activeSeconds,
      totalLines
    };
  }

  function isNiceReviewQualified({
    effectiveLines = 0,
    diffActiveMs = 0,
    dwelledFilesCount = 0,
    priorViewedFilesCount = 0,
    totalFiles = 0,
    commentsLeft = 0,
    settings
  }) {
    if (!settings || !settings.enabled || !settings.niceReviewBadgeEnabled) return false;
    const requiredSeconds = computeRequiredSeconds(effectiveLines, settings);
    if (requiredSeconds <= 0) return false;
    const diffActiveSec = Math.floor(Math.max(0, diffActiveMs) / 1000);
    if (diffActiveSec < requiredSeconds) return false;

    const coveredFiles = dwelledFilesCount + priorViewedFilesCount;
    if (commentsLeft > 0) return true;
    if (totalFiles <= 0) return true;

    const minFiles = Math.min(totalFiles, Math.max(1, Math.ceil(totalFiles * 0.4)));
    return coveredFiles >= minFiles;
  }

  function shouldShowDescriptionNudge({
    hasSubstantiveDescription,
    descriptionChars,
    overviewActiveMs,
    onDiff,
    alreadyShown,
    settings
  }) {
    if (!settings || !settings.enabled || settings.observeOnly || !settings.descriptionNudgeEnabled) {
      return false;
    }
    if (!onDiff || alreadyShown) return false;
    if (!hasSubstantiveDescription) return false;
    if (descriptionChars < (settings.descriptionMinChars || 40)) return false;

    const minDwellMs = (settings.descriptionDwellSec || 4) * 1000;
    return overviewActiveMs < minDwellMs;
  }

  return {
    isNoisyFilePath,
    computeEffectiveLines,
    computeRequiredSeconds,
    extractSubstantiveDescription,
    createActiveTimer,
    evaluateActionNudge,
    isNiceReviewQualified,
    shouldShowDescriptionNudge
  };
});
