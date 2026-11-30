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

  const HOST_ID = 'review-nudge-shadow-host';

  const STYLES = `
    :host {
      all: initial;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      color-scheme: light dark;
    }

    *, *::before, *::after {
      box-sizing: border-box;
    }

    dialog.rn-dialog {
      padding: 0;
      border: 1px solid rgba(120, 128, 150, 0.28);
      border-radius: 16px;
      background: #ffffff;
      color: #111827;
      max-width: 470px;
      width: calc(100vw - 32px);
      box-shadow: 0 24px 64px rgba(15, 23, 42, 0.28), 0 4px 16px rgba(15, 23, 42, 0.12);
      overflow: hidden;
      animation: rn-pop 180ms cubic-bezier(0.2, 0.9, 0.2, 1.05);
    }

    dialog.rn-dialog::backdrop {
      background: rgba(15, 23, 42, 0.52);
      backdrop-filter: blur(4px);
    }

    @media (prefers-color-scheme: dark) {
      dialog.rn-dialog {
        background: #161b22;
        color: #f0f6fc;
        border-color: rgba(139, 148, 158, 0.3);
      }
    }

    @keyframes rn-pop {
      from { opacity: 0; transform: translateY(8px) scale(0.97); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }

    @keyframes rn-slide-in {
      from { opacity: 0; transform: translateY(12px); }
      to { opacity: 1; transform: translateY(0); }
    }

    .rn-dialog-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 16px 20px 12px;
      background: linear-gradient(135deg, rgba(245, 158, 11, 0.14), rgba(99, 102, 241, 0.12));
      border-bottom: 1px solid rgba(120, 128, 150, 0.16);
    }

    .rn-eyebrow {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: #b45309;
    }

    @media (prefers-color-scheme: dark) {
      .rn-eyebrow { color: #fbbf24; }
    }

    .rn-badge-dot {
      width: 9px;
      height: 9px;
      border-radius: 999px;
      background: #f59e0b;
      box-shadow: 0 0 0 3px rgba(245, 158, 11, 0.25);
    }

    .rn-close-x {
      appearance: none;
      border: none;
      background: transparent;
      color: inherit;
      opacity: 0.65;
      font-size: 18px;
      line-height: 1;
      cursor: pointer;
      padding: 4px 6px;
      border-radius: 6px;
    }

    .rn-close-x:hover {
      opacity: 1;
      background: rgba(120, 128, 150, 0.16);
    }

    .rn-dialog-body {
      padding: 20px;
    }

    .rn-message {
      margin: 0 0 16px;
      font-size: 17px;
      line-height: 1.48;
      font-weight: 600;
    }

    .rn-metrics {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
      margin-bottom: 14px;
    }

    .rn-callouts {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin-bottom: 16px;
    }

    .rn-callout {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 11px;
      border-radius: 9px;
      font-size: 12.5px;
      font-weight: 600;
      background: rgba(245, 158, 11, 0.13);
      border: 1px solid rgba(245, 158, 11, 0.32);
      color: #b45309;
    }

    @media (prefers-color-scheme: dark) {
      .rn-callout {
        color: #fcd34d;
        background: rgba(245, 158, 11, 0.14);
        border-color: rgba(251, 191, 36, 0.28);
      }
    }

    .rn-metric {
      padding: 10px 12px;
      border-radius: 10px;
      background: rgba(148, 163, 184, 0.12);
      border: 1px solid rgba(148, 163, 184, 0.18);
    }

    .rn-metric-label {
      display: block;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      opacity: 0.68;
      margin-bottom: 3px;
    }

    .rn-metric-value {
      font-size: 15px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }

    .rn-actions {
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
    }

    .rn-btn {
      appearance: none;
      border-radius: 10px;
      padding: 10px 16px;
      font-size: 13.5px;
      font-weight: 600;
      cursor: pointer;
      transition: transform 120ms ease, filter 120ms ease, background 120ms ease;
      font-family: inherit;
    }

    .rn-btn:active {
      transform: translateY(1px);
    }

    .rn-btn-primary {
      flex: 1 1 180px;
      border: none;
      background: #4f46e5;
      color: #ffffff;
    }

    .rn-btn-primary:hover {
      filter: brightness(1.08);
    }

    .rn-btn-secondary {
      flex: 1 1 160px;
      border: 1px solid rgba(120, 128, 150, 0.35);
      background: transparent;
      color: inherit;
    }

    .rn-btn-secondary:hover {
      background: rgba(148, 163, 184, 0.14);
    }

    .rn-footnote {
      margin: 14px 0 0;
      font-size: 11.5px;
      opacity: 0.72;
      line-height: 1.45;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }

    .rn-skip-link {
      appearance: none;
      border: none;
      background: transparent;
      color: inherit;
      text-decoration: underline;
      text-underline-offset: 2px;
      font: inherit;
      font-size: 11.5px;
      cursor: pointer;
      padding: 0;
      opacity: 0.85;
    }

    .rn-skip-link:hover {
      opacity: 1;
    }

    /* Floating toast stack */
    .rn-toast-stack {
      position: fixed;
      right: 18px;
      bottom: 58px;
      z-index: 2147483640;
      display: flex;
      flex-direction: column;
      gap: 10px;
      max-width: 360px;
      width: calc(100vw - 36px);
      pointer-events: none;
    }

    .rn-toast {
      pointer-events: auto;
      background: #ffffff;
      color: #111827;
      border: 1px solid rgba(120, 128, 150, 0.25);
      border-left-width: 4px;
      border-radius: 12px;
      padding: 12px 14px;
      box-shadow: 0 12px 32px rgba(15, 23, 42, 0.18);
      animation: rn-slide-in 180ms ease-out;
    }

    @media (prefers-color-scheme: dark) {
      .rn-toast {
        background: #161b22;
        color: #f0f6fc;
        border-color: rgba(139, 148, 158, 0.28);
      }
    }

    .rn-toast[data-tone="scroll"] { border-left-color: #f59e0b; }
    .rn-toast[data-tone="description"] { border-left-color: #6366f1; }
    .rn-toast[data-tone="nice"] { border-left-color: #10b981; }
    .rn-toast[data-tone="info"] { border-left-color: #0ea5e9; }

    .rn-toast-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 6px;
    }

    .rn-toast-title {
      font-size: 11.5px;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      opacity: 0.78;
    }

    .rn-toast-msg {
      margin: 0;
      font-size: 13.5px;
      line-height: 1.45;
    }

    .rn-toast-preview {
      margin: 8px 0 0;
      padding: 8px 10px;
      border-radius: 8px;
      background: rgba(148, 163, 184, 0.12);
      font-size: 12px;
      line-height: 1.4;
      opacity: 0.9;
    }

    .rn-toast-actions {
      display: flex;
      gap: 8px;
      margin-top: 10px;
    }

    .rn-toast-btn {
      appearance: none;
      border: 1px solid rgba(120, 128, 150, 0.3);
      background: transparent;
      color: inherit;
      border-radius: 8px;
      padding: 5px 10px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      text-decoration: none;
      display: inline-flex;
      align-items: center;
    }

    .rn-toast-btn:hover {
      background: rgba(148, 163, 184, 0.15);
    }

    .rn-toast-btn-accent {
      background: #4f46e5;
      border-color: #4f46e5;
      color: #ffffff;
    }

    .rn-toast-btn-accent:hover {
      filter: brightness(1.08);
      background: #4f46e5;
    }

    /* Subtle corner status pill */
    .rn-pill {
      position: fixed;
      right: 18px;
      bottom: 14px;
      z-index: 2147483639;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 6px 12px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      background: rgba(255, 255, 255, 0.94);
      color: #1f2937;
      border: 1px solid rgba(120, 128, 150, 0.26);
      box-shadow: 0 4px 16px rgba(15, 23, 42, 0.12);
      backdrop-filter: blur(8px);
      cursor: default;
      user-select: none;
      transition: opacity 150ms ease, border-color 150ms ease;
    }

    @media (prefers-color-scheme: dark) {
      .rn-pill {
        background: rgba(22, 27, 34, 0.92);
        color: #e6edf3;
        border-color: rgba(139, 148, 158, 0.28);
      }
    }

    .rn-pill[data-state="nice"] {
      border-color: rgba(16, 185, 129, 0.55);
    }

    .rn-pill-dot {
      width: 8px;
      height: 8px;
      border-radius: 999px;
      background: #6366f1;
    }

    .rn-pill[data-state="idle"] .rn-pill-dot { background: #9ca3af; }
    .rn-pill[data-state="nice"] .rn-pill-dot { background: #10b981; }
    .rn-pill[data-state="snoozed"] .rn-pill-dot { background: #9ca3af; }
  `;

  function createOverlayController(doc) {
    const documentRef = doc || document;
    let host = null;
    let shadow = null;
    let toastStack = null;
    let pillEl = null;
    let activeDialog = null;

    function ensureMounted() {
      if (host && host.isConnected && shadow) return;
      const existing = documentRef.getElementById(HOST_ID);
      if (existing) existing.remove();

      host = documentRef.createElement('div');
      host.id = HOST_ID;
      shadow = host.attachShadow({ mode: 'open' });

      const styleEl = documentRef.createElement('style');
      styleEl.textContent = STYLES;
      shadow.appendChild(styleEl);

      toastStack = documentRef.createElement('div');
      toastStack.className = 'rn-toast-stack';
      toastStack.setAttribute('aria-live', 'polite');
      shadow.appendChild(toastStack);

      pillEl = documentRef.createElement('div');
      pillEl.className = 'rn-pill';
      pillEl.style.display = 'none';
      shadow.appendChild(pillEl);

      // Stop keyboard shortcuts from bubbling out of our Shadow DOM into GitHub/GitLab hotkeys
      shadow.addEventListener('keydown', (e) => {
        e.stopPropagation();
      });

      (documentRef.body || documentRef.documentElement).appendChild(host);
    }

    function showConfirmModal({
      actionLabel,
      message,
      linesChanged,
      activeSecondsFormatted,
      requiredSecondsFormatted,
      filesViewedText,
      callouts = [],
      onLookAgain,
      onProceed,
      onSkipPr
    }) {
      ensureMounted();
      if (activeDialog) {
        try {
          activeDialog.close();
        } catch {
          // ignore
        }
        activeDialog.remove();
        activeDialog = null;
      }

      const dialog = documentRef.createElement('dialog');
      dialog.className = 'rn-dialog';
      dialog.setAttribute('aria-labelledby', 'rn-modal-title');

      const header = documentRef.createElement('div');
      header.className = 'rn-dialog-header';

      const eyebrow = documentRef.createElement('span');
      eyebrow.className = 'rn-eyebrow';
      eyebrow.id = 'rn-modal-title';
      eyebrow.innerHTML = '<span class="rn-badge-dot"></span> Review Nudge · Speedcheck';

      const closeBtn = documentRef.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'rn-close-x';
      closeBtn.setAttribute('aria-label', 'Close');
      closeBtn.textContent = '×';

      header.appendChild(eyebrow);
      header.appendChild(closeBtn);

      const body = documentRef.createElement('div');
      body.className = 'rn-dialog-body';

      const msgEl = documentRef.createElement('p');
      msgEl.className = 'rn-message';
      msgEl.textContent = message;

      const metrics = documentRef.createElement('div');
      metrics.className = 'rn-metrics';

      const metricItems = [
        { label: 'Diff size', value: `${linesChanged} lines` },
        { label: 'Active time', value: `${activeSecondsFormatted} / ${requiredSecondsFormatted}` },
        { label: 'Files checked', value: filesViewedText }
      ];

      for (const item of metricItems) {
        const box = documentRef.createElement('div');
        box.className = 'rn-metric';
        const lbl = documentRef.createElement('span');
        lbl.className = 'rn-metric-label';
        lbl.textContent = item.label;
        const val = documentRef.createElement('span');
        val.className = 'rn-metric-value';
        val.textContent = item.value;
        box.appendChild(lbl);
        box.appendChild(val);
        metrics.appendChild(box);
      }

      const actions = documentRef.createElement('div');
      actions.className = 'rn-actions';

      const lookAgainBtn = documentRef.createElement('button');
      lookAgainBtn.type = 'button';
      lookAgainBtn.className = 'rn-btn rn-btn-primary';
      lookAgainBtn.textContent = "OK, I'll look again";

      const proceedBtn = documentRef.createElement('button');
      proceedBtn.type = 'button';
      proceedBtn.className = 'rn-btn rn-btn-secondary';
      proceedBtn.textContent = 'I really reviewed it';

      actions.appendChild(lookAgainBtn);
      actions.appendChild(proceedBtn);

      const footnote = documentRef.createElement('div');
      footnote.className = 'rn-footnote';
      const noteText = documentRef.createElement('span');
      noteText.textContent = `Never blocking — "${proceedBtn.textContent}" lets your ${actionLabel} through locally.`;
      footnote.appendChild(noteText);

      if (typeof onSkipPr === 'function') {
        const skipBtn = documentRef.createElement('button');
        skipBtn.type = 'button';
        skipBtn.className = 'rn-skip-link';
        skipBtn.textContent = "Don't nudge on this PR";
        skipBtn.addEventListener('click', () => {
          cleanup();
          onSkipPr();
        });
        footnote.appendChild(skipBtn);
      }

      body.appendChild(msgEl);
      body.appendChild(metrics);

      if (Array.isArray(callouts) && callouts.length > 0) {
        const calloutBox = documentRef.createElement('div');
        calloutBox.className = 'rn-callouts';
        for (const text of callouts) {
          const item = documentRef.createElement('div');
          item.className = 'rn-callout';
          item.textContent = text;
          calloutBox.appendChild(item);
        }
        body.appendChild(calloutBox);
      }

      body.appendChild(actions);
      body.appendChild(footnote);

      dialog.appendChild(header);
      dialog.appendChild(body);
      shadow.appendChild(dialog);
      activeDialog = dialog;

      function cleanup() {
        try {
          if (dialog.open) dialog.close();
        } catch {
          // ignore
        }
        dialog.remove();
        if (activeDialog === dialog) activeDialog = null;
      }

      lookAgainBtn.addEventListener('click', () => {
        cleanup();
        if (typeof onLookAgain === 'function') onLookAgain();
      });

      closeBtn.addEventListener('click', () => {
        cleanup();
        if (typeof onLookAgain === 'function') onLookAgain();
      });

      proceedBtn.addEventListener('click', () => {
        cleanup();
        if (typeof onProceed === 'function') onProceed();
      });

      dialog.addEventListener('cancel', (e) => {
        e.preventDefault();
        cleanup();
        if (typeof onLookAgain === 'function') onLookAgain();
      });

      // Clicking outside the dialog backdrop closes it cleanly
      dialog.addEventListener('click', (e) => {
        if (e.target === dialog) {
          cleanup();
          if (typeof onLookAgain === 'function') onLookAgain();
        }
      });

      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', 'true');
      }
      lookAgainBtn.focus();
    }

    function showToast({
      id,
      tone = 'info',
      title,
      message,
      previewText = '',
      ctaLabel = '',
      ctaHref = '',
      onCta = null,
      autoHideMs = 9000
    }) {
      ensureMounted();

      if (id) {
        const existing = toastStack.querySelector(`[data-toast-id="${id}"]`);
        if (existing) existing.remove();
      }

      const toast = documentRef.createElement('div');
      toast.className = 'rn-toast';
      toast.dataset.tone = tone;
      if (id) toast.dataset.toastId = id;

      const top = documentRef.createElement('div');
      top.className = 'rn-toast-top';

      const titleEl = documentRef.createElement('span');
      titleEl.className = 'rn-toast-title';
      titleEl.textContent = title;

      const closeBtn = documentRef.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'rn-close-x';
      closeBtn.setAttribute('aria-label', 'Dismiss');
      closeBtn.textContent = '×';
      closeBtn.addEventListener('click', () => toast.remove());

      top.appendChild(titleEl);
      top.appendChild(closeBtn);

      const msgEl = documentRef.createElement('p');
      msgEl.className = 'rn-toast-msg';
      msgEl.textContent = message;

      toast.appendChild(top);
      toast.appendChild(msgEl);

      if (previewText) {
        const prev = documentRef.createElement('div');
        prev.className = 'rn-toast-preview';
        prev.textContent = previewText;
        toast.appendChild(prev);
      }

      if (ctaLabel) {
        const actions = documentRef.createElement('div');
        actions.className = 'rn-toast-actions';

        if (ctaHref) {
          const link = documentRef.createElement('a');
          link.className = 'rn-toast-btn rn-toast-btn-accent';
          link.href = ctaHref;
          link.textContent = ctaLabel;
          actions.appendChild(link);
        } else if (typeof onCta === 'function') {
          const btn = documentRef.createElement('button');
          btn.type = 'button';
          btn.className = 'rn-toast-btn rn-toast-btn-accent';
          btn.textContent = ctaLabel;
          btn.addEventListener('click', () => {
            onCta();
            toast.remove();
          });
          actions.appendChild(btn);
        }

        const dismissBtn = documentRef.createElement('button');
        dismissBtn.type = 'button';
        dismissBtn.className = 'rn-toast-btn';
        dismissBtn.textContent = 'Got it';
        dismissBtn.addEventListener('click', () => toast.remove());
        actions.appendChild(dismissBtn);

        toast.appendChild(actions);
      }

      toastStack.appendChild(toast);

      if (autoHideMs > 0) {
        setTimeout(() => {
          if (toast.isConnected) toast.remove();
        }, autoHideMs);
      }

      return toast;
    }

    function updateStatusPill({ visible, state = 'tracking', text = '', title = '' }) {
      ensureMounted();
      if (!visible) {
        pillEl.style.display = 'none';
        return;
      }
      pillEl.style.display = 'inline-flex';
      pillEl.dataset.state = state;
      pillEl.title = title;
      pillEl.innerHTML = '';

      const dot = documentRef.createElement('span');
      dot.className = 'rn-pill-dot';
      const span = documentRef.createElement('span');
      span.textContent = text;
      pillEl.appendChild(dot);
      pillEl.appendChild(span);
    }

    function destroy() {
      if (host && host.isConnected) host.remove();
      host = null;
      shadow = null;
      toastStack = null;
      pillEl = null;
      activeDialog = null;
    }

    return {
      showConfirmModal,
      showToast,
      updateStatusPill,
      destroy
    };
  }

  return {
    createOverlayController
  };
});
