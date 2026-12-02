'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const P = require('../extension/src/platforms/detect.js');

test('parseReviewUrl parses GitHub PR URLs including /files and /changes', () => {
  const conv = P.parseReviewUrl('https://github.com/acme/billing/pull/418');
  assert.equal(conv.platform, 'github');
  assert.equal(conv.prKey, 'github.com/acme/billing/pr/418');
  assert.equal(conv.isOverview, true);
  assert.equal(conv.isDiffView, false);

  const files = P.parseReviewUrl('https://github.com/acme/billing/pull/418/files');
  assert.equal(files.isDiffView, true);
  assert.equal(files.prKey, 'github.com/acme/billing/pr/418');

  const changes = P.parseReviewUrl('https://github.com/acme/billing/pull/418/changes');
  assert.equal(changes.isDiffView, true);

  assert.equal(P.parseReviewUrl('https://github.com/acme/billing/issues/418'), null);
});

test('parseReviewUrl parses GitLab.com and self-hosted nested subgroup MR URLs', () => {
  const gl = P.parseReviewUrl('https://gitlab.com/acme/platform/payments/-/merge_requests/192/diffs');
  assert.equal(gl.platform, 'gitlab');
  assert.equal(gl.repo, 'acme/platform/payments');
  assert.equal(gl.prKey, 'gitlab.com/acme/platform/payments/mr/192');
  assert.equal(gl.isDiffView, true);

  const selfHosted = P.parseReviewUrl('https://gitlab.company.internal/team/sub/app/-/merge_requests/7');
  assert.equal(selfHosted.platform, 'gitlab');
  assert.equal(selfHosted.host, 'gitlab.company.internal');
  assert.equal(selfHosted.isOverview, true);
  assert.equal(selfHosted.isDiffView, false);
});

// Minimal DOM stub helper for click & keydown classification tests
function makeElement({
  textContent = '',
  disabled = false,
  attrs = {},
  matchesSelectors = [],
  closestMap = {},
  queryMap = {},
  value = '',
  checked = false
} = {}) {
  return {
    textContent,
    disabled,
    value,
    checked,
    getAttribute: (k) => (Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null),
    matches: (sel) => matchesSelectors.some((s) => sel.includes(s)),
    closest: (sel) => {
      for (const [key, val] of Object.entries(closestMap)) {
        if (sel.includes(key)) return val;
      }
      return null;
    },
    querySelector: (sel) => {
      for (const [key, val] of Object.entries(queryMap)) {
        if (sel.includes(key)) return val;
      }
      return null;
    }
  };
}

test('classifyClick detects GitHub Approve submit only when Approve radio is selected', () => {
  const approveRadio = makeElement({ value: 'approve', checked: true });
  const commentRadio = makeElement({ value: 'comment', checked: true });

  const approveForm = makeElement({
    queryMap: { 'pull_request_review[event]': approveRadio }
  });
  const submitBtnApprove = makeElement({
    textContent: 'Submit review',
    attrs: { type: 'submit' },
    closestMap: {
      button: null,
      '/reviews': approveForm
    }
  });
  submitBtnApprove.closest = (sel) => {
    if (sel.includes('button')) return submitBtnApprove;
    if (sel.includes('/reviews')) return approveForm;
    return null;
  };

  const resApprove = P.classifyClick('github', submitBtnApprove, {});
  assert.equal(resApprove && resApprove.action, 'approve');

  // When Comment radio is selected instead of Approve, do NOT intercept
  const commentForm = makeElement({
    queryMap: { 'pull_request_review[event]': commentRadio }
  });
  const submitBtnComment = makeElement({
    textContent: 'Submit review',
    attrs: { type: 'submit' }
  });
  submitBtnComment.closest = (sel) => {
    if (sel.includes('button')) return submitBtnComment;
    if (sel.includes('/reviews')) return commentForm;
    return null;
  };
  assert.equal(P.classifyClick('github', submitBtnComment, {}), null);
});

