# Slow LGTM

A playful, **100% local** Manifest V3 browser extension (Chrome & Firefox) that gently nudges code reviewers to slow down on **GitHub Pull Requests** and **GitLab Merge Requests** instead of rubber-stamping 500-line AI-generated diffs in 10 seconds.

- **Good-natured, never blocking:** You can always proceed in one click ("I really reviewed it") or mute a PR altogether.
- **Zero servers, zero telemetry:** All thresholds, per-PR engagement timers, and local override logs stay strictly in `chrome.storage.local`.

![Slow LGTM speedcheck modal intercepting a quick approval with unresolved AI-bot comments and unchecked PR checklist callouts](docs/screenshots/github-speedcheck-modal.png)

---

## Screenshots

### Read-the-Description & Fast-Scroll Nudges
![Context First description nudge and rate-limited fast-scroll toast](docs/screenshots/scroll-and-description-nudges.png)

### "Nice Review" Reward Badge
![Emerald Nice Review badge celebrating real human engagement](docs/screenshots/nice-review-badge.png)

### Options & Shareable Humor Packs
![Slow LGTM Options page with toggles and thresholds](docs/screenshots/options-settings.png)

![6 built-in Humor Packs with JSON import and export](docs/screenshots/options-humor-packs.png)

---

## Features

- **Active review-time tracking:** Counts only visible-tab active time with idle detection (default 25s) and side-by-side IDE reading support (no strict window focus requirement). Separates diff time from Overview dwell and persists per PR/MR across reloads.
- **Approve & Merge speedcheck overlay:** Intercepts Approve and Merge actions (clicks, GitHub two-step Review changes → Approve, GitLab review drawer Approve checkbox, GitLab `/approve` & `/merge` quick actions, and `Cmd/Ctrl+Enter`) when active time is below the effective-lines threshold. Shows a rotating humorous message in a top-layer Shadow DOM `<dialog>` with **"OK, I'll look again"** and **"I really reviewed it"** (logged locally).
- **Smart false-positive protection:**
  - Skips merge nudges when you're merging your own PR/MR.
  - Discounts deletions (`0.3×`) and lock/generated files (`package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`, `go.sum`, `Cargo.lock`, `*.min.js`, `*.snap`, etc.).
  - Applies a soft diminishing-returns curve above 250 effective lines so large refactors stay realistic.
- **Fast-scroll nudge (rate-limited):** Measures scroll speed in **screens/sec (`vh/s`)** so it's DPI/zoom-independent, ignores programmatic file-tree/keyboard jumps, and enforces a configurable cooldown (default 90s) and per-PR cap.
- **Read-the-description nudge:** Reminds you once per PR if you jump straight into `/files`, `/changes`, or `/diffs` without spending a few seconds on a substantive description (stripping HTML comments and empty PR-template boilerplate).
- **Humor packs (with JSON import/export):** Switch between **Playful (Default)**, **Dry Sarcasm**, **No Meat-Proxy / LGTM Roast**, **Speed-Reader Roast**, **Software Architect**, and **Philosophical & Reflective** packs in Options, or export/import a custom JSON pack to share with your team or workshop group.
- **Never an annoying middleman:** One click on **"I really reviewed it"** proceeds immediately, or click **"Don't nudge on this PR"** to mute Slow LGTM for that PR altogether.
- **Unresolved comments & AI-bot detection:** Detects open review threads (including Copilot, CodeRabbit, SonarCloud, Qodo, Cursor Bugbot, and other `[bot]` reviewers) and gently calls them out before Approve or Merge, even when merging your own PR.
- **Unchecked PR/MR checklist detection:** Spots unchecked Markdown template tasks (`- [ ]`) in PR/MR descriptions while smartly ignoring mutually-exclusive *"Type of change"* radio-style checklists.
- **"Nice review" badge:** Recognizes genuine human attention (threshold time + per-file dwell keyed by file path, or review comments) with a subtle emerald badge and leaves you alone.
- **Options page & Popup:** Tune every threshold, edit rotating message lists, add self-hosted GitLab / GitHub Enterprise origins with **exact-origin** permissions, toggle Observe-only mode or per-repo snooze, inspect hook health, and export or wipe your local log.

---

## Install

