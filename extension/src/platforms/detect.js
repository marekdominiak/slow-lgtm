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

  const GITHUB_MERGE_RE =
    /^(merge pull request|confirm merge|squash and merge|confirm squash and merge|rebase and merge|confirm rebase and merge|enable auto-merge|confirm auto-merge|merge when ready|add to merge queue|bypass rules and merge)$/i;

  const GITHUB_SUBMIT_REVIEW_RE = /^(submit review|approve|approve changes)$/i;

  const GITLAB_APPROVE_RE = /^approve(\s+additionally)?$/i;
  const GITLAB_REVOKE_RE = /\b(revoke|unapprove|remove approval|cancel)\b/i;
  const GITLAB_MERGE_RE =
    /^(merge|merge immediately|set to auto-merge|merge when pipeline succeeds|merge when checks pass)$/i;

  const GITLAB_QUICK_ACTION_RE = /^\s*\/(approve|merge|submit_review)\b/im;

  function normalizeText(str) {
    return String(str || '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function parseIntegerText(str) {
    if (!str) return 0;
    const digits = String(str).replace(/[^0-9]/g, '');
    return digits ? parseInt(digits, 10) : 0;
  }

  function parseReviewUrl(urlString, doc) {
    // Allow explicit demo fixture metadata when opened as a local HTML file
    if (doc && doc.documentElement && doc.documentElement.dataset && doc.documentElement.dataset.rnPlatform) {
      const ds = doc.documentElement.dataset;
      const platform = ds.rnPlatform;
      const repo = ds.rnRepo || 'demo/slow-lgtm-fixture';
      const id = ds.rnPrId || '42';
      const view = ds.rnView || 'diff';
      const overviewUrl = ds.rnOverviewUrl || '#overview';
      return {
        platform,
        host: 'demo.local',
        repo,
        repoKey: `demo.local/${repo}`.toLowerCase(),
        prId: String(id),
        prKey: `demo.local/${repo}/${platform === 'gitlab' ? 'mr' : 'pr'}/${id}`.toLowerCase(),
        isDiffView: view === 'diff',
        isOverview: view === 'overview',
        overviewUrl
      };
    }

    let url;
    try {
      url = new URL(urlString);
    } catch {
      return null;
    }

    const host = url.host.toLowerCase();
    const path = url.pathname;

    // GitHub PR: /:owner/:repo/pull/:number(/(files|changes|commits|checks))?
    const ghMatch = path.match(/^\/([^/]+)\/([^/]+)\/pull\/(\d+)(?:\/([^/?#]+))?/);
    if (ghMatch && (host === 'github.com' || (doc && isGitHubDom(doc)))) {
      const owner = ghMatch[1];
      const repoName = ghMatch[2];
      const prId = ghMatch[3];
      const subpage = (ghMatch[4] || '').toLowerCase();
      const repo = `${owner}/${repoName}`;
      return {
        platform: 'github',
        host,
        repo,
        repoKey: `${host}/${repo}`.toLowerCase(),
        prId,
        prKey: `${host}/${repo}/pr/${prId}`.toLowerCase(),
        isDiffView: subpage === 'files' || subpage === 'changes',
        isOverview: subpage === '' || subpage === 'conversation',
        overviewUrl: `${url.origin}/${owner}/${repoName}/pull/${prId}`
      };
    }

    // GitLab MR: /:namespace.../:project/-/merge_requests/:iid(/(diffs|commits|pipelines))?
    const glMatch = path.match(/^\/(.+?)\/-\/merge_requests\/(\d+)(?:\/([^/?#]+))?/);
    if (glMatch) {
      const repo = glMatch[1].replace(/^\/+|\/+$/g, '');
      const prId = glMatch[2];
      const subpage = (glMatch[3] || '').toLowerCase();
      return {
        platform: 'gitlab',
        host,
        repo,
        repoKey: `${host}/${repo}`.toLowerCase(),
        prId,
        prKey: `${host}/${repo}/mr/${prId}`.toLowerCase(),
        isDiffView: subpage === 'diffs',
        isOverview: subpage === '' || subpage === 'overview',
        overviewUrl: `${url.origin}/${repo}/-/merge_requests/${prId}`
      };
    }

    return null;
  }

  function isGitHubDom(doc) {
    if (!doc) return false;
    return Boolean(
      doc.querySelector('meta[name="octolytics-app-id"], meta[name="github-keyboard-shortcuts"]')
    );
  }

  function detectGitHubDiffStats(doc) {
    let additions = 0;
    let deletions = 0;

    // 1. Classic header diffstat (#diffstat) or Primer diffstat
    const diffstat = doc.querySelector('#diffstat, [data-testid="diffstat"], .diffstat');
    if (diffstat) {
      const addEl = diffstat.querySelector('.color-fg-success, [data-testid="additions"]');
      const delEl = diffstat.querySelector('.color-fg-danger, [data-testid="deletions"]');
      if (addEl || delEl) {
        additions = parseIntegerText(addEl && addEl.textContent);
        deletions = parseIntegerText(delEl && delEl.textContent);
      } else {
        const txt = normalizeText(diffstat.textContent);
        const addMatch = txt.match(/\+\s*([\d,]+)/);
        const delMatch = txt.match(/[−-]\s*([\d,]+)/);
        if (addMatch) additions = parseIntegerText(addMatch[1]);
        if (delMatch) deletions = parseIntegerText(delMatch[1]);
      }
    }

    // 2. Fallback: look for explicit data attributes on demo or React header
    if (additions === 0 && deletions === 0) {
      const explicitAdd = doc.querySelector('[data-rn-additions]');
      const explicitDel = doc.querySelector('[data-rn-deletions]');
      if (explicitAdd || explicitDel) {
        additions = parseIntegerText(explicitAdd && explicitAdd.getAttribute('data-rn-additions'));
        deletions = parseIntegerText(explicitDel && explicitDel.getAttribute('data-rn-deletions'));
      }
    }

    // 3. Fallback: embedded React JSON data
    if (additions === 0 && deletions === 0) {
      const scripts = doc.querySelectorAll('script[type="application/json"][data-target*="embeddedData"], script[type="application/json"]');
      for (const script of scripts) {
        const text = script.textContent || '';
        if (text.includes('"additions"') && text.includes('"deletions"')) {
          const addM = text.match(/"additions"\s*:\s*(\d+)/);
          const delM = text.match(/"deletions"\s*:\s*(\d+)/);
          if (addM) additions = parseInt(addM[1], 10);
          if (delM) deletions = parseInt(delM[1], 10);
          if (additions > 0 || deletions > 0) break;
        }
      }
    }

    // Total files changed badge
    let totalFiles = 0;
    const filesBadge = doc.querySelector(
      '#files_tab_counter, [data-testid="files-tab-counter"], a[href$="/files"] .Counter, a[href$="/changes"] .Counter'
    );
    if (filesBadge) {
      totalFiles = parseIntegerText(filesBadge.textContent);
    }

    const fileEntries = collectGitHubDiffFiles(doc);
    if (totalFiles === 0 && fileEntries.length > 0) {
      totalFiles = fileEntries.length;
    }

    return { additions, deletions, totalFiles, fileEntries };
  }

  function collectGitHubDiffFiles(doc) {
    const nodes = doc.querySelectorAll(
      'div.file[data-tagsearch-path], div[data-details-container-group="file"], [data-testid="diff-file"], [data-file-path]'
    );
    const seen = new Set();
    const results = [];

    for (const node of nodes) {
      const path =
        node.getAttribute('data-tagsearch-path') ||
        node.getAttribute('data-file-path') ||
        (node.querySelector('[data-path]') && node.querySelector('[data-path]').getAttribute('data-path')) ||
        normalizeText(node.querySelector('.file-info a, [data-testid="file-name"], a.Link--primary')?.textContent);

      if (!path || seen.has(path)) continue;
      seen.add(path);

      const viewedCheckbox = node.querySelector(
        'input.js-reviewed-checkbox, input[type="checkbox"][name="viewed"], input[type="checkbox"][aria-label*="Viewed" i]'
      );
      const isGenerated =
        node.hasAttribute('data-file-deleted') ||
        Boolean(node.querySelector('[data-testid="generated-file-notice"]')) ||
        /load diff|generated file/i.test(normalizeText(node.querySelector('.load-diff-button, .file-header')?.textContent));

      let fileAdditions = 0;
      let fileDeletions = 0;
      const statEl = node.querySelector('.diffstat, [data-testid="file-diffstat"]');
      if (statEl) {
        const label = statEl.getAttribute('aria-label') || statEl.textContent || '';
        const addM = label.match(/(\d+)\s+additions?|\+\s*([\d,]+)/i);
        const delM = label.match(/(\d+)\s+deletions?|[−-]\s*([\d,]+)/i);
        if (addM) fileAdditions = parseIntegerText(addM[1] || addM[2]);
        if (delM) fileDeletions = parseIntegerText(delM[1] || delM[2]);
      }

      results.push({
        path,
        node,
        viewed: Boolean(viewedCheckbox && viewedCheckbox.checked),
        isGenerated,
        additions: fileAdditions,
        deletions: fileDeletions
      });
    }
    return results;
  }

  function detectGitLabDiffStats(doc) {
    let additions = 0;
    let deletions = 0;

    const addEl = doc.querySelector(
      '[data-testid="js-file-addition-line"], .diff-stats-additions-deletions-expanded .cgreen, .js-file-addition-line, [data-rn-additions]'
    );
    const delEl = doc.querySelector(
      '[data-testid="js-file-deletion-line"], .diff-stats-additions-deletions-expanded .cred, .js-file-deletion-line, [data-rn-deletions]'
    );
    if (addEl) {
      additions = parseIntegerText(addEl.getAttribute('data-rn-additions') || addEl.textContent);
    }
    if (delEl) {
      deletions = parseIntegerText(delEl.getAttribute('data-rn-deletions') || delEl.textContent);
    }

    // Fallback: GitLab diff stats summary text ("+312 -48")
    if (additions === 0 && deletions === 0) {
      const summary = doc.querySelector('.diff-stats, [data-testid="diff-stats"]');
      if (summary) {
        const txt = normalizeText(summary.textContent);
        const addM = txt.match(/\+\s*([\d,]+)/);
        const delM = txt.match(/[−-]\s*([\d,]+)/);
        if (addM) additions = parseIntegerText(addM[1]);
        if (delM) deletions = parseIntegerText(delM[1]);
      }
    }

    let totalFiles = 0;
    const filesBadge = doc.querySelector(
      '[data-testid="diffs-tab"] .gl-badge-content, .js-diffs-tab .badge, [data-testid="diffs-tab-counter"]'
    );
    if (filesBadge) {
      totalFiles = parseIntegerText(filesBadge.textContent);
    }

    const fileEntries = collectGitLabDiffFiles(doc);
    if (totalFiles === 0 && fileEntries.length > 0) {
      totalFiles = fileEntries.length;
    }

    return { additions, deletions, totalFiles, fileEntries };
  }

  function collectGitLabDiffFiles(doc) {
    const nodes = doc.querySelectorAll(
      '[data-testid="diff-file"], .diff-file[data-path], article.diff-file, [data-file-path]'
    );
    const seen = new Set();
    const results = [];

    for (const node of nodes) {
      const path =
        node.getAttribute('data-path') ||
        node.getAttribute('data-file-path') ||
        normalizeText(node.querySelector('.file-title-name, [data-testid="file-title-name"]')?.textContent);

      if (!path || seen.has(path)) continue;
      seen.add(path);

      const viewedCheckbox = node.querySelector(
        '[data-testid="file-reviewed-checkbox"], input[type="checkbox"][aria-label*="Viewed" i]'
      );
      const isGenerated = Boolean(node.querySelector('[data-testid="diff-file-collapsed-generated"]'));
      const fileAdditions = parseIntegerText(
        node.querySelector('.js-file-addition-line, [data-testid="file-additions"]')?.textContent
      );
      const fileDeletions = parseIntegerText(
        node.querySelector('.js-file-deletion-line, [data-testid="file-deletions"]')?.textContent
      );

      results.push({
        path,
        node,
        viewed: Boolean(viewedCheckbox && viewedCheckbox.checked),
        isGenerated,
        additions: fileAdditions,
        deletions: fileDeletions
      });
    }
    return results;
  }

  function detectViewerAndAuthor(platform, doc) {
    let viewer = '';
    let author = '';

    if (doc && doc.documentElement && doc.documentElement.dataset) {
      if (doc.documentElement.dataset.rnViewer) viewer = doc.documentElement.dataset.rnViewer;
      if (doc.documentElement.dataset.rnAuthor) author = doc.documentElement.dataset.rnAuthor;
    }

    if (platform === 'github') {
      if (!viewer) {
        const meta = doc.querySelector('meta[name="user-login"]');
        viewer = (meta && meta.getAttribute('content')) || '';
      }
      if (!author) {
        const authorLink = doc.querySelector(
          '.gh-header-meta a.author, [data-testid="pr-author"], .pull-header-username'
        );
        author = normalizeText(authorLink && authorLink.textContent).replace(/^@/, '');
      }
    } else if (platform === 'gitlab') {
      if (!viewer) {
        const userMeta = doc.querySelector('meta[name="current-user-username"], [data-testid="user-menu-toggle"]');
        viewer =
          (userMeta && (userMeta.getAttribute('content') || userMeta.getAttribute('data-username'))) ||
          '';
      }
      if (!author) {
        const authorEl = doc.querySelector(
          '.detail-page-header a.author-link, [data-testid="mr-author-link"], .issuable-meta a.author-link'
        );
        author = normalizeText(authorEl && (authorEl.getAttribute('data-username') || authorEl.textContent)).replace(/^@/, '');
      }
    }

    const v = viewer.trim().toLowerCase();
    const a = author.trim().toLowerCase();
    return {
      viewer: v,
      author: a,
      isOwnPr: Boolean(v && a && v === a)
    };
  }

  function detectDescriptionText(platform, doc) {
    if (platform === 'github') {
      const desc = doc.querySelector(
        '.js-discussion .timeline-comment:first-of-type .comment-body, [data-testid="pr-description"], .pull-description .comment-body'
      );
      return desc ? desc.textContent || '' : '';
    }
    if (platform === 'gitlab') {
      const desc = doc.querySelector(
        '[data-testid="mr-description"], .detail-page-description .description .md, .issuable-details .description'
      );
      return desc ? desc.textContent || '' : '';
    }
    return '';
  }

  function isGitHubApproveSelected(scopeEl, doc) {
    const root = scopeEl || doc;
    const checked = root.querySelector(
      'input[type="radio"][name="pull_request_review[event]"]:checked, input[type="radio"][value="approve"]:checked'
    );
    if (checked && String(checked.value || '').toLowerCase() === 'approve') return true;
    // React review modal fallback: aria-checked radio or label
    const ariaApprove = root.querySelector('[role="radio"][aria-checked="true"]');
    if (ariaApprove && /approve/i.test(normalizeText(ariaApprove.textContent))) return true;
    return false;
  }

  function classifyGitHubClick(target, doc) {
    if (!target || typeof target.closest !== 'function') return null;
    const button = target.closest('button, input[type="submit"], [role="button"]');
    if (!button || button.disabled || button.getAttribute('aria-disabled') === 'true') return null;

    const label = normalizeText(
      button.textContent || button.getAttribute('aria-label') || button.value || ''
    );

    // 1. Review submission (Approve)
    const reviewForm = button.closest(
      'form[action*="/reviews"], [data-testid="review-changes-modal"], #pull-requests-review-menu, [data-rn-review-form]'
    );
    if (reviewForm) {
      if (GITHUB_SUBMIT_REVIEW_RE.test(label) && isGitHubApproveSelected(reviewForm, doc)) {
        return { action: 'approve', element: button, label };
      }
      if (/^approve$/i.test(label)) {
        return { action: 'approve', element: button, label };
      }
    }

    // Direct Approve button (newer React review bar or fixture)
    if (
      button.matches('[data-testid="approve-button"], [data-rn-action="approve"]') ||
      (label && /^approve( pull request)?$/i.test(label) && button.closest('[role="dialog"], .js-reviews-container'))
    ) {
      return { action: 'approve', element: button, label };
    }

    // 2. Merge actions
    const inMergeArea = Boolean(
      button.closest(
        '.merge-message, .pull-merging, [data-testid="merge-box"], [data-testid="mergebox-partial"], form.js-merge-pull-request, [data-rn-merge-box]'
      )
    );
    const isMergeSelector = button.matches(
      'button.js-merge-commit-button, [data-testid="merge-button"], [data-testid="confirm-merge-button"], [data-rn-action="merge"]'
    );
    if ((inMergeArea || isMergeSelector) && (isMergeSelector || GITHUB_MERGE_RE.test(label))) {
      // On GitHub's two-step merge box, if a visible "Confirm ..." button doesn't exist yet and this opens the confirm form,
      // If the button itself is a direct submit, confirm, or single-step merge button, intercept it.
      if (
        button.getAttribute('type') === 'submit' ||
        /confirm|bypass|immediately|auto-merge|merge queue/i.test(label) ||
        isMergeSelector
      ) {
        return { action: 'merge', element: button, label };
      }
    }

    return null;
  }

  function isGitLabApproveSelected(scopeEl, doc) {
    const root = scopeEl || doc;
    if (!root || typeof root.querySelectorAll !== 'function') return false;

    // 1. Modern GitLab "Submit your review" drawer radio buttons (Comment / Approve / Request changes)
    const checkedRadios = root.querySelectorAll('input[type="radio"]:checked');
    for (const radio of checkedRadios) {
      const val = String(radio.value || '').trim().toLowerCase();
      if (val === 'approve' || val === 'approved') return true;

      const ariaLabel = normalizeText(radio.getAttribute('aria-label') || '');
      if (/^approve\b/i.test(ariaLabel) && !GITLAB_REVOKE_RE.test(ariaLabel)) return true;

      // Check associated label via id, wrapping <label>, or parent radio wrapper (.gl-form-radio / .custom-radio)
      let labelText = '';
      const id = radio.getAttribute('id');
      if (id && doc && typeof doc.querySelector === 'function') {
        try {
          const escapedId = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(id) : id.replace(/"/g, '\\"');
          const forLabel = doc.querySelector(`label[for="${escapedId}"]`);
          if (forLabel) labelText = normalizeText(forLabel.textContent);
        } catch {
          // ignore malformed id
        }
      }
      if (!labelText && typeof radio.closest === 'function') {
        const wrapper = radio.closest('label, .gl-form-radio, .custom-radio, .custom-control');
        if (wrapper) labelText = normalizeText(wrapper.textContent);
      }
      if (/^approve\b/i.test(labelText) && !GITLAB_REVOKE_RE.test(labelText)) return true;
    }

    // ARIA radio fallback
    const ariaRadios = root.querySelectorAll('[role="radio"][aria-checked="true"]');
    for (const r of ariaRadios) {
      const txt = normalizeText(r.textContent);
      if (/^approve\b/i.test(txt) && !GITLAB_REVOKE_RE.test(txt)) return true;
    }

    // 2. Legacy GitLab review drawer Approve checkbox
    const approveCheck = root.querySelector(
      '[data-testid="approve-mr-checkbox"], input[type="checkbox"][name*="approve" i], input[type="checkbox"][aria-label*="approve" i]'
    );
    if (approveCheck && approveCheck.checked) return true;

    return false;
  }

  function classifyGitLabClick(target, doc) {
    if (!target || typeof target.closest !== 'function') return null;
    const button = target.closest('button, input[type="submit"], [role="button"]');
    if (!button || button.disabled || button.getAttribute('aria-disabled') === 'true') return null;

    const label = normalizeText(
      button.textContent || button.getAttribute('aria-label') || button.value || ''
    );

    // Never intercept "Revoke approval", "Unapprove", "Remove approval", or Cancel buttons
    // (GitLab reuses [data-testid="approve-button"] for "Revoke approval"!)
    if (GITLAB_REVOKE_RE.test(label)) {
      return null;
    }

    // 1. Direct Approve button
    if (
      button.matches('[data-testid="approve-button"], [data-qa-selector="approve_button"], [data-qa-selector="approve-button"], [data-rn-action="approve"]') ||
      (GITLAB_APPROVE_RE.test(label) && button.closest('.mr-widget-section, [data-testid="approval-widget"], [data-rn-mr-actions]'))
    ) {
      return { action: 'approve', element: button, label };
    }

    // 2. GitLab Review Drawer "Submit review" (supports both modern Approve radio and legacy Approve checkbox)
    const isSubmitReviewBtn =
      button.matches('[data-testid="submit-review"], [data-testid="submit-review-button"]') ||
      /^submit review$/i.test(label);
    if (isSubmitReviewBtn) {
      const reviewDrawer = button.closest(
        '[data-testid="review-drawer"], [data-testid="submit-review-dropdown"], .gl-drawer, .batch-comments-review-bar, [role="dialog"], form, [data-rn-review-drawer]'
      );
      if (isGitLabApproveSelected(reviewDrawer || doc, doc)) {
        return { action: 'approve', element: button, label };
      }
    }

    // 3. Merge button
    if (
      button.matches('[data-testid="merge-button"], [data-qa-selector="merge_button"], [data-qa-selector="merge-button"], [data-rn-action="merge"]') ||
      (GITLAB_MERGE_RE.test(label) && button.closest('.mr-widget-section, [data-testid="merge-widget"], [data-rn-mr-actions]'))
    ) {
      return { action: 'merge', element: button, label };
    }

    // 4. GitLab quick action in comment form (/approve, /merge, /submit_review)
    const commentForm = button.closest('form.js-main-target-form, form.new-note, [data-testid="comment-form"], [data-rn-comment-form]');
    if (commentForm && /comment|submit|add/i.test(label)) {
      const qaAction = detectGitLabQuickAction(commentForm);
      if (qaAction) {
        return { action: qaAction, element: button, label: `quick action /${qaAction}` };
      }
    }

    return null;
  }

  function detectGitLabQuickAction(container) {
    if (!container) return null;
    const textarea = container.querySelector('textarea');
    if (!textarea || !textarea.value) return null;
    const match = textarea.value.match(GITLAB_QUICK_ACTION_RE);
    if (!match) return null;
    const cmd = match[1].toLowerCase();
    return cmd === 'merge' ? 'merge' : 'approve';
  }

  function classifyKeydownCommit(platform, event, doc) {
    if (!event || event.key !== 'Enter' || !(event.metaKey || event.ctrlKey)) return null;
    const target = event.target;
    if (!target || typeof target.closest !== 'function') return null;

    if (platform === 'github') {
      const reviewForm = target.closest(
        'form[action*="/reviews"], [data-testid="review-changes-modal"], #pull-requests-review-menu, [data-rn-review-form]'
      );
      if (reviewForm && isGitHubApproveSelected(reviewForm, doc)) {
        const submitBtn = reviewForm.querySelector('button[type="submit"], [data-rn-action="approve"]');
        return { action: 'approve', element: submitBtn || target, label: 'Cmd/Ctrl+Enter approve' };
      }
    } else if (platform === 'gitlab') {
      const reviewDrawer = target.closest(
        '[data-testid="review-drawer"], [data-testid="submit-review-dropdown"], .gl-drawer, .batch-comments-review-bar, [role="dialog"], [data-rn-review-drawer]'
      );
      if (reviewDrawer && isGitLabApproveSelected(reviewDrawer, doc)) {
        const submitBtn = reviewDrawer.querySelector(
          '[data-testid="submit-review"], [data-testid="submit-review-button"], button[type="submit"]'
        );
        return { action: 'approve', element: submitBtn || target, label: 'Cmd/Ctrl+Enter approve' };
      }

      const form = target.closest('form, [data-testid="comment-form"], [data-rn-comment-form]');
      const qaAction = detectGitLabQuickAction(form);
      if (qaAction) {
        const submitBtn = form && form.querySelector('button[type="submit"]');
        return { action: qaAction, element: submitBtn || target, label: `Cmd/Ctrl+Enter /${qaAction}` };
      }
    }

    return null;
  }

  function classifyClick(platform, target, doc) {
    if (platform === 'github') return classifyGitHubClick(target, doc);
    if (platform === 'gitlab') return classifyGitLabClick(target, doc);
    return null;
  }

  function probeHookHealth(platform, doc) {
    if (platform === 'github') {
      const hasApproveHook = Boolean(
        doc.querySelector(
          'input[name="pull_request_review[event]"][value="approve"], [data-testid="review-changes-modal"], button.js-reviews-toggle, [data-testid="approve-button"], [data-rn-action="approve"]'
        )
      );
      const hasMergeHook = Boolean(
        doc.querySelector(
          'button.js-merge-commit-button, [data-testid="merge-box"], [data-testid="merge-button"], .pull-merging, [data-rn-action="merge"]'
        )
      );
      return { approve: hasApproveHook, merge: hasMergeHook };
    }
    if (platform === 'gitlab') {
      const hasApproveHook = Boolean(
        doc.querySelector(
          '[data-testid="approve-button"], [data-qa-selector="approve_button"], [data-qa-selector="approve-button"], [data-testid="submit-review"], [data-testid="submit-review-button"], [data-rn-action="approve"]'
        )
      );
      const hasMergeHook = Boolean(
        doc.querySelector(
          '[data-testid="merge-button"], [data-qa-selector="merge_button"], [data-qa-selector="merge-button"], [data-rn-action="merge"]'
        )
      );
      return { approve: hasApproveHook, merge: hasMergeHook };
    }
    return { approve: false, merge: false };
  }

  function detectUnresolvedComments(platform, doc, isAiBotAuthorFn) {
    const checkBot =
      typeof isAiBotAuthorFn === 'function'
        ? isAiBotAuthorFn
        : (name, badge) => Boolean(badge) || /\[bot\]$|copilot|coderabbit|bugbot|sonarcloud|qodo|codium|sourcery|greptile/i.test(String(name || ''));

    let totalUnresolved = 0;
    let botUnresolved = 0;
    const botNames = new Set();

    if (!doc || typeof doc.querySelectorAll !== 'function') {
      return { totalUnresolved: 0, botUnresolved: 0, humanUnresolved: 0, botNames: [] };
    }

    if (platform === 'github') {
      const threads = doc.querySelectorAll(
        '.js-resolvable-timeline-thread-container, [data-testid="review-thread"], .review-thread-component, [data-rn-unresolved-thread]'
      );
      for (const thread of threads) {
        const resolvedAttr = thread.getAttribute('data-resolved');
        if (resolvedAttr === 'true') continue;
        if (thread.matches('.is-resolved') || thread.querySelector('[data-testid="resolved-badge"]')) continue;

        totalUnresolved += 1;
        const authorEl = thread.querySelector('a.author, [data-testid="comment-author"], .timeline-comment-header strong');
        const author = normalizeText(
          (authorEl && authorEl.textContent) || thread.getAttribute('data-rn-thread-author') || ''
        );
        const hasBotBadge = Boolean(
          thread.getAttribute('data-rn-thread-bot') === 'true' ||
            Array.from(thread.querySelectorAll('.Label, [data-testid="bot-badge"]')).some((el) =>
              /^bot$/i.test(normalizeText(el.textContent))
            )
        );
        if (checkBot(author, hasBotBadge)) {
          botUnresolved += 1;
          if (author) botNames.add(author);
        }
      }
    } else if (platform === 'gitlab') {
      const threads = doc.querySelectorAll(
        '.discussion-notes, [data-testid="discussion-content"], [data-rn-unresolved-thread]'
      );
      for (const thread of threads) {
        const resolvedAttr = thread.getAttribute('data-resolved');
        if (resolvedAttr === 'true') continue;
        // Skip threads that are already resolved (no active resolve button and no explicit fixture flag)
        const hasUnresolvedMarker =
          thread.hasAttribute('data-rn-unresolved-thread') ||
          Boolean(thread.querySelector('[data-testid="resolve-discussion-button"], .js-resolve-thread'));
        if (!hasUnresolvedMarker) continue;

        totalUnresolved += 1;
        const authorEl = thread.querySelector('.note-header-author-name, [data-testid="author-link"], a.author-link');
        const author = normalizeText(
          (authorEl && authorEl.textContent) || thread.getAttribute('data-rn-thread-author') || ''
        );
        const hasBotBadge = Boolean(
          thread.getAttribute('data-rn-thread-bot') === 'true' ||
            Array.from(thread.querySelectorAll('.gl-badge, [data-testid="bot-badge"]')).some((el) =>
              /^bot$/i.test(normalizeText(el.textContent))
            )
        );
        if (checkBot(author, hasBotBadge)) {
          botUnresolved += 1;
          if (author) botNames.add(author);
        }
      }
    }

    return {
      totalUnresolved,
      botUnresolved,
      humanUnresolved: Math.max(0, totalUnresolved - botUnresolved),
      botNames: Array.from(botNames)
    };
  }

  function detectChecklistStatus(platform, doc) {
    if (!doc || typeof doc.querySelectorAll !== 'function') {
      return { totalTasks: 0, checkedTasks: 0, uncheckedTasks: 0, uncheckedLabels: [] };
    }

    const containerSelector =
      platform === 'gitlab'
        ? '[data-testid="mr-description"], .detail-page-description .description, [data-rn-checklist]'
        : '.js-discussion .timeline-comment:first-of-type .comment-body, [data-testid="pr-description"], .pull-description .comment-body, [data-rn-checklist]';

    const container = doc.querySelector(containerSelector);
    if (!container) {
      return { totalTasks: 0, checkedTasks: 0, uncheckedTasks: 0, uncheckedLabels: [] };
    }

    const boxes = container.querySelectorAll(
      'input[type="checkbox"].task-list-item-checkbox, li.task-list-item input[type="checkbox"], [data-rn-task-checkbox]'
    );
    let totalTasks = 0;
    let checkedTasks = 0;
    const uncheckedLabels = [];

    for (const box of boxes) {
      totalTasks += 1;
      if (box.checked) {
        checkedTasks += 1;
      } else {
        const li = typeof box.closest === 'function' ? box.closest('li, label') : null;
        const label = normalizeText((li && li.textContent) || box.getAttribute('aria-label') || '');
        if (label) uncheckedLabels.push(label);
      }
    }

    return {
      totalTasks,
      checkedTasks,
      uncheckedTasks: Math.max(0, totalTasks - checkedTasks),
      uncheckedLabels
    };
  }

  return {
    parseReviewUrl,
    detectGitHubDiffStats,
    detectGitLabDiffStats,
    detectViewerAndAuthor,
    detectDescriptionText,
    detectUnresolvedComments,
    detectChecklistStatus,
    classifyClick,
    classifyKeydownCommit,
    probeHookHealth
  };
});
