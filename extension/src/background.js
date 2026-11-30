'use strict';

const CUSTOM_HOSTS_KEY = 'rn_custom_hosts_v1';
const DYNAMIC_SCRIPT_ID = 'review-nudge-custom-hosts';

const CONTENT_SCRIPT_FILES = [
  'src/core/config.js',
  'src/core/messages.js',
  'src/core/heuristics.js',
  'src/core/scroll.js',
  'src/platforms/detect.js',
  'src/content/overlay.js',
  'src/content/main.js'
];

async function syncCustomHostScripts() {
  if (!chrome.scripting || !chrome.storage || !chrome.storage.local) return;
  const data = await chrome.storage.local.get([CUSTOM_HOSTS_KEY]);
  const hosts = Array.isArray(data[CUSTOM_HOSTS_KEY]) ? data[CUSTOM_HOSTS_KEY] : [];

  // Unregister previous dynamic script cleanly
  try {
    await chrome.scripting.unregisterContentScripts({ ids: [DYNAMIC_SCRIPT_ID] });
  } catch {
    // Ignore when not registered yet
  }

  if (hosts.length === 0) return;

  // Keep only origins for which permission is currently granted
  const grantedMatches = [];
  for (const originPattern of hosts) {
    try {
      const ok = await chrome.permissions.contains({ origins: [originPattern] });
      if (ok) {
        grantedMatches.push(originPattern);
      }
    } catch {
      // ignore invalid pattern
    }
  }

  if (grantedMatches.length === 0) return;

  try {
    await chrome.scripting.registerContentScripts([
      {
        id: DYNAMIC_SCRIPT_ID,
        matches: grantedMatches,
        js: CONTENT_SCRIPT_FILES,
        runAt: 'document_idle'
      }
    ]);
  } catch (err) {
    console.warn('[Review Nudge] Failed to register custom host scripts:', err);
  }
}

chrome.runtime.onInstalled.addListener(() => {
  syncCustomHostScripts();
});

chrome.runtime.onStartup.addListener(() => {
  syncCustomHostScripts();
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === 'RN_SYNC_CUSTOM_HOSTS') {
    syncCustomHostScripts()
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }
  return false;
});
