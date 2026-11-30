# Review Nudge: Feasibility & Architecture Assessment

## 1. Executive Summary & Verdict

**Verdict: Feasible and worth building as a Manifest V3 Browser Extension (Chrome & Firefox WebExtensions).**

AI coding assistants have dramatically increased PR size and volume while reviewer attention has remained fixed, making 10-second "LGTM" rubber-stamping common. A **100% local MV3 browser extension** is the right architecture because:
1. Only client-side code can observe genuine reading engagement (active tab visibility, pointer/keyboard activity, per-file dwell, scroll pace, and description reading).
2. Pre-click interception on Approve/Merge lets the nudge feel like a playful personal tap on the shoulder, whereas server-side bots post public PR comments that feel bureaucratic or punitive.
3. Keeping the core heuristics in framework-free JS modules leaves the door open for a future userscript wrapper for locked-down corporate browsers without adding build complexity to the MVP.

---

## 2. Architecture Options Comparison

| Criterion | MV3 Browser Extension | Userscript (Tampermonkey) | GitHub App / GitLab Webhook | Hybrid (Extension + Bot) |
| :--- | :--- | :--- | :--- | :--- |
| **Observes real engagement** (visible tab, pointer/keyboard, scroll pace, per-file dwell) | Yes | Yes | No (wall-clock timestamps only) | Yes |
| **Pre-click Approve/Merge nudge** | Yes (capture-phase listeners) | Yes | No (post-hoc comments or merge checks only) | Yes |
| **Self-hosted GitLab / GHE** | Yes (exact-origin `permissions.request` + dynamic content scripts) | Very easy (`@match`) | Requires per-instance app/webhook install | Requires both |
| **Install friction** | Low (Load Unpacked or browser store; note corporate allowlists) | Medium (requires userscript manager first) | Zero for individuals, high for org admins | High |
| **Options UI & local state** | Native Options page + Popup + `chrome.storage` | Custom injected UI + `GM_setValue` | Repo YAML config | Split config |
| **Privacy & zero-server** | 100% local, zero network | 100% local, zero network | Requires server/worker hosting | Temptation to send metrics to server |
| **Team rollout** | Opt-in (or `chrome.storage.managed` for shared message packs) | Share `.user.js` | Org-wide by default | Org-wide + opt-in |

### Known Bypass Surfaces (Intentional)
Because Review Nudge is a **playful self-coaching tool** rather than a compliance gate, it intentionally does **not** attempt to cover non-browser paths: `gh pr review --approve`, `gh pr merge`, IDE PR extensions (VS Code GitHub/GitLab), mobile apps, API calls, or auto-merge triggered outside the browser.

### Cross-Browser & Distribution Notes
- **Self-hosted GitLab / GHE:** Declare `optional_host_permissions` in the manifest, but at runtime call `chrome.permissions.request({ origins: ["https://gitlab.acme.io/*"] })` **only for the exact origin** the user enters in Options (triggered by a user click), then register content scripts dynamically via `chrome.scripting.registerContentScripts`. Never prompt for "read and change all your data on all websites."
- **Firefox MV3:** Include `browser_specific_settings.gecko.id`, check `permissions.contains()` at runtime in the popup (showing a "Grant site access" button if missing), and avoid relying on the Navigation API (use `popstate` + lightweight URL-change detection).
- **Locked-down corporate laptops:** Keep core logic framework-free so a userscript build can be emitted later for environments with strict extension allowlists.

---

## 3. DOM Interception Feasibility & Stability

### Interception Pattern (Capture Phase + Safe Pass-Through)
Replacing or cloning GitHub/GitLab buttons breaks under React and Vue reconciliation. Instead:
1. Register capture-phase listeners on **`window`** (running ahead of `document`-level Catalyst/React/Vue handlers) for `click`, `submit`, and `keydown`.
2. Cover **all browser commit paths**, not just single clicks:
   - **GitHub:** "Submit review" when the "Approve" radio is selected; "Merge pull request" / "Confirm merge" / "Squash and merge" / "Rebase and merge" / "Enable auto-merge" / "Add to merge queue" / "Bypass rules and merge"; `Cmd/Ctrl+Enter` inside the review textarea when Approve is selected.
   - **GitLab:** `[data-testid="approve-button"]`, `[data-testid="merge-button"]`, legacy `[data-qa-selector="..."]`, review drawer "Approve" checkbox on Submit review, "Set to auto-merge" / "Merge when pipeline succeeds", and quick actions (`/approve`, `/merge`, `/submit_review`) typed into comment textareas on submit or `Cmd/Ctrl+Enter`.
