'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { DEFAULT_SETTINGS } = require('../extension/src/core/config.js');
const H = require('../extension/src/core/heuristics.js');

test('isNoisyFilePath identifies lockfiles, minified assets, and dist folders', () => {
  assert.equal(H.isNoisyFilePath('package-lock.json'), true);
  assert.equal(H.isNoisyFilePath('apps/web/pnpm-lock.yaml'), true);
  assert.equal(H.isNoisyFilePath('backend/go.sum'), true);
  assert.equal(H.isNoisyFilePath('static/app.min.js'), true);
  assert.equal(H.isNoisyFilePath('__snapshots__/Card.test.tsx.snap'), true);
  assert.equal(H.isNoisyFilePath('dist/bundle.js'), true);
  assert.equal(H.isNoisyFilePath('src/billing/retryQueue.ts'), false);
  assert.equal(H.isNoisyFilePath('pkg/webhooks/ed25519.go'), false);
});

test('computeEffectiveLines discounts deletions and noisy files', () => {
  const eff = H.computeEffectiveLines({
    additions: 200,
    deletions: 100,
    noisyAdditions: 100,
    noisyDeletions: 0,
    deletionWeight: 0.3
  });
  // realAdd=100 + realDel*0.3=30 + noisyCredit(100*0.1)=10 => 140
  assert.equal(eff, 140);
});

test('computeRequiredSeconds skips tiny PRs, scales linearly then tapers, and clamps', () => {
  assert.equal(H.computeRequiredSeconds(10, DEFAULT_SETTINGS), 0);
  assert.equal(H.computeRequiredSeconds(20, DEFAULT_SETTINGS), DEFAULT_SETTINGS.minSeconds);
  // 100 * 0.35 = 35s
  assert.equal(H.computeRequiredSeconds(100, DEFAULT_SETTINGS), 35);
  // Above 250 lines uses soft sqrt taper, significantly less than naive linear
  const huge = H.computeRequiredSeconds(1200, DEFAULT_SETTINGS);
  assert.ok(huge > 100 && huge <= DEFAULT_SETTINGS.maxSeconds);
  assert.ok(huge < 1200 * DEFAULT_SETTINGS.secondsPerLine);
});

test('extractSubstantiveDescription strips HTML comments and PR template boilerplate', () => {
  const templateOnly = `
    <!-- Please describe your changes -->
    ## Description
    ## Checklist
    - [ ] Tests added
    - [ ] Docs updated
    N/A
  `;
  const emptyResult = H.extractSubstantiveDescription(templateOnly);
  assert.equal(emptyResult.charCount, 0);
  assert.equal(emptyResult.isSubstantive, false);

  const realDesc = `
    <!-- comment -->
    ## Summary
    Replaces cron retry worker with Postgres SKIP LOCKED outbox queue to stop duplicate Stripe charges.
    - [ ] Unchecked item
  `;
  const realResult = H.extractSubstantiveDescription(realDesc);
  assert.equal(realResult.isSubstantive, true);
  assert.ok(realResult.charCount > 60);
  assert.ok(realResult.preview.includes('Postgres SKIP LOCKED'));
});

test('createActiveTimer tracks visible active time, pauses on hidden or idle, allows unfocused side-by-side reading', () => {
  let now = 10000;
  const timer = H.createActiveTimer({
    idleTimeoutMs: 10000,
    unfocusedGraceMs: 20000,
    now
  });
  timer.setOnDiff(true, now);

  // Active on diff for 5s
  now += 5000;
  timer.tick(now);
  assert.equal(timer.getSnapshot(now).diffActiveSec, 5);

  // Unfocused (e.g. IDE on second monitor) but still visible within grace window
  timer.setFocused(false, now);
  now += 5000;
  timer.tick(now);
  assert.equal(timer.getSnapshot(now).diffActiveSec, 10);

  // Hidden tab stops accumulating time immediately
  timer.setVisible(false, now);
  now += 5000;
  timer.tick(now);
  assert.equal(timer.getSnapshot(now).diffActiveSec, 10);

  // Back visible + activity on Overview goes into overview bucket
  timer.setVisible(true, now);
  timer.setFocused(true, now);
  timer.setOnDiff(false, now);
  timer.recordActivity(now);
  now += 4000;
  timer.tick(now);
  assert.equal(timer.getSnapshot(now).overviewActiveSec, 4);
  assert.equal(timer.getSnapshot(now).diffActiveSec, 10);

  // Idle past timeout stops accumulating
  now += 15000;
  timer.tick(now);
  assert.equal(timer.getSnapshot(now).isActive, false);
});