### Option A: Download from GitHub Releases
Download the latest package from [GitHub Releases](https://github.com/marekdominiak/slow-lgtm/releases):
- **Chrome / Edge / Brave / Arc:** Download `slow-lgtm-chrome-v*.zip`, unzip it, open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select the unzipped folder.
- **Firefox (121+):** Download `slow-lgtm-firefox-v*.zip` (or `.xpi`), open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on...**, and select the downloaded file (or unzip and select `manifest.json`).

### Option B: Load Directly from Source (No Build Step)

#### Chrome / Edge / Brave / Arc
1. Open `chrome://extensions` (or `brave://extensions`, `edge://extensions`).
2. Enable **Developer mode** (top right).
3. Click **Load unpacked** and select the [`extension/`](extension/) folder from this repo.
4. Visit any GitHub PR (`https://github.com/<owner>/<repo>/pull/<number>`) or GitLab MR (`https://gitlab.com/<group>/<project>/-/merge_requests/<iid>`).

#### Firefox (121+)
1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on...** and select `extension/manifest.json`.
3. If Firefox prompts for host access, click the Slow LGTM toolbar icon and grant access for `github.com` / `gitlab.com`.

#### Build Packages Locally
```bash
npm run package
```
Generates `slow-lgtm-chrome-v*.zip`, `slow-lgtm-firefox-v*.zip`, `slow-lgtm-firefox-v*.xpi`, and `SHA256SUMS.txt` in `dist/`.

### Self-Hosted GitLab / GitHub Enterprise
Open **Slow LGTM -> Options**, scroll to **Self-Hosted GitLab / GitHub Enterprise**, enter your origin (e.g. `https://gitlab.company.internal`), and click **Add host**. The extension requests browser permission **only for that exact host** and dynamically registers its content scripts.

---

## Try the Local Demo Fixtures (Zero Setup)

You can test every nudge immediately without touching a real PR:

```bash
# From the repo root, serve locally:
npx --yes http-server -p 4173 -c-1 .
# Or with Python:
python3 -m http.server 4173
```

Then open in your browser:
- **GitHub PR fixture:** `http://localhost:4173/demo/github-pr-fixture.html`
- **GitLab MR fixture:** `http://localhost:4173/demo/gitlab-mr-fixture.html`
- **Options UI:** `http://localhost:4173/extension/src/options.html`

Try clicking **Review changes ▾ → Submit review** (Approve), **Confirm merge**, or **Approve** on GitLab right away, or use the demo toolbar buttons to preview the scroll-speed toast and Nice Review badge.

---

## How It Works

```text
extension/
├── manifest.json                 # MV3 manifest (Chrome + Firefox Gecko ID, exact-origin optional hosts)
├── icons/                        # 16/48/128 PNG icons
└── src/
    ├── core/
    │   ├── config.js             # Defaults, clamping/validation, pruning, exact-origin normalizer
    │   ├── heuristics.js         # Effective lines, sublinear threshold, active timer, description parser
    │   ├── scroll.js             # DPI-independent vh/s scroll velocity detector with cooldown & jump filter
    │   └── messages.js           # Rotating non-repeating message bag + template interpolation
    ├── platforms/
    │   └── detect.js             # GitHub PR & GitLab MR adapters, commit-action classifier, hook health
    ├── content/
    │   ├── overlay.js            # Shadow DOM top-layer <dialog> modal, toasts, subtle corner timer pill
    │   └── main.js               # Window capture-phase hooks, IntersectionObserver dwell, SPA tracking
    ├── background.js             # Dynamic content-script registration for self-hosted origins
    ├── options.{html,css,js}     # Full settings, message lists, self-hosted origins, local log export/wipe
    └── popup.{html,css,js}       # Live review pacing, hook health indicator, quick repo snooze
```

For the full feasibility analysis, architecture comparison, and independent critique synthesis, see [`docs/assessment.md`](docs/assessment.md).

---

## Development & Tests

Requires Node.js >= 20 (zero external dependencies):

```bash
npm test
```

Runs unit tests covering heuristics, active/idle timing, effective-line weighting, scroll velocity & cooldowns, message rotation, URL parsing, GitHub/GitLab click & `Cmd+Enter` classification, and manifest/fixture integrity.

---

## Privacy

- **Zero network calls:** Slow LGTM never fetches remote resources or phones home.
- **Local-only storage:** Settings, per-PR timers (capped at 200), and "I really reviewed it" logs (capped at 200) live strictly in `chrome.storage.local` (never `storage.sync`), and can be exported or wiped anytime from Options.