3. **Avoid fragile blind `.click()` replays:** GitHub's merge box and GitLab's MR widget poll and re-render, so a stored button reference can detach or change state while the overlay is open, and synthetic clicks (`isTrusted === false`) re-enter capture listeners. Instead, when the user clicks **"I really reviewed it"**:
   - Grant a **10-second pass-through window** for this PR/action (logged locally).
   - Check whether the original button is still `isConnected && !disabled` (or re-query it). If safe, invoke `.click()` inside the pass-through window; otherwise close the modal with a quick toast ("You're cleared for 10s. Click it again").
4. **Top-layer & focus-trap safety:** Render overlays in a **Shadow DOM** host using native `<dialog>.showModal()` (top layer) and stop `keydown` propagation from our UI so Primer React dialogs / GitLab modals cannot steal focus or swallow `Escape`.

### Platform Stability & Visible Fail-Open
- **GitHub:** Migrating PR views ("Files changed" / `/changes` and merge box) to React/Primer. Use layered selectors: semantic form attributes (`input[name="pull_request_review[event]"][value="approve"]`), `data-testid`, and scoped accessible-name text matching. Support both `/files` and `/changes` diff URLs, plus SPA navigation via `popstate`, `history` observation, and URL checks (not Turbo events alone).
- **GitLab:** Vue UI with relatively stable `data-testid` attributes plus legacy `data-qa-selector` and scoped text fallbacks across self-hosted versions.
- **Visible fail-open:** Never break or block GitHub/GitLab if a DOM update changes selectors. Surface hook health in the extension popup (e.g. "Page detected: GitHub PR · Hooks active") and back platform adapters with HTML fixture tests.

---

## 4. Heuristics: What Works vs. Pitfalls

### Active Review Time & Idle Detection
- Count time whenever `document.visibilityState === 'visible'` AND the user has recent activity (`mousemove`, `wheel`, `scroll`, `keydown`, `pointerdown`, `selectionchange`) within the idle window (default **25s**, with a slight grace buffer for unfocused visible windows).
- **Why not require `document.hasFocus()`?** Engineers frequently read a GitHub diff on one monitor while typing notes or checking code in an IDE on the other. Requiring strict focus undercounts genuine side-by-side reviews; `mousemove` and `wheel` still fire on visible unfocused windows.
- Track **`diffActiveMs`** separately from **`overviewActiveMs`** so sitting on CI logs doesn't count as diff review, while dwelling on Overview satisfies the description-read check.
- Persist per-PR state in `chrome.storage.local` keyed by normalized PR/MR ID so reloads and tab switches preserve progress.