test('evaluateActionNudge respects own-PR merge, thresholds, observe-only, and snooze', () => {
  const base = {
    action: 'merge',
    totalLines: 400,
    effectiveLines: 320,
    diffActiveMs: 8000,
    overviewActiveMs: 30000,
    settings: DEFAULT_SETTINGS,
    isOwnPr: false,
    isSnoozed: false,
    bypassActive: false
  };

  // Too fast -> nudges
  const res1 = H.evaluateActionNudge(base);
  assert.equal(res1.shouldNudge, true);
  assert.equal(res1.reason, 'below_threshold');

  // Author merging own PR -> skipped!
  const resOwn = H.evaluateActionNudge({ ...base, isOwnPr: true });
  assert.equal(resOwn.shouldNudge, false);
  assert.equal(resOwn.reason, 'own_pr_merge');

  // Never visited diff (0ms) despite 5 min on overview -> still nudges!
  const resZeroDiff = H.evaluateActionNudge({ ...base, diffActiveMs: 0, overviewActiveMs: 300000 });
  assert.equal(resZeroDiff.shouldNudge, true);
  assert.equal(resZeroDiff.activeSeconds, 0);

  // Met threshold -> left alone
  const resEnough = H.evaluateActionNudge({ ...base, diffActiveMs: 160000 });
  assert.equal(resEnough.shouldNudge, false);
  assert.equal(resEnough.reason, 'threshold_met');

  // Observe-only -> no nudge
  const resObserve = H.evaluateActionNudge({
    ...base,
    settings: { ...DEFAULT_SETTINGS, observeOnly: true }
  });
  assert.equal(resObserve.shouldNudge, false);
  assert.equal(resObserve.reason, 'observe_only');

  // Bypass window active -> lets click through
  const resBypass = H.evaluateActionNudge({ ...base, bypassActive: true });
  assert.equal(resBypass.shouldNudge, false);
  assert.equal(resBypass.reason, 'bypass_active');

  // PR muted ("Don't nudge on this PR") -> never plays middleman
  const resMuted = H.evaluateActionNudge({ ...base, isPrMuted: true });
  assert.equal(resMuted.shouldNudge, false);
  assert.equal(resMuted.reason, 'pr_muted');
});

test('isNiceReviewQualified requires threshold time and file coverage or comments', () => {
  // Enough time, 0 files dwelled out of 5 -> not yet
  assert.equal(
    H.isNiceReviewQualified({
      effectiveLines: 100,
      diffActiveMs: 40000,
      dwelledFilesCount: 0,
      totalFiles: 5,
      commentsLeft: 0,
      settings: DEFAULT_SETTINGS
    }),
    false
  );

  // Enough time and 2/5 files dwelled -> qualifies!
  assert.equal(
    H.isNiceReviewQualified({
      effectiveLines: 100,
      diffActiveMs: 40000,
      dwelledFilesCount: 2,
      totalFiles: 5,
      commentsLeft: 0,
      settings: DEFAULT_SETTINGS
    }),
    true
  );

  // Enough time and left a review comment -> qualifies!
  assert.equal(
    H.isNiceReviewQualified({
      effectiveLines: 100,
      diffActiveMs: 40000,
      dwelledFilesCount: 0,
      totalFiles: 5,
      commentsLeft: 1,
      settings: DEFAULT_SETTINGS
    }),
    true
  );
});

test('isAiBotAuthor detects AI review bots and bot badges without flagging humans', () => {
  assert.equal(H.isAiBotAuthor('copilot-pull-request-reviewer'), true);
  assert.equal(H.isAiBotAuthor('coderabbitai'), true);
  assert.equal(H.isAiBotAuthor('sonarcloud[bot]'), true);
  assert.equal(H.isAiBotAuthor('cursor-bugbot'), true);
  assert.equal(H.isAiBotAuthor('custom-reviewer', true), true);
  assert.equal(H.isAiBotAuthor('marek'), false);
  assert.equal(H.isAiBotAuthor('kasia-backend'), false);
});

test('evaluateChecklistWarning flags unchecked checklists but skips Type-of-change pickers', () => {
  const realChecklist = H.evaluateChecklistWarning({
    totalTasks: 4,
    checkedTasks: 1,
    uncheckedLabels: ['Migration tested on staging', 'Rollback plan verified', 'Alerts updated']
  });
  assert.equal(realChecklist.shouldWarn, true);
  assert.equal(realChecklist.uncheckedTasks, 3);

  const choiceList = H.evaluateChecklistWarning({
    totalTasks: 3,
    checkedTasks: 1,
    uncheckedLabels: ['Bug fix (non-breaking change)', 'Breaking change']
  });
  assert.equal(choiceList.shouldWarn, false);
  assert.equal(choiceList.skippedAsChoiceList, true);
});

test('evaluateActionNudge flags unresolved AI-bot comments and unchecked checklists even on own PR merge', () => {
  const resBot = H.evaluateActionNudge({
    action: 'merge',
    totalLines: 200,
    effectiveLines: 180,
    diffActiveMs: 200000,
    unresolvedComments: { totalUnresolved: 3, botUnresolved: 2 },
    checklist: { totalTasks: 3, checkedTasks: 3, uncheckedLabels: [] },
    settings: DEFAULT_SETTINGS,
    isOwnPr: true
  });
  assert.equal(resBot.shouldNudge, true);
  assert.equal(resBot.reason, 'unresolved_comments');
  assert.equal(resBot.primaryCategory, 'unresolvedComments');
  assert.equal(resBot.botUnresolvedCount, 2);

  const resChecklist = H.evaluateActionNudge({
    action: 'approve',
    totalLines: 200,
    effectiveLines: 180,
    diffActiveMs: 200000,
    unresolvedComments: { totalUnresolved: 0, botUnresolved: 0 },
    checklist: { totalTasks: 4, checkedTasks: 0, uncheckedLabels: ['Ran tests', 'Updated docs', 'Checked logs', 'Tested staging'] },
    settings: DEFAULT_SETTINGS,
    isOwnPr: false
  });
  assert.equal(resChecklist.shouldNudge, true);
  assert.equal(resChecklist.reason, 'unchecked_checklist');
  assert.equal(resChecklist.primaryCategory, 'uncheckedChecklist');
  assert.equal(resChecklist.uncheckedTasks, 4);
});
