(function () {
  'use strict';

  const RN = globalThis.ReviewNudge;
  const hasChromeStorage =
    typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;

  async function storageGet(keys) {
    if (hasChromeStorage) return chrome.storage.local.get(keys);
    const out = {};
    for (const k of keys) {
      try {
        const raw = localStorage.getItem(k);
        if (raw) out[k] = JSON.parse(raw);
      } catch {
        // ignore
      }
    }
    return out;
  }

  async function storageSet(items) {
    if (hasChromeStorage) return chrome.storage.local.set(items);
    for (const [k, v] of Object.entries(items)) {
      localStorage.setItem(k, JSON.stringify(v));
    }
  }

  const CHECKBOX_IDS = [
    'enabled',
    'observeOnly',
    'nudgeOnApprove',
    'nudgeOnMerge',
    'nudgeOnUnresolvedComments',
    'nudgeOnUncheckedChecklist',
    'skipOwnPrMerge',
    'scrollNudgeEnabled',
    'descriptionNudgeEnabled',
    'niceReviewBadgeEnabled',
    'showStatusPill'
  ];

  const NUMBER_IDS = [
    'secondsPerLine',
    'minSeconds',
    'maxSeconds',
    'minLinesToNudge',
    'deletionWeight',
    'idleTimeoutSec',
    'scrollSpeedVhPerSec',
    'scrollCooldownSec'
  ];

  let currentSettings = RN.normalizeSettings(RN.DEFAULT_SETTINGS);
  let customHosts = [];
  let overrideLog = [];
  let prStats = {};

  function setStatus(text, isError = false) {
    const el = document.getElementById('saveStatus');
    el.textContent = text;
    el.style.color = isError ? 'var(--danger)' : 'var(--success)';
    if (text) {
      setTimeout(() => {
        if (el.textContent === text) el.textContent = '';
      }, 3500);
    }
  }

  function linesFromTextarea(id) {
    return document
      .getElementById(id)
      .value.split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
  }

  function renderPackMeta(packId) {
    const select = document.getElementById('humorPackSelect');
    const tagline = document.getElementById('packTagline');
    if (select) select.value = packId || 'playful';
    const pack = RN.HUMOR_PACKS && RN.HUMOR_PACKS[packId];
    if (tagline) {
      tagline.textContent = pack
        ? pack.tagline
        : 'Custom message set — edit freely or export as JSON to share with your team.';
    }
  }

  function renderMessagesToFields(msgs) {
    document.getElementById('msgApproveMerge').value = msgs.approveMerge.join('\n');
    document.getElementById('msgScrollFast').value = msgs.scrollFast.join('\n');
    document.getElementById('msgUnresolvedComments').value = msgs.unresolvedComments.join('\n');
    document.getElementById('msgUncheckedChecklist').value = msgs.uncheckedChecklist.join('\n');
    document.getElementById('msgReadDescription').value = msgs.readDescription.join('\n');
    document.getElementById('msgNiceReview').value = msgs.niceReview.join('\n');
  }

  function renderSettings(s) {
    for (const id of CHECKBOX_IDS) {
      document.getElementById(id).checked = Boolean(s[id]);
    }
    for (const id of NUMBER_IDS) {
      document.getElementById(id).value = s[id];
    }
    renderPackMeta(s.humorPack);
    renderMessagesToFields(s.messages);
    renderSnoozedRepos(s.snoozedRepos);
  }

  function readFormIntoSettings() {
    const raw = Object.assign({}, currentSettings);
    for (const id of CHECKBOX_IDS) {
      raw[id] = document.getElementById(id).checked;
    }
    for (const id of NUMBER_IDS) {
      raw[id] = Number(document.getElementById(id).value);
    }
    raw.humorPack = document.getElementById('humorPackSelect').value;
    raw.messages = {
      approveMerge: linesFromTextarea('msgApproveMerge'),
      scrollFast: linesFromTextarea('msgScrollFast'),
      unresolvedComments: linesFromTextarea('msgUnresolvedComments'),
      uncheckedChecklist: linesFromTextarea('msgUncheckedChecklist'),
      readDescription: linesFromTextarea('msgReadDescription'),
      niceReview: linesFromTextarea('msgNiceReview')
    };
    return RN.normalizeSettings(raw);
  }

  function renderSnoozedRepos(repos) {
    const list = document.getElementById('snoozedReposList');
    list.innerHTML = '';
    if (!repos || repos.length === 0) {
      list.innerHTML = '<li class="empty-note">No snoozed repositories.</li>';
      return;
    }
    for (const repo of repos) {
      const li = document.createElement('li');
      li.className = 'chip';
      li.textContent = repo;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = '×';
      btn.setAttribute('aria-label', `Unsnooze ${repo}`);
      btn.addEventListener('click', async () => {
        currentSettings.snoozedRepos = currentSettings.snoozedRepos.filter((r) => r !== repo);
        await storageSet({ [RN.STORAGE_KEYS.SETTINGS]: currentSettings });
        renderSnoozedRepos(currentSettings.snoozedRepos);
        setStatus(`Unsnoozed ${repo}`);
      });
      li.appendChild(btn);
      list.appendChild(li);
    }
  }

  function renderCustomHosts() {
    const list = document.getElementById('customHostsList');
    list.innerHTML = '';
    if (!customHosts.length) {
      list.innerHTML = '<li class="empty-note">No custom hosts added yet.</li>';
      return;
    }
    for (const host of customHosts) {
      const li = document.createElement('li');
      li.className = 'chip';
      li.textContent = host.replace(/\/\*$/, '');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = '×';
      btn.setAttribute('aria-label', `Remove ${host}`);
      btn.addEventListener('click', async () => {
        customHosts = customHosts.filter((h) => h !== host);
        await storageSet({ [RN.STORAGE_KEYS.CUSTOM_HOSTS]: customHosts });
        if (typeof chrome !== 'undefined' && chrome.permissions) {
          try {
            await chrome.permissions.remove({ origins: [host] });
          } catch {
            // ignore
          }
        }
        if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
          chrome.runtime.sendMessage({ type: 'RN_SYNC_CUSTOM_HOSTS' });
        }
        renderCustomHosts();
        setStatus('Custom host removed.');
      });
      li.appendChild(btn);
      list.appendChild(li);
    }
  }

  function renderLog() {
    const wrap = document.getElementById('logContainer');
    if (!overrideLog.length) {
      wrap.innerHTML =
        '<p class="empty-note">No "I really reviewed it" overrides logged yet. Nice work!</p>';
      return;
    }

    const rows = overrideLog
      .slice()
      .reverse()
      .slice(0, 50)
      .map((entry) => {
        const when = new Date(entry.timestamp).toLocaleString();
        const tr = document.createElement('tr');
        const cells = [
          when,
          `${entry.platform || 'github'}: ${entry.repo || entry.prKey}`,
          entry.action || 'approve',
          `${entry.totalLines || 0} lines`,
          `${RN.formatDuration(entry.activeSeconds || 0)} / ${RN.formatDuration(entry.requiredSeconds || 0)}`
        ];
        for (const text of cells) {
          const td = document.createElement('td');
          td.textContent = text;
          tr.appendChild(td);
        }
        return tr;
      });

    const table = document.createElement('table');
    table.innerHTML =
      '<thead><tr><th>When</th><th>PR / MR</th><th>Action</th><th>Diff</th><th>Time / Target</th></tr></thead>';
    const tbody = document.createElement('tbody');
    for (const row of rows) tbody.appendChild(row);
    table.appendChild(tbody);
    wrap.innerHTML = '';
    wrap.appendChild(table);
  }

  async function init() {
    const data = await storageGet([
      RN.STORAGE_KEYS.SETTINGS,
      RN.STORAGE_KEYS.CUSTOM_HOSTS,
      RN.STORAGE_KEYS.OVERRIDE_LOG,
      RN.STORAGE_KEYS.PR_STATS
    ]);

    currentSettings = RN.normalizeSettings(data[RN.STORAGE_KEYS.SETTINGS]);
    customHosts = Array.isArray(data[RN.STORAGE_KEYS.CUSTOM_HOSTS])
      ? data[RN.STORAGE_KEYS.CUSTOM_HOSTS]
      : [];
    overrideLog = Array.isArray(data[RN.STORAGE_KEYS.OVERRIDE_LOG])
      ? data[RN.STORAGE_KEYS.OVERRIDE_LOG]
      : [];
    prStats = data[RN.STORAGE_KEYS.PR_STATS] || {};

    renderSettings(currentSettings);
    renderCustomHosts();
    renderLog();

    document.getElementById('saveBtn').addEventListener('click', async () => {
      currentSettings = readFormIntoSettings();
      await storageSet({ [RN.STORAGE_KEYS.SETTINGS]: currentSettings });
      renderSettings(currentSettings);
      setStatus('Settings saved locally.');
    });

    document.getElementById('humorPackSelect').addEventListener('change', (e) => {
      const packId = e.target.value;
      renderPackMeta(packId);
      if (RN.HUMOR_PACKS[packId]) {
        renderMessagesToFields(RN.getPackMessages(packId));
        setStatus(`Loaded "${RN.HUMOR_PACKS[packId].name}" pack (click Save to apply).`);
      }
    });

    document.getElementById('exportPackBtn').addEventListener('click', () => {
      const s = readFormIntoSettings();
      const pack = RN.HUMOR_PACKS[s.humorPack];
      const payload = {
        name: pack ? pack.name : 'Custom Review Nudge Pack',
        version: 1,
        messages: s.messages
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `review-nudge-pack-${s.humorPack || 'custom'}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setStatus('Exported shareable Humor Pack JSON.');
    });

    const importFileInput = document.getElementById('importPackFile');
    document.getElementById('importPackBtn').addEventListener('click', () => {
      importFileInput.value = '';
      importFileInput.click();
    });
    importFileInput.addEventListener('change', async () => {
      const file = importFileInput.files && importFileInput.files[0];
      if (!file) return;
      const text = await file.text();
      const imported = RN.parseImportedHumorPack(text);
      if (!imported) {
        setStatus('Invalid humor pack JSON — expected a "messages" object with message arrays.', true);
        return;
      }
      renderPackMeta('custom');
      renderMessagesToFields(imported.messages);
      setStatus(`Imported "${imported.name}" (click Save to apply).`);
    });

    document.getElementById('resetMessagesBtn').addEventListener('click', () => {
      const packId = document.getElementById('humorPackSelect').value;
      renderMessagesToFields(RN.getPackMessages(RN.HUMOR_PACKS[packId] ? packId : 'playful'));
      setStatus('Pack default messages restored (click Save to apply).');
    });

    document.getElementById('resetAllBtn').addEventListener('click', async () => {
      currentSettings = RN.normalizeSettings(RN.DEFAULT_SETTINGS);
      await storageSet({ [RN.STORAGE_KEYS.SETTINGS]: currentSettings });
      renderSettings(currentSettings);
      setStatus('All defaults restored.');
    });

    document.getElementById('addHostBtn').addEventListener('click', async () => {
      const input = document.getElementById('customHostInput');
      const pattern = RN.normalizeOriginPattern(input.value);
      if (!pattern) {
        setStatus('Enter a valid URL like https://gitlab.company.internal', true);
        return;
      }
      if (customHosts.includes(pattern)) {
        setStatus('That host is already configured.');
        return;
      }

      if (typeof chrome !== 'undefined' && chrome.permissions) {
        try {
          const granted = await chrome.permissions.request({ origins: [pattern] });
          if (!granted) {
            setStatus('Host permission was not granted.', true);
            return;
          }
        } catch (err) {
          setStatus(`Could not request host permission: ${err.message || err}`, true);
          return;
        }
      }

      customHosts.push(pattern);
      await storageSet({ [RN.STORAGE_KEYS.CUSTOM_HOSTS]: customHosts });
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
        chrome.runtime.sendMessage({ type: 'RN_SYNC_CUSTOM_HOSTS' });
      }
      input.value = '';
      renderCustomHosts();
      setStatus(`Added ${pattern.replace(/\/\*$/, '')}`);
    });

    document.getElementById('exportDataBtn').addEventListener('click', () => {
      const payload = {
        exportedAt: new Date().toISOString(),
        settings: currentSettings,
        overrideLog,
        prStats
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'review-nudge-local-export.json';
      a.click();
      URL.revokeObjectURL(url);
      setStatus('Exported local JSON.');
    });

    document.getElementById('clearHistoryBtn').addEventListener('click', async () => {
      overrideLog = [];
      prStats = {};
      await storageSet({
        [RN.STORAGE_KEYS.OVERRIDE_LOG]: [],
        [RN.STORAGE_KEYS.PR_STATS]: {}
      });
      renderLog();
      setStatus('Local history cleared.');
    });
  }

  init();
})();