### Effective Lines & Time Threshold
- **Source of truth:** Read diff totals (`+additions −deletions`) from PR/MR header metadata rather than counting rendered DOM diff rows (which undercount under GitHub's diff virtualization and lazy "Load diff" blocks).
- **Effective line weighting:**
  - Discount deletions (default `0.3×`) since deleting code generally requires less reading time than verifying new logic.
  - Exclude or heavily discount generated/lock files (`package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`, `go.sum`, `Cargo.lock`, `*.min.js`, `*.snap`, and GitHub/GitLab generated-file markers) when file-level stats are available.
- **Threshold curve:** Skip tiny PRs (`< minLines`, default 15 effective lines). Above that, apply `secondsPerLine` (default `0.35s`) with a **soft diminishing-returns taper** past 250 effective lines (`250 + Math.sqrt((effectiveLines - 250) * 80)`), clamped to `[minSeconds, maxSeconds]` (default `15s to 240s`). This keeps the Options knob intuitive while preventing absurd 20-minute demands on huge refactors.

### Handling High-Pain False Positives
- **Author merging own PR:** Detect when the logged-in viewer matches the PR/MR author. Do **not** nag an author for "reviewing too fast" when merging their own PR (they wrote it!).
- **Per-file dwell under virtualization:** Track viewed files keyed by **file path** (not DOM node identity) via `IntersectionObserver`, crediting files that accumulate >= 3s of active visibility or were already marked "Viewed" before this session (while ignoring rapid-fire "Viewed" clicking across many files in a few seconds).
- **"Nice review" badge:** Reward genuine engagement (reaching the time threshold alongside reasonable file coverage or leaving comments) with a subtle, dismissible corner pill instead of only rewarding raw elapsed time.

### Scroll-Velocity Nudge
- Measure scroll speed in **viewport-heights per second (`vh/s`)** rather than raw `px/s` so behavior is consistent across Retina DPI, zoom levels, and monitor heights.
- Require **sustained** speed (e.g. `> 3.2 vh/s` sustained for `>= 700ms`) on the diff view, ignoring programmatic jumps (`hashchange`, file-tree clicks, `keydown` find/End jumps for ~350ms).
- Guard with a **cooldown** (default `90s`), a per-PR cap (default `2`), and suppress once the reviewer has already met the review threshold.

### Read-the-Description Nudge
- Detect whether the PR/MR has a substantive description after stripping HTML comments, empty template headings, and unchecked boilerplate checklists (min ~40 meaningful characters).
- When the reviewer lands directly on `/files`, `/changes`, or `/diffs` without having dwelled on Overview/description, show a gentle, dismissible Shadow DOM nudge card (once per PR) with a quick link to Overview (and a short preview when available).

### Humor Longevity
- Rotate messages without repeating until the pool is exhausted, support user-editable message lists in Options, and offer a per-repo snooze toggle so inside jokes stay fun instead of stale.

---

## 5. Privacy, Ethics & Team Adoption

- **100% local, zero telemetry:** No network requests, no analytics, no remote config.
- **Storage hygiene:** Store settings in `chrome.storage.local` (or `sync` for non-sensitive settings only), and keep all per-PR records (which contain private repo names and PR numbers) **strictly in `chrome.storage.local`**, automatically pruned (e.g. capped at 200 recent PRs) with one-click **Export / Wipe local history** in Options.
- **Store disclosure note:** Even zero-network extensions read page content and require a clear privacy disclosure if ever published to Chrome Web Store or Firefox AMO.
- **Personal vs. team use:** Best adopted personally or voluntarily by a team (sharing a witty message pack JSON, or via `chrome.storage.managed` for orgs that want a shared default pack without forcing installs). Never send review durations to PR comments or management dashboards; Goodhart's Law turns humor into mouse-jiggler theatre.

---

## 6. Existing Tools Landscape

- **Rubber-stamp accelerators (opposite goal):** *GitHub LGTM* extensions and novelty USB/Bluetooth LGTM stamps speed up approvals.
- **Per-file review-state tools (closest prior art):** *Reviewable* and *Gerrit* track per-file reviewed state rigorously, though as full review platforms rather than playful browser nudges.
- **Native platform guardrails:** GitHub CODEOWNERS, "Dismiss stale pull request approvals", GitLab approval rules, and GitLab password re-auth on approval enforce policy, not reading behavior.
- **Org metrics & CI bots:** *Swarmia*, *LinearB* (org-level PR size vs review depth & AI-code tracking), and *Danger.js* / custom GitHub Apps (wall-clock or PR-size warnings in CI/comments).
- **Stalled-PR reminders:** *NudgePR* and Slack/IDE reminder bots nudge reviewers to *start* waiting reviews rather than slow down during review. (Note: check for name collisions with existing "Review Nudge" tools before any future store listing.)
- **PR UX helpers:** *Refined GitHub*, *Unsubmitted Review Alert*, and review-timer extensions (e.g. *PullMate*).
- **White space:** Playful, local-only, behavioral anti-rubber-stamp coaching (active dwell + scroll pace + description reminder + humor on Approve/Merge) remains largely unaddressed.

---

## 7. Independent Critique & Synthesis (Claude Opus 5.5)

An independent review of the draft assessment was run on **Claude Opus 5.5**.

### Points Adopted
- **Exact-origin optional permissions** (`permissions.request` for the user's specific self-hosted GitLab origin only) and explicit Firefox MV3 runtime permission / `gecko.id` / non-Navigation-API notes.
- **Non-click commit paths:** `Cmd/Ctrl+Enter` capture on `window`, GitLab quick actions (`/approve`, `/merge`, `/submit_review`), GitLab review-drawer Approve checkbox, and auto-merge / merge-queue variants.
- **Safe pass-through & top-layer overlays:** Time-boxed bypass window + `isConnected && !disabled` re-check instead of blind element replay, and native `<dialog>.showModal()` to beat Primer/Vue focus traps.
- **Metadata-driven metrics & virtualization resilience:** Header diff totals, deletion weighting (`0.3×`), file-path keyed dwell, and GitHub `/changes` URL support.
- **Critical false-positive fixes:** Skip time-based merge nudges when the viewer is the PR/MR author; drop strict `document.hasFocus()` for side-by-side reading; measure scroll velocity in `vh/s` instead of `px/s`; strip template boilerplate in description checks; keep PR URLs strictly out of `storage.sync` with prune + wipe controls; surface hook health in the popup.
- **Expanded prior art & future idea:** Added *Reviewable*, *Gerrit*, native guardrails, and an idea for nudging when AI-reviewer bot comments (Copilot/CodeRabbit) remain unresolved.

### Points of Disagreement / Deliberate MVP Scope Choices
1. **Observe-only calibration week as default:** Opus suggested running an observe-only week before showing any nudges. **Decision: Disagree for default UX.** For a fun personal/workshop extension, 7 days of silence feels broken and drives immediate uninstalls. We ship with friendly, sensible defaults active immediately, plus an optional **Observe-only mode** toggle and per-repo snooze in Options.
2. **Simultaneous userscript build (`vite-plugin-monkey`) in MVP:** Opus recommended emitting both an MV3 extension and a userscript from day one. **Decision: Defer build pipeline, adopt clean core.** We keep all heuristics and platform logic in zero-dependency, framework-free modules so the extension loads unpacked directly with zero build step (ideal for hacking and workshops) while keeping a future userscript wrapper trivial.
3. **Pure `sqrt(lines)` vs. `secondsPerLine` knob:** Opus argued for pure `sqrt` scaling. **Decision: Hybrid.** Keep `secondsPerLine` as the primary human-readable Options setting, combined with deletion discounting (`0.3×`) and a soft `sqrt` taper above 250 effective lines so both intuition and large-PR sanity hold.
4. **Inline DOM description box vs. floating Shadow DOM nudge:** Opus suggested injecting a collapsible description peek directly into the top of the diff layout. **Decision: Floating Shadow DOM card.** Injecting into GitHub's evolving React diff layout is fragile; a dismissible floating card in Shadow DOM (with an expandable description peek when available, or a link to Overview) avoids host-DOM layout breakage.

---

## 8. Shareability, Sarcasm & High-Value Extensions

### Feasibility of the Three Follow-Up Features
1. **Humor Packs (Playful, Dry Sarcasm, Speed-Reader Roast, Software Architect + JSON Import/Export): Feasibility 10/10.**
   - Zero DOM risk, pure config layer. Opt-in sarcasm solves the tone dilemma: mild default nudges won't annoy newcomers, while teams or workshop participants can switch to **Dry Sarcasm** or **Speed-Reader Roast** in one click and share custom team packs via JSON.
2. **Unresolved Comments & AI-Bot Threads (Copilot, CodeRabbit, SonarCloud, Qodo, Cursor Bugbot, etc.): Feasibility 8/10.**
   - Detectable via DOM thread containers (`data-resolved="false"`, unresolved GitLab discussions, `[bot]` suffixes, and `Bot` badges) and cached per PR when visiting Overview so the count survives switching to `/files` or `/diffs`.
   - **Caveat:** Very long GitHub timelines collapse older threads behind "Load more…", so DOM counts act as a reliable **lower bound**, which is plenty accurate for a playful warning ("3 unresolved comments, 2 from AI bots. Still approving?"). Works even when authors merge their own PR!
3. **Unchecked PR/MR Template Checklists: Feasibility 9/10.**
   - Markdown task lists render as real `<input type="checkbox">` nodes in PR/MR descriptions and cache cleanly across tabs.
   - **False-positive guard:** Templates often include mutually-exclusive *"Type of change"* pickers (`[x] Feature`, `[ ] Bug fix`, `[ ] Breaking change`). We skip warning when at least one box is ticked and all remaining unchecked labels match change-type choice patterns.

### Is It a Fun, Shareable Project?
**Yes, genuinely strong shareability for teams, conferences, and workshops**, for four reasons:
- **Timely, universal pain point:** Every engineering team is feeling AI-PR review fatigue right now, so a relatable, self-aware joke spreads organically in Slack/LinkedIn/workshops.
- **Funny hook + real utility:** People install it for *"You must be a super-fast reader!"*, and keep it because catching 2 forgotten CodeRabbit comments and 3 unchecked migration checkboxes before clicking Merge actually saves them from incidents.
- **Zero-trust privacy story:** 100% local, zero telemetry, never blocking, never reports to managers.
- **Practical caveats for public sharing:** Loading unpacked is great for friends and workshops, while broader public sharing benefits from a Chrome Web Store / Firefox AMO listing (low cost, simple zero-network privacy disclosure) and eventually a single-file userscript build for locked-down corporate laptops.

