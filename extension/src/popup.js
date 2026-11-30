(function () {
  'use strict';

  const RN = globalThis.ReviewNudge;

  function openOptions() {
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.openOptionsPage) {
      chrome.runtime.openOptionsPage();
    } else {
      window.open('options.html', '_blank');
    }
  }

  function renderStatus(tabId, status) {
    const body = document.getElementById('statusBody');
    if (!status || !status.active) {
      body.innerHTML =
        '<div class="empty-state"><p>Open a GitHub Pull Request or GitLab Merge Request to see live review pacing and hook health here.</p></div>';
      return;
    }

    const req = status.requiredSeconds || 0;
    const pct = req > 0 ? Math.min(100, Math.round((status.diffActiveSec / req) * 100)) : 100;
    const platformLabel = status.platform === 'gitlab' ? 'GitLab MR' : 'GitHub PR';
    const approveOk = status.hooks && status.hooks.approve;
    const mergeOk = status.hooks && status.hooks.merge;

    body.innerHTML = '';
    const card = document.createElement('div');
    card.className = 'card';

    const repoLine = document.createElement('div');
    repoLine.className = 'repo-line';
    repoLine.textContent = `${status.repo} #${status.prId}`;

    const packName =
      (RN.HUMOR_PACKS && RN.HUMOR_PACKS[status.humorPack] && RN.HUMOR_PACKS[status.humorPack].name) ||
      status.humorPack ||
      'Playful';

    const subLine = document.createElement('div');
    subLine.className = 'sub-line';
    subLine.textContent = `${platformLabel} · ${status.isDiffView ? 'Diff view' : 'Overview'} · ${packName}${status.isOwnPr ? ' · Own PR' : ''}${status.observeOnly ? ' · Observe-only' : ''}`;

    const track = document.createElement('div');
    track.className = 'progress-track';
    const fill = document.createElement('div');
    fill.className = `progress-fill${pct >= 100 ? ' done' : ''}`;
    fill.style.width = `${pct}%`;
    track.appendChild(fill);

    const grid = document.createElement('div');
    grid.className = 'stat-grid';
    const openCommentsText =
      status.unresolvedCount > 0
        ? `${status.unresolvedCount} open${status.botUnresolvedCount ? ` (${status.botUnresolvedCount} bot)` : ''}`
        : '0 open';
    const checklistText =
      status.totalTasks > 0
        ? `${status.totalTasks - status.uncheckedTasks} / ${status.totalTasks} done`
        : 'None';
    const stats = [
      { label: 'Active diff time', val: `${RN.formatDuration(status.diffActiveSec)} / ${RN.formatDuration(req)}` },
      { label: 'Diff size', val: `${status.totalLines} lines (+${status.additions} −${status.deletions})` },
      { label: 'Unresolved threads', val: openCommentsText },
      { label: 'PR checklist', val: checklistText }
    ];
    for (const s of stats) {
      const el = document.createElement('div');
      el.className = 'stat';
      const lbl = document.createElement('span');
      lbl.textContent = s.label;
      const val = document.createElement('strong');
      val.textContent = s.val;
      el.appendChild(lbl);
      el.appendChild(val);
      grid.appendChild(el);
    }

    const hooks = document.createElement('div');
    hooks.className = 'hooks-row';
    hooks.innerHTML = `<span>Hooks on page</span><span>Approve <span class="${approveOk ? 'ok' : 'miss'}">${approveOk ? '✓' : '–'}</span> · Merge <span class="${mergeOk ? 'ok' : 'miss'}">${mergeOk ? '✓' : '–'}</span></span>`;

    const actions = document.createElement('div');
    actions.className = 'actions';
    const snoozeBtn = document.createElement('button');
    snoozeBtn.type = 'button';
    snoozeBtn.className = 'btn btn-ghost';
    snoozeBtn.textContent = status.isSnoozed ? 'Unsnooze repo' : 'Snooze repo';
    snoozeBtn.addEventListener('click', () => {
      chrome.tabs.sendMessage(tabId, { type: 'RN_TOGGLE_SNOOZE' }, (updated) => {
        if (updated) renderStatus(tabId, updated);
      });
    });
    actions.appendChild(snoozeBtn);

    card.appendChild(repoLine);
    card.appendChild(subLine);
    card.appendChild(track);
    card.appendChild(grid);
    card.appendChild(hooks);
    card.appendChild(actions);
    body.appendChild(card);
  }

  async function init() {
    document.getElementById('openOptionsBtn').addEventListener('click', openOptions);
    document.getElementById('optionsLinkBtn').addEventListener('click', openOptions);

    if (typeof chrome === 'undefined' || !chrome.tabs) return;

    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tab = tabs && tabs[0];
    if (!tab || !tab.id || !tab.url) return;

    // Firefox MV3 runtime permission check
    const originPattern = RN.normalizeOriginPattern(tab.url);
    if (originPattern && chrome.permissions && /^https:\/\/(github|gitlab)\.com\//.test(tab.url)) {
      try {
        const hasPerm = await chrome.permissions.contains({ origins: [originPattern] });
        if (!hasPerm) {
          const banner = document.getElementById('permissionBanner');
          banner.hidden = false;
          document.getElementById('grantPermBtn').addEventListener('click', async () => {
            const granted = await chrome.permissions.request({ origins: [originPattern] });
            if (granted) {
              banner.hidden = true;
              chrome.tabs.reload(tab.id);
            }
          });
        }
      } catch {
        // ignore
      }
    }

    chrome.tabs.sendMessage(tab.id, { type: 'RN_GET_STATUS' }, (resp) => {
      if (chrome.runtime.lastError) {
        renderStatus(tab.id, null);
        return;
      }
      renderStatus(tab.id, resp);
    });
  }

  init();
})();