test('classifyClick and classifyKeydownCommit detect GitLab Approve, Merge, quick actions, and review drawer while ignoring Revoke approval', () => {
  const glApproveBtn = makeElement({
    textContent: 'Approve',
    matchesSelectors: ['[data-testid="approve-button"]']
  });
  glApproveBtn.closest = (sel) => (sel.includes('button') ? glApproveBtn : null);
  assert.equal(P.classifyClick('gitlab', glApproveBtn, {})?.action, 'approve');

  // GitLab reuses [data-testid="approve-button"] for "Revoke approval" - must NOT trigger!
  const glRevokeBtn = makeElement({
    textContent: 'Revoke approval',
    matchesSelectors: ['[data-testid="approve-button"]']
  });
  glRevokeBtn.closest = (sel) => (sel.includes('button') ? glRevokeBtn : null);
  assert.equal(P.classifyClick('gitlab', glRevokeBtn, {}), null);

  // Modern GitLab "Submit your review" drawer with radio buttons (Comment / Approve / Request changes)
  const glApproveRadio = makeElement({ value: 'approved', checked: true });
  const glCommentRadio = makeElement({ value: 'reviewed', checked: true });

  const approveDrawer = makeElement();
  approveDrawer.querySelectorAll = (sel) => (sel.includes('radio') && sel.includes(':checked') ? [glApproveRadio] : []);
  const submitReviewBtnApprove = makeElement({
    textContent: 'Submit review',
    matchesSelectors: ['[data-testid="submit-review"]']
  });
  submitReviewBtnApprove.closest = (sel) => {
    if (sel.includes('button')) return submitReviewBtnApprove;
    if (sel.includes('.gl-drawer')) return approveDrawer;
    return null;
  };
  assert.equal(P.classifyClick('gitlab', submitReviewBtnApprove, {})?.action, 'approve');

  // Same drawer with Comment selected -> must NOT trigger!
  const commentDrawer = makeElement();
  commentDrawer.querySelectorAll = (sel) => (sel.includes('radio') && sel.includes(':checked') ? [glCommentRadio] : []);
  const submitReviewBtnComment = makeElement({
    textContent: 'Submit review',
    matchesSelectors: ['[data-testid="submit-review"]']
  });
  submitReviewBtnComment.closest = (sel) => {
    if (sel.includes('button')) return submitReviewBtnComment;
    if (sel.includes('.gl-drawer')) return commentDrawer;
    return null;
  };
  assert.equal(P.classifyClick('gitlab', submitReviewBtnComment, {}), null);

  // Radio matched via label text ("Approve Submit feedback and approve these changes.") even if value is non-standard
  const labelOnlyRadio = makeElement({ value: '1', checked: true });
  labelOnlyRadio.closest = (sel) =>
    sel.includes('label') ? { textContent: 'Approve\nSubmit feedback and approve these changes.' } : null;
  const labelDrawer = makeElement();
  labelDrawer.querySelectorAll = (sel) => (sel.includes('radio') && sel.includes(':checked') ? [labelOnlyRadio] : []);
  const submitBtnLabelDrawer = makeElement({ textContent: 'Submit review' });
  submitBtnLabelDrawer.closest = (sel) => {
    if (sel.includes('button')) return submitBtnLabelDrawer;
    if (sel.includes('.gl-drawer')) return labelDrawer;
    return null;
  };
  assert.equal(P.classifyClick('gitlab', submitBtnLabelDrawer, {})?.action, 'approve');

  // Cmd/Ctrl+Enter inside GitLab review drawer textarea when Approve radio is selected
  const drawerTextarea = makeElement({ value: 'LGTM' });
  drawerTextarea.closest = (sel) => (sel.includes('.gl-drawer') ? approveDrawer : null);
  approveDrawer.querySelector = (sel) => (sel.includes('submit-review') ? submitReviewBtnApprove : null);
  assert.equal(
    P.classifyKeydownCommit('gitlab', { key: 'Enter', metaKey: true, ctrlKey: false, target: drawerTextarea }, {})?.action,
    'approve'
  );

  const glMergeBtn = makeElement({
    textContent: 'Set to auto-merge',
    matchesSelectors: ['[data-testid="merge-button"]']
  });
  glMergeBtn.closest = (sel) => (sel.includes('button') ? glMergeBtn : null);
  assert.equal(P.classifyClick('gitlab', glMergeBtn, {})?.action, 'merge');

  // GitLab quick action via Cmd+Enter
  const textarea = makeElement({ value: 'Looks fine\n/approve' });
  const form = makeElement({ queryMap: { textarea } });
  textarea.closest = (sel) => (sel.includes('form') ? form : null);
  const keyRes = P.classifyKeydownCommit(
    'gitlab',
    { key: 'Enter', metaKey: true, ctrlKey: false, target: textarea },
    {}
  );
  assert.equal(keyRes && keyRes.action, 'approve');
});

test('manifest.json and demo fixtures reference valid files', () => {
  const root = path.resolve(__dirname, '..');
  const manifestPath = path.join(root, 'extension', 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  assert.equal(manifest.manifest_version, 3);
  assert.ok(manifest.content_scripts[0].js.length >= 6);
  for (const rel of manifest.content_scripts[0].js) {
    assert.ok(fs.existsSync(path.join(root, 'extension', rel)), `Missing content script: ${rel}`);
  }
  assert.ok(fs.existsSync(path.join(root, 'extension', manifest.background.service_worker)));
  assert.ok(fs.existsSync(path.join(root, 'extension', manifest.action.default_popup)));
  assert.ok(fs.existsSync(path.join(root, 'extension', manifest.options_ui.page)));
  for (const iconPath of Object.values(manifest.icons)) {
    assert.ok(fs.existsSync(path.join(root, 'extension', iconPath)), `Missing icon: ${iconPath}`);
  }

  assert.ok(fs.existsSync(path.join(root, 'demo', 'github-pr-fixture.html')));
  assert.ok(fs.existsSync(path.join(root, 'demo', 'gitlab-mr-fixture.html')));
});
