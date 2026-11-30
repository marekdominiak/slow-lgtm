(function () {
  'use strict';

  const RN = globalThis.ReviewNudge;
  if (!RN) return;

  // Prevent double initialization if dynamically re-injected
  if (globalThis.__REVIEW_NUDGE_LOADED__) return;
  globalThis.__REVIEW_NUDGE_LOADED__ = true;

  const hasChromeStorage =
    typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;

  async function storageGet(keys) {
    if (hasChromeStorage) {
      return chrome.storage.local.get(keys);
    }
    const result = {};
    for (const key of Array.isArray(keys) ? keys : [keys]) {
      try {
        const raw = localStorage.getItem(key);
        if (raw) result[key] = JSON.parse(raw);
      } catch {
        // ignore
      }
    }
    return result;
  }

  async function storageSet(items) {
    if (hasChromeStorage) {
      return chrome.storage.local.set(items);
    }
    for (const [key, val] of Object.entries(items)) {
      try {
        localStorage.setItem(key, JSON.stringify(val));
      } catch {
        // ignore
      }
    }
  }

  const overlay = RN.createOverlayController(document);
  const rotator = RN.createMessageRotator();

  let settings = RN.normalizeSettings(RN.DEFAULT_SETTINGS);
  let route = null;
  let timer = null;
  let scrollMonitor = RN.createScrollMonitor();

  let prRecord = null;
  let diffMeta = {
    additions: 0,
    deletions: 0,
    effectiveLines: 0,
    totalLines: 0,
    totalFiles: 0
  };
  let authorInfo = { viewer: '', author: '', isOwnPr: false };
  let unresolvedMeta = { totalUnresolved: 0, botUnresolved: 0, humanUnresolved: 0, botNames: [] };
  let checklistMeta = { totalTasks: 0, checkedTasks: 0, uncheckedTasks: 0, uncheckedLabels: [] };

  // Per-file dwell tracking keyed by file path (survives DOM virtualization)
  const visibleFilePaths = new Set();
  const fileDwellMs = new Map();
  const priorViewedPaths = new Set();
  let recentViewedClicks = [];
  let intersectionObserver = null;

  // Safe pass-through state (10-second window after "I really reviewed it")
  let bypassUntil = 0;
  let lastUrl = location.href;
  let tickIntervalId = null;
  let persistCounter = 0;
  let niceBadgeShownThisLoad = false;
  let descriptionNudgeTimerId = null;

  function isRepoSnoozed(repoKey) {
    if (!repoKey || !settings.snoozedRepos) return false;
    return settings.snoozedRepos.includes(repoKey.toLowerCase());
  }

  async function loadSettings() {
    const data = await storageGet([RN.STORAGE_KEYS.SETTINGS]);
    settings = RN.normalizeSettings(data[RN.STORAGE_KEYS.SETTINGS]);
    applySettingsToControllers();
  }

  function applySettingsToControllers() {
    if (timer) {
      timer.setIdleTimeoutMs(settings.idleTimeoutSec * 1000);
    }
    scrollMonitor.configure({
      speedThresholdVhPerSec: settings.scrollSpeedVhPerSec,
      sustainedMs: settings.scrollSustainedMs,
      cooldownMs: settings.scrollCooldownSec * 1000,
      maxNudgesPerPr: settings.maxScrollNudgesPerPr
    });
  }

  async function loadPrRecord(prKey) {
    const data = await storageGet([RN.STORAGE_KEYS.PR_STATS]);
    const map = data[RN.STORAGE_KEYS.PR_STATS] || {};
    const existing = map[prKey];
    if (existing && typeof existing === 'object') {
      return {
        prKey,
        repo: existing.repo || (route && route.repo) || '',
        platform: existing.platform || (route && route.platform) || 'github',
        diffActiveMs: Number(existing.diffActiveMs) || 0,
        overviewActiveMs: Number(existing.overviewActiveMs) || 0,
        dwelledFiles: Array.isArray(existing.dwelledFiles) ? existing.dwelledFiles.slice() : [],
        commentsLeft: Number(existing.commentsLeft) || 0,
        descriptionNudgeShown: Boolean(existing.descriptionNudgeShown),
        niceBadgeShown: Boolean(existing.niceBadgeShown),
        cachedDescriptionText: typeof existing.cachedDescriptionText === 'string' ? existing.cachedDescriptionText : '',
        cachedDescriptionChars: Number(existing.cachedDescriptionChars) || 0,
        cachedAdditions: Number(existing.cachedAdditions) || 0,
        cachedDeletions: Number(existing.cachedDeletions) || 0,
        cachedTotalFiles: Number(existing.cachedTotalFiles) || 0,
        cachedUnresolved: existing.cachedUnresolved || null,
        cachedChecklist: existing.cachedChecklist || null,
        mutedForPr: Boolean(existing.mutedForPr),
        updatedAt: Date.now()
      };
    }

    return {
      prKey,
      repo: (route && route.repo) || '',
      platform: (route && route.platform) || 'github',
      diffActiveMs: 0,
      overviewActiveMs: 0,
      dwelledFiles: [],
      commentsLeft: 0,
      descriptionNudgeShown: false,
      niceBadgeShown: false,
      cachedDescriptionText: '',
      cachedDescriptionChars: 0,
      cachedAdditions: 0,
      cachedDeletions: 0,
      cachedTotalFiles: 0,
      cachedUnresolved: null,
      cachedChecklist: null,
      mutedForPr: false,
      updatedAt: Date.now()
    };
  }

  async function persistPrRecord() {
    if (!route || !prRecord || !timer) return;
    const snap = timer.getSnapshot();
    prRecord.diffActiveMs = snap.diffActiveMs;
    prRecord.overviewActiveMs = snap.overviewActiveMs;
    prRecord.dwelledFiles = getQualifiedDwelledFiles();
    prRecord.updatedAt = Date.now();

    const data = await storageGet([RN.STORAGE_KEYS.PR_STATS]);
    const map = Object.assign({}, data[RN.STORAGE_KEYS.PR_STATS] || {});
    map[route.prKey] = prRecord;
    await storageSet({
      [RN.STORAGE_KEYS.PR_STATS]: RN.prunePrStatsMap(map)
    });
  }

  async function logLocalOverride(entry) {
    const data = await storageGet([RN.STORAGE_KEYS.OVERRIDE_LOG]);
    const list = Array.isArray(data[RN.STORAGE_KEYS.OVERRIDE_LOG])
      ? data[RN.STORAGE_KEYS.OVERRIDE_LOG].slice()
      : [];
    list.push(entry);
    await storageSet({
      [RN.STORAGE_KEYS.OVERRIDE_LOG]: RN.pruneOverrideLog(list)
    });
  }

  function getQualifiedDwelledFiles() {
    const minMs = settings.fileDwellSec * 1000;
    const set = new Set((prRecord && prRecord.dwelledFiles) || []);
    for (const [path, ms] of fileDwellMs.entries()) {
      if (ms >= minMs) set.add(path);
    }
    return Array.from(set);
  }

  function refreshPageMetadata() {
    if (!route) return;
    const stats =
      route.platform === 'gitlab'
        ? RN.detectGitLabDiffStats(document)
        : RN.detectGitHubDiffStats(document);

    authorInfo = RN.detectViewerAndAuthor(route.platform, document);

    let additions = stats.additions;
    let deletions = stats.deletions;
    let totalFiles = stats.totalFiles;

    if (additions > 0 || deletions > 0) {
      prRecord.cachedAdditions = additions;
      prRecord.cachedDeletions = deletions;
    } else if (prRecord) {
      additions = prRecord.cachedAdditions || 0;
      deletions = prRecord.cachedDeletions || 0;
    }

    if (totalFiles > 0) {
      prRecord.cachedTotalFiles = totalFiles;
    } else if (prRecord) {
      totalFiles = prRecord.cachedTotalFiles || 0;
    }

    let noisyAdditions = 0;
    let noisyDeletions = 0;
    for (const file of stats.fileEntries) {
      if (file.viewed && !fileDwellMs.has(file.path)) {
        priorViewedPaths.add(file.path);
      }
      if (file.isGenerated || RN.isNoisyFilePath(file.path)) {
        noisyAdditions += file.additions;
        noisyDeletions += file.deletions;
      }
    }

    const effectiveLines = RN.computeEffectiveLines({
      additions,
      deletions,
      noisyAdditions,
      noisyDeletions,
      deletionWeight: settings.deletionWeight
    });

    diffMeta = {
      additions,
      deletions,
      totalLines: additions + deletions,
      effectiveLines,
      totalFiles
    };

    // Capture description if visible on Overview (or embedded in fixture)
    const rawDesc = RN.detectDescriptionText(route.platform, document);
    if (rawDesc) {
      const parsed = RN.extractSubstantiveDescription(rawDesc);
      if (parsed.charCount > 0 && prRecord) {
        prRecord.cachedDescriptionText = parsed.preview;
        prRecord.cachedDescriptionChars = parsed.charCount;
      }
    }

    // Detect unresolved comments (including AI bots) & PR/MR template checklists; cache across tabs
    const detectedUnresolved = RN.detectUnresolvedComments(route.platform, document, RN.isAiBotAuthor);
    if (detectedUnresolved.totalUnresolved > 0 || route.isOverview) {
      unresolvedMeta = detectedUnresolved;
      if (prRecord) prRecord.cachedUnresolved = detectedUnresolved;
    } else if (prRecord && prRecord.cachedUnresolved) {
      unresolvedMeta = prRecord.cachedUnresolved;
    }

    const detectedChecklist = RN.detectChecklistStatus(route.platform, document);
    if (detectedChecklist.totalTasks > 0 || route.isOverview) {
      checklistMeta = detectedChecklist;
      if (prRecord) prRecord.cachedChecklist = detectedChecklist;
    } else if (prRecord && prRecord.cachedChecklist) {
      checklistMeta = prRecord.cachedChecklist;
    }

    observeDiffFiles(stats.fileEntries);
  }

  function observeDiffFiles(fileEntries) {
    if (typeof IntersectionObserver === 'undefined') return;
    if (!intersectionObserver) {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            const path = entry.target.dataset.rnObservedPath;
            if (!path) continue;
            if (entry.isIntersecting && entry.intersectionRatio >= 0.15) {
              visibleFilePaths.add(path);
            } else {
              visibleFilePaths.delete(path);
            }
          }
        },
        { threshold: [0, 0.15, 0.5] }
      );
    }

    for (const item of fileEntries) {
      if (item.node && item.node.dataset.rnObservedPath !== item.path) {
        item.node.dataset.rnObservedPath = item.path;
        intersectionObserver.observe(item.node);
      }
    }
  }

  function checkDescriptionNudge() {
    if (!route || !prRecord || !timer) return;
    if (isRepoSnoozed(route.repoKey) || prRecord.mutedForPr) return;

    const snap = timer.getSnapshot();
    const hasDesc = prRecord.cachedDescriptionChars >= settings.descriptionMinChars;
    // Also detect inline data attribute hint on diff pages when Overview wasn't visited first
    const inlineDescEl = document.querySelector('[data-rn-description-hint]');
    const inlineDescText = inlineDescEl ? inlineDescEl.getAttribute('data-rn-description-hint') : '';
    const inlineParsed = inlineDescText ? RN.extractSubstantiveDescription(inlineDescText) : null;

    const descriptionChars = Math.max(
      prRecord.cachedDescriptionChars,
      inlineParsed ? inlineParsed.charCount : 0
    );
    const previewText =
      prRecord.cachedDescriptionText || (inlineParsed ? inlineParsed.preview : '');

    // If we landed straight on /files or /diffs with no Overview visit yet, gently remind even if description text isn't in DOM yet
    const directDiffLanding = route.isDiffView && snap.overviewActiveMs < settings.descriptionDwellSec * 1000;
    const substantiveKnown = hasDesc || (inlineParsed && inlineParsed.charCount >= settings.descriptionMinChars);
    const shouldNudge = RN.shouldShowDescriptionNudge({
      hasSubstantiveDescription: substantiveKnown || (directDiffLanding && !prRecord.cachedDescriptionText),
      descriptionChars: substantiveKnown ? descriptionChars : settings.descriptionMinChars,
      overviewActiveMs: snap.overviewActiveMs,
      onDiff: route.isDiffView,
      alreadyShown: prRecord.descriptionNudgeShown,
      settings
    });

    if (shouldNudge) {
      prRecord.descriptionNudgeShown = true;
      const msg = rotator.next('readDescription', settings.messages.readDescription);
      overlay.showToast({
        id: 'rn-description-nudge',
        tone: 'description',
        title: 'Review Nudge · Context First',
        message: msg,
        previewText: previewText ? `Preview: "${previewText}"` : '',
        ctaLabel: 'Read description',
        ctaHref: route.overviewUrl,
        autoHideMs: 14000
      });
      persistPrRecord();
    }
  }

  function updateStatusUi() {
    if (!route || !timer || !prRecord) return;
    if (!settings.enabled || !settings.showStatusPill) {
      overlay.updateStatusPill({ visible: false });
      return;
    }

    const snap = timer.getSnapshot();
    const requiredSec = RN.computeRequiredSeconds(diffMeta.effectiveLines, settings);
    const dwelled = getQualifiedDwelledFiles();
    const nice = RN.isNiceReviewQualified({
      effectiveLines: diffMeta.effectiveLines,
      diffActiveMs: snap.diffActiveMs,
      dwelledFilesCount: dwelled.length,
      priorViewedFilesCount: priorViewedPaths.size,
      totalFiles: diffMeta.totalFiles,
      commentsLeft: prRecord.commentsLeft,
      settings
    });

    if (isRepoSnoozed(route.repoKey)) {
      overlay.updateStatusPill({
        visible: true,
        state: 'snoozed',
        text: 'Review Nudge · snoozed',
        title: `Nudges snoozed for ${route.repo}`
      });
      return;
    }

    if (nice) {
      overlay.updateStatusPill({
        visible: true,
        state: 'nice',
        text: `✓ Nice review · ${RN.formatDuration(snap.diffActiveSec)}`,
        title: `Genuine review detected (${dwelled.length + priorViewedPaths.size}/${diffMeta.totalFiles || '?'} files)`
      });

      if (!prRecord.niceBadgeShown && !niceBadgeShownThisLoad && !settings.observeOnly) {
        prRecord.niceBadgeShown = true;
        niceBadgeShownThisLoad = true;
        const raw = rotator.next('niceReview', settings.messages.niceReview);
        const msg = RN.renderTemplate(raw, {
          seconds: snap.diffActiveSec,
          filesViewed: dwelled.length + priorViewedPaths.size,
          totalFiles: diffMeta.totalFiles || dwelled.length + priorViewedPaths.size
        });
        overlay.showToast({
          id: 'rn-nice-review',
          tone: 'nice',
          title: 'Nice Review',
          message: msg,
          autoHideMs: 7500
        });
        persistPrRecord();
      }
      return;
    }

    const state = snap.isActive ? 'tracking' : 'idle';
    const targetSuffix = requiredSec > 0 ? ` / ${RN.formatDuration(requiredSec)}` : '';
    const modePrefix = settings.observeOnly ? 'Observe · ' : '';
    const idleSuffix = snap.isActive ? '' : ' (paused)';

    overlay.updateStatusPill({
      visible: true,
      state,
      text: `${modePrefix}${RN.formatDuration(snap.diffActiveSec)}${targetSuffix}${idleSuffix}`,
      title: `Review Nudge — ${diffMeta.totalLines} lines (+${diffMeta.additions} −${diffMeta.deletions}), ${dwelled.length} files dwelled`
    });
  }

  function handleCommitInterception(event, classified) {
    if (!route || !timer || !prRecord || !classified) return;

    const now = Date.now();
    const snap = timer.getSnapshot(now);
    const evaluation = RN.evaluateActionNudge({
      action: classified.action,
      totalLines: diffMeta.totalLines,
      effectiveLines: diffMeta.effectiveLines,
      diffActiveMs: snap.diffActiveMs,
      overviewActiveMs: snap.overviewActiveMs,
      unresolvedComments: unresolvedMeta,
      checklist: checklistMeta,
      settings,
      isOwnPr: authorInfo.isOwnPr,
      isSnoozed: isRepoSnoozed(route.repoKey),
      isPrMuted: Boolean(prRecord && prRecord.mutedForPr),
      bypassActive: now < bypassUntil
    });

    if (!evaluation.shouldNudge) return;

    event.preventDefault();
    event.stopImmediatePropagation();

    const dwelledCount = getQualifiedDwelledFiles().length + priorViewedPaths.size;
    const actionVerb = classified.action === 'merge' ? 'merge' : 'approve';
    const actionLabel = classified.action === 'merge' ? 'Merge' : 'Approve';

    const category = evaluation.primaryCategory || 'approveMerge';
    const pool =
      (settings.messages && settings.messages[category]) || settings.messages.approveMerge;
    const template = rotator.next(category, pool);
    const rendered = RN.renderTemplate(template, {
      lines: diffMeta.totalLines,
      effectiveLines: diffMeta.effectiveLines,
      seconds: evaluation.activeSeconds,
      requiredSeconds: evaluation.requiredSeconds,
      action: actionVerb,
      actionLabel,
      filesViewed: dwelledCount,
      totalFiles: diffMeta.totalFiles || '?',
      unresolvedCount: evaluation.unresolvedCount || 0,
      botUnresolvedCount: evaluation.botUnresolvedCount || 0,
      uncheckedTasks: evaluation.uncheckedTasks || 0,
      totalTasks: evaluation.totalTasks || 0
    });

    const callouts = [];
    if (evaluation.unresolvedCount > 0 && settings.nudgeOnUnresolvedComments) {
      const botPart =
        evaluation.botUnresolvedCount > 0
          ? ` (${evaluation.botUnresolvedCount} from AI bots${unresolvedMeta.botNames.length ? `: ${unresolvedMeta.botNames.slice(0, 2).join(', ')}` : ''})`
          : '';
      callouts.push(
        `💬 ${evaluation.unresolvedCount} unresolved review ${evaluation.unresolvedCount === 1 ? 'comment' : 'comments'}${botPart}`
      );
    }
    if (evaluation.uncheckedTasks > 0 && settings.nudgeOnUncheckedChecklist && evaluation.triggers.includes('unchecked_checklist')) {
      callouts.push(
        `☑️ ${evaluation.uncheckedTasks} of ${evaluation.totalTasks} PR checklist items still unchecked`
      );
    }

    const originalTarget = classified.element;

    overlay.showConfirmModal({
      actionLabel,
      message: rendered,
      linesChanged: diffMeta.totalLines,
      activeSecondsFormatted: RN.formatDuration(evaluation.activeSeconds),
      requiredSecondsFormatted: RN.formatDuration(evaluation.requiredSeconds),
      filesViewedText:
        diffMeta.totalFiles > 0 ? `${dwelledCount} / ${diffMeta.totalFiles}` : `${dwelledCount}`,
      callouts,
      onLookAgain: () => {
        // Gentle nudge: if user is on Overview, nothing forced; stays completely non-blocking.
      },
      onProceed: async () => {
        bypassUntil = Date.now() + 10000;
        await logLocalOverride({
          timestamp: Date.now(),
          prKey: route.prKey,
          repo: route.repo,
          platform: route.platform,
          action: classified.action,
          totalLines: diffMeta.totalLines,
          effectiveLines: diffMeta.effectiveLines,
          activeSeconds: evaluation.activeSeconds,
          requiredSeconds: evaluation.requiredSeconds
        });

        // Safe pass-through: only re-trigger if element is still connected and enabled
        if (
          originalTarget &&
          originalTarget.isConnected &&
          !originalTarget.disabled &&
          typeof originalTarget.click === 'function'
        ) {
          originalTarget.click();
        } else {
          overlay.showToast({
            id: 'rn-bypass-cleared',
            tone: 'info',
            title: 'Review Nudge · Cleared',
            message: `You're cleared for 10 seconds — click ${actionLabel} again to proceed.`,
            autoHideMs: 5000
          });
        }
      },
      onSkipPr: async () => {
        if (prRecord) {
          prRecord.mutedForPr = true;
          await persistPrRecord();
        }
        bypassUntil = Date.now() + 10000;
        updateStatusUi();
        if (
          originalTarget &&
          originalTarget.isConnected &&
          !originalTarget.disabled &&
          typeof originalTarget.click === 'function'
        ) {
          originalTarget.click();
        }
      }
    });
  }

  function onWindowClickCapture(event) {
    if (!route || !settings.enabled) return;
    // Ignore clicks coming from our own Shadow DOM UI
    if (event.target && event.target.id === 'review-nudge-shadow-host') return;

    // Suppress scroll velocity spike right after file-tree or anchor clicks
    if (event.target && typeof event.target.closest === 'function' && event.target.closest('a, [role="treeitem"]')) {
      scrollMonitor.suppressProgrammaticJump(Date.now());
    }

    // Track comment submissions & rapid "Viewed" spam
    if (event.target && typeof event.target.closest === 'function') {
      const viewedInput = event.target.closest(
        'input.js-reviewed-checkbox, [data-testid="file-reviewed-checkbox"]'
      );
      if (viewedInput) {
        const now = Date.now();
        recentViewedClicks = recentViewedClicks.filter((ts) => now - ts < 5000);
        recentViewedClicks.push(now);
        // Only grant instant file credit when user isn't spam-checking >= 5 files in 5 seconds
        if (recentViewedClicks.length < 5) {
          const fileNode = viewedInput.closest('[data-rn-observed-path]');
          if (fileNode && fileNode.dataset.rnObservedPath) {
            fileDwellMs.set(fileNode.dataset.rnObservedPath, settings.fileDwellSec * 1000);
          }
        }
      }

      const commentBtn = event.target.closest('button[type="submit"]');
      if (commentBtn && /add single comment|start a review|comment/i.test(commentBtn.textContent || '')) {
        if (prRecord) prRecord.commentsLeft += 1;
      }
    }

    const classified = RN.classifyClick(route.platform, event.target, document);
    if (classified) {
      handleCommitInterception(event, classified);
    }
  }

  function onWindowKeydownCapture(event) {
    if (!route || !settings.enabled) return;
    if (event.target && event.target.id === 'review-nudge-shadow-host') return;

    // Suppress scroll spikes on End/Home/PageDown/Find jumps
    if (['End', 'Home', 'PageDown', 'PageUp'].includes(event.key) || ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f')) {
      scrollMonitor.suppressProgrammaticJump(Date.now());
    }

    const classified = RN.classifyKeydownCommit(route.platform, event, document);
    if (classified) {
      handleCommitInterception(event, classified);
    }
  }

  function onWindowScroll() {
    if (!route || !timer || !prRecord) return;
    const now = Date.now();
    timer.recordActivity(now);

    if (!route.isDiffView || !settings.enabled || settings.observeOnly || !settings.scrollNudgeEnabled) {
      return;
    }
    if (isRepoSnoozed(route.repoKey) || prRecord.mutedForPr) return;

    const snap = timer.getSnapshot(now);
    const requiredSec = RN.computeRequiredSeconds(diffMeta.effectiveLines, settings);
    const thresholdMet = requiredSec === 0 || snap.diffActiveSec >= requiredSec;

    const res = scrollMonitor.onScroll({
      scrollY: window.scrollY || document.documentElement.scrollTop || 0,
      viewportHeight: window.innerHeight || 800,
      now,
      enabled: true,
      thresholdMet
    });

    if (res.triggered) {
      const msg = rotator.next('scrollFast', settings.messages.scrollFast);
      overlay.showToast({
        id: 'rn-scroll-nudge',
        tone: 'scroll',
        title: `Review Nudge · ${res.speedVhPerSec} screens/sec`,
        message: msg,
        autoHideMs: 7000
      });
    }
  }

  function onActivity() {
    if (timer) timer.recordActivity(Date.now());
  }

  function onVisibilityChange() {
    if (timer) timer.setVisible(document.visibilityState === 'visible', Date.now());
    updateStatusUi();
  }

  function onWindowFocus() {
    if (timer) timer.setFocused(true, Date.now());
  }

  function onWindowBlur() {
    if (timer) timer.setFocused(false, Date.now());
  }

  function onHashChange() {
    scrollMonitor.suppressProgrammaticJump(Date.now());
  }

  function startTickLoop() {
    if (tickIntervalId) clearInterval(tickIntervalId);
    tickIntervalId = setInterval(() => {
      if (!route || !timer) return;

      // Detect SPA route changes on GitHub/GitLab
      if (location.href !== lastUrl) {
        lastUrl = location.href;
        activateForCurrentUrl();
        return;
      }

      const now = Date.now();
      const { dt, active } = timer.tick(now);

      if (active && dt > 0 && route.isDiffView) {
        for (const path of visibleFilePaths) {
          fileDwellMs.set(path, (fileDwellMs.get(path) || 0) + dt);
        }
      }

      persistCounter += 1;
      if (persistCounter % 5 === 0) {
        refreshPageMetadata();
        persistPrRecord();
      }
      updateStatusUi();
    }, 1000);
  }

  async function activateForCurrentUrl() {
    if (descriptionNudgeTimerId) {
      clearTimeout(descriptionNudgeTimerId);
      descriptionNudgeTimerId = null;
    }

    const nextRoute = RN.parseReviewUrl(location.href, document);
    if (!nextRoute) {
      route = null;
      overlay.updateStatusPill({ visible: false });
      return;
    }

    const samePr = route && route.prKey === nextRoute.prKey;
    route = nextRoute;

    if (!samePr) {
      visibleFilePaths.clear();
      fileDwellMs.clear();
      priorViewedPaths.clear();
      scrollMonitor.reset(0);
      niceBadgeShownThisLoad = false;

      prRecord = await loadPrRecord(route.prKey);
      for (const path of prRecord.dwelledFiles) {
        fileDwellMs.set(path, settings.fileDwellSec * 1000);
      }

      timer = RN.createActiveTimer({
        idleTimeoutMs: settings.idleTimeoutSec * 1000,
        initialDiffMs: prRecord.diffActiveMs,
        initialOverviewMs: prRecord.overviewActiveMs,
        now: Date.now()
      });
      timer.setVisible(document.visibilityState === 'visible', Date.now());
      timer.setFocused(typeof document.hasFocus === 'function' ? document.hasFocus() : true, Date.now());
    }

    timer.setOnDiff(route.isDiffView, Date.now());
    scrollMonitor.suppressProgrammaticJump(Date.now());
    refreshPageMetadata();
    updateStatusUi();

    if (route.isDiffView) {
      descriptionNudgeTimerId = setTimeout(() => {
        refreshPageMetadata();
        checkDescriptionNudge();
      }, 1400);
    }
  }

  function buildStatusReport() {
    if (!route || !timer || !prRecord) {
      return { active: false };
    }
    const snap = timer.getSnapshot();
    const requiredSeconds = RN.computeRequiredSeconds(diffMeta.effectiveLines, settings);
    const dwelled = getQualifiedDwelledFiles();
    const hooks = RN.probeHookHealth(route.platform, document);
    return {
      active: true,
      platform: route.platform,
      repo: route.repo,
      repoKey: route.repoKey,
      prId: route.prId,
      isDiffView: route.isDiffView,
      isOwnPr: authorInfo.isOwnPr,
      isSnoozed: isRepoSnoozed(route.repoKey),
      enabled: settings.enabled,
      observeOnly: settings.observeOnly,
      diffActiveSec: snap.diffActiveSec,
      overviewActiveSec: snap.overviewActiveSec,
      requiredSeconds,
      totalLines: diffMeta.totalLines,
      effectiveLines: diffMeta.effectiveLines,
      additions: diffMeta.additions,
      deletions: diffMeta.deletions,
      filesViewed: dwelled.length + priorViewedPaths.size,
      totalFiles: diffMeta.totalFiles,
      humorPack: settings.humorPack,
      unresolvedCount: unresolvedMeta.totalUnresolved,
      botUnresolvedCount: unresolvedMeta.botUnresolved,
      uncheckedTasks: checklistMeta.uncheckedTasks,
      totalTasks: checklistMeta.totalTasks,
      hooks
    };
  }

  // Listen for live settings updates & popup status queries
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes[RN.STORAGE_KEYS.SETTINGS]) {
        settings = RN.normalizeSettings(changes[RN.STORAGE_KEYS.SETTINGS].newValue);
        applySettingsToControllers();
        refreshPageMetadata();
        updateStatusUi();
      }
    });
  }

  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (!msg || typeof msg !== 'object') return false;
      if (msg.type === 'RN_GET_STATUS') {
        refreshPageMetadata();
        sendResponse(buildStatusReport());
        return false;
      }
      if (msg.type === 'RN_TOGGLE_SNOOZE' && route) {
        const list = new Set(settings.snoozedRepos || []);
        if (list.has(route.repoKey)) {
          list.delete(route.repoKey);
        } else {
          list.add(route.repoKey);
        }
        settings.snoozedRepos = Array.from(list);
        storageSet({ [RN.STORAGE_KEYS.SETTINGS]: settings }).then(() => {
          updateStatusUi();
          sendResponse(buildStatusReport());
        });
        return true;
      }
      return false;
    });
  }

  // Expose tiny debug hook for local fixtures / automated testing
  globalThis.__REVIEW_NUDGE_DEBUG__ = {
    getStatus: buildStatusReport,
    triggerScrollNudgeDemo: () => {
      const msg = rotator.next('scrollFast', settings.messages.scrollFast);
      overlay.showToast({
        id: 'rn-scroll-nudge',
        tone: 'scroll',
        title: 'Review Nudge · 4.8 screens/sec',
        message: msg,
        autoHideMs: 0
      });
    },
    triggerDescriptionNudgeDemo: () => {
      if (prRecord) prRecord.descriptionNudgeShown = false;
      checkDescriptionNudge();
    },
    triggerNiceReviewDemo: () => {
      if (timer) {
        const snap = timer.getSnapshot();
        const raw = rotator.next('niceReview', settings.messages.niceReview);
        const msg = RN.renderTemplate(raw, {
          seconds: Math.max(snap.diffActiveSec, 95),
          filesViewed: Math.max(diffMeta.totalFiles, 4),
          totalFiles: Math.max(diffMeta.totalFiles, 4)
        });
        overlay.updateStatusPill({
          visible: true,
          state: 'nice',
          text: `✓ Nice review · ${RN.formatDuration(Math.max(snap.diffActiveSec, 95))}`,
          title: 'Genuine review detected'
        });
        overlay.showToast({
          id: 'rn-nice-review',
          tone: 'nice',
          title: 'Nice Review',
          message: msg,
          autoHideMs: 0
        });
      }
    }
  };

  async function init() {
    await loadSettings();

    // Register capture-phase listeners on window so we run ahead of document/React/Vue handlers
    window.addEventListener('click', onWindowClickCapture, { capture: true });
    window.addEventListener('keydown', onWindowKeydownCapture, { capture: true });
    window.addEventListener('scroll', onWindowScroll, { passive: true });
    window.addEventListener('mousemove', onActivity, { passive: true });
    window.addEventListener('wheel', onActivity, { passive: true });
    window.addEventListener('pointerdown', onActivity, { passive: true });
    window.addEventListener('keydown', onActivity, { passive: true });
    document.addEventListener('selectionchange', onActivity);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', onWindowFocus);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('hashchange', onHashChange);
    window.addEventListener('popstate', () => {
      lastUrl = location.href;
      activateForCurrentUrl();
    });
    window.addEventListener('beforeunload', () => {
      persistPrRecord();
    });

    await activateForCurrentUrl();
    startTickLoop();
  }

  init();
})();
