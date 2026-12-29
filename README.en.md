# Inspiration Board

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
English | [简体中文](README.md)

> The AI keeps thinking. You keep steering.

Inspiration Board is an open-source project that turns a new idea — had while an AI is still working — into a task update that does not interrupt the current output. It ships the DSH Desktop plugin, the ChatGPT browser extension, and a Windows launcher that brings the same ChatGPT overlay to the official ChatGPT / Codex desktop app:

| Component | Runs on | How updates take effect | Location |
|---|---|---|---|
| **DSH Desktop plugin** | DeepSeek Harness desktop 0.4.0-rc.1 (main conversations) | **Step-boundary delivery**: inject for the next step while running, steering at turn-stopping, idle wake-up; never stops the current generation | Repository root (`index.js`, `client.js`) |
| **ChatGPT browser extension** | Chrome / Edge (Chromium) on `chatgpt.com` | **Continue after the answer ends**: ideas are recorded while ChatGPT answers; once the answer finishes the extension submits the update automatically | [`chatgpt-extension/`](chatgpt-extension/README.md) |
| **ChatGPT desktop launcher (Windows)** | Official ChatGPT / Codex desktop app | Injects the same overlay and end-of-answer continuation through a loopback CDP endpoint; app files are not modified | [`chatgpt-desktop/`](chatgpt-desktop/README.md) |

> Why doesn’t ChatGPT get same-turn injection? ChatGPT’s web app exposes no public interface for steering a response that is already being generated. The extension therefore uses the practical “continue after the current answer ends” model, and the update appears as a visible user message. See the [ChatGPT extension notes](chatgpt-extension/README.md).

## Highlights

- **Never interrupts the current output**: ideas and task-card edits are recorded while the AI is answering. DSH absorbs them at the next model step; the ChatGPT extension sends the update after the current answer ends.
- **Structured task card + inspiration timeline**: title, goal, constraints, acceptance criteria, forbidden scope, priorities; every inspiration keeps its original text and can be edited, withdrawn, restored, or deleted.
- **Quote an answer as inspiration (ChatGPT extension / desktop)**: select a passage in a ChatGPT answer and click **✦ Quote as inspiration**. The selected excerpt is attached to the next inspiration, so the generated follow-up carries both “the original answer fragment” and “your requested change” without copy-pasting or re-explaining which paragraph you mean. This complements live generation guidance: annotate a finished answer precisely, collect several annotations, and deliver them together as one follow-up.
- **Image and file attachments**: Inspiration mode accepts images (PNG / JPEG / WebP / GIF) and arbitrary ordinary files. The task-card panel can also upload attachments, add files to an existing inspiration, remove one attachment, or download it with a click. Previews and downloads use an authenticated route; active attachments travel with the task update to the AI, while withdrawn or deleted inspirations stop delivering theirs.
- **New ideas win, quietly**: delivered context tells the AI to keep unaffected work and revise only what is affected. Withdrawn, deleted, or manually edited items are not mechanically re-added.
- **Editable fields**: list fields take one item per line; every manual change triggers a task update.
- **Per-conversation persistence**: DSH folds state from existing session-log commands (no custom session event types); the ChatGPT extension stores cards in browser-local extension storage.
- **Overwrite protection**: DSH field edits carry the task id and the revision captured when editing began; stale saves are rejected and the draft is kept. The ChatGPT extension never overwrites a user draft in the ChatGPT composer or interrupts an active answer.
- **Honest status**: DSH distinguishes `AI receives this next` / `Delivered to AI · awaiting apply` / `Applied to task card`; the extension reports answering, composer-has-draft, manually stopped, and auto-send-failed states with copy/retry fallbacks.

## Install

### Requirements

- Node.js 20+ only for tests or building the package.
- **Component A (DSH)**: DSH Desktop `0.4.0-rc.1` (tested) or a compatible version in `engines.dsh` (`^0.4.0-rc.1`); a main-conversation Agent with tool calling.
- **Component B (ChatGPT)**: a Chromium desktop browser (Chrome / Edge) with access to `https://chatgpt.com`.

### Component A: DSH Desktop plugin

**Option 1 — Release package (recommended)**

1. Download `dsh-inspiration-board-1.0.0.zip` or `dsh-inspiration-board-1.0.0.tgz` from [Releases](https://github.com/1327086518/inspiration-board/releases).
2. Extract it: the zip yields `dsh-inspiration-board-1.0.0/`; the tgz (`tar -xzf dsh-inspiration-board-1.0.0.tgz`) yields `package/`.
3. In DSH Desktop open **Plugins → Add plugin** and select the extracted directory that directly contains `package.json`, `index.js`, and `client.js` — not the archive or its parent directory.
4. Enable **Inspiration Board** (灵感快线). If the new controls do not appear immediately, reopen the conversation window or restart DSH when prompted.

**Option 2 — Clone the repository**

```sh
git clone https://github.com/1327086518/inspiration-board.git
cd inspiration-board
```

Choose the cloned repository root (it directly contains `package.json`) in **Plugins → Add plugin**. It is installed as a local link; after `git pull`, re-enable or reopen the window to load new source.

**Option 3 — Build the package locally**

```sh
npm run check
npm test
npm pack
```

`npm pack` produces `dsh-inspiration-board-1.0.1.tgz`; `prepack` runs syntax checks and all tests. Extract it and choose `package/` in the plugin installer.

### Component B: ChatGPT browser extension

1. Download `inspiration-board-chatgpt-1.0.0.zip` from [Releases](https://github.com/1327086518/inspiration-board/releases) and extract it; or use the repository’s `chatgpt-extension/` directory (which directly contains `manifest.json`).
2. Open `chrome://extensions` (Edge: `edge://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `chatgpt-extension` directory.
4. Open or refresh `https://chatgpt.com`. A **✦ Inspire** floating button at the bottom-right means the extension loaded.

### Component C: ChatGPT desktop app (Windows)

For the official ChatGPT / Codex Windows desktop app. Requires Windows 10/11 and Node.js 22+; no `npm install` and no Chrome-extension support in the desktop app is needed.

```powershell
# First run: this closes any running ChatGPT / Codex desktop process; save unsent drafts first
powershell -NoProfile -ExecutionPolicy Bypass -File .\chatgpt-desktop\start.ps1 -Restart
```

The launcher starts the desktop app with a loopback debugging port and injects the inspiration overlay into its main window. A **✦ Inspire** button at the bottom-right means it is active. While that launcher-started app remains open, rerun the script without `-Restart` to re-inject; after the desktop app exits or restarts, run the launcher again. See [`chatgpt-desktop/README.md`](chatgpt-desktop/README.md) (Chinese) for options, security notes, and troubleshooting.

### Verify the installation

- **DSH**: open a main conversation. The composer tool row should show **Inspire** and **Task card**. Turn on **Inspire**; a `/inspire` chip appears at the start of the input. Send a test inspiration. Chat should show a “Task updated” marker and the panel should contain the new entry. See [Verification scope](#verification-scope).
- **ChatGPT**: open any conversation on `chatgpt.com`; the **✦ Inspire** button appears at the bottom-right. Open the panel, write an inspiration in the top input and press Enter. The entry appears in the timeline with a pending status. Once the current answer ends (about one second later), the “Task update” message is sent automatically — or use the panel’s copy / send-now fallback.
- **ChatGPT desktop (Windows)**: after running the launcher, the **✦ Inspire** button appears at the bottom-right of the desktop window. Record an inspiration and it shows the pending state; when the answer ends the follow-up is submitted automatically, or use the copy / send-now fallback.

## Usage — DSH Desktop plugin

1. Open a main conversation. The composer tool row shows **Inspire** and **Task card**.
2. While the AI is streaming or calling tools, turn on **Inspire**. The composer enters inspiration mode; any draft stays after the `/inspire` chip, with references, quotes, and line breaks intact.
3. Type the new requirement and press Enter. You can attach images or files; an attachment-only inspiration is also accepted. The composer clears and leaves inspiration mode automatically. The idea and its attachments go to the task card and timeline, not to the chat as an ordinary message. Empty text without attachments is refused; while an attachment is still uploading or after an upload failure, the composer keeps the draft and attachments and shows a notice.
4. Chat shows a compact **Task updated** marker. The AI receives the latest card at its next model step, keeps unaffected work, and revises what is affected without a spoken acknowledgement. If the idea arrives just as the turn is closing, the current output finishes naturally and the next step continues with the update.
5. Click the marker or **Task card** to open the floating panel. The timeline comes first; the clicked update is scrolled into view and highlighted. Card fields and archived cards follow.
6. The panel can manage attachments directly: **Upload attachments** at the top of the timeline creates a new inspiration with attachments (text optional); on each active inspiration, **Add attachments** adds more images or files, **Remove attachment** detaches one item, and clicking an image thumbnail or file card downloads it. Each inspiration holds at most 20 attachments.
7. Edit a field with **Edit** and save with **Save**. List fields take one item per line. Every manual edit is synced to the AI immediately as a task update.
8. Inspirations can be edited, withdrawn, restored, or deleted (deletion asks for confirmation). Withdrawn items stay in the timeline with a strike-through and are inactive. Withdrawn, deleted, or removed attachments are no longer delivered with task updates.
9. Panel status:
   - **AI receives this next**: recorded, not yet in model-visible history.
   - **Delivered to AI · awaiting apply**: the update message is in model history, but the AI has not yet called the card tool.
   - **Applied to task card**: the AI has called `inspiration_board` to merge or confirm the card.
   - **Saved**: no pending update, or the conversation is not live.
10. Typing `/inspire some idea` manually works as a plain-text fallback.

### DSH task switching

Ordinary messages still use DSH’s normal delivery behavior. For each ordinary user message the plugin appends a model-only reminder; the AI decides:

- **New task**: call `inspiration_board(action="start_task", ...)`; the previous card is archived and stays viewable under archived cards in the panel.
- **Continuation or follow-up**: keep the current card; use `update_card` if lasting constraints or acceptance criteria changed.
- **First inspiration without a card**: the plugin creates a card automatically and the AI fills in its goal and fields.

## Usage — ChatGPT browser extension

1. Open a normal conversation on `chatgpt.com`. Click **✦ Inspire** at the bottom-right to open the floating panel.
2. Write an idea in the top input and press Enter to record it (Shift+Enter inserts a line break).
3. While ChatGPT is answering, the status reads **“ChatGPT is answering · auto-send after it ends.”** About one second after the current answer finishes, the extension submits a “Task update” follow-up containing the latest task card and active inspirations. It never stops the current generation.
4. When idle, a new idea is sent about half a second later. If the ChatGPT composer already contains a draft, the extension will not overwrite it; the status reads **“Composer has a draft · auto-send waits.”** Send or clear your draft and the update continues automatically.
5. If you click ChatGPT’s Stop button, auto-send pauses and says so. You can click **Send update now** or **Copy update prompt** to send it yourself.
6. The panel supports editing, withdrawing, restoring, and deleting inspirations; editing the six task-card fields; starting a new task (two-step confirmation, old card archived); and viewing archived cards.
7. **Copy update prompt** copies the full prompt and pauses auto-send. **Send update now** only sends when ChatGPT is idle, the composer is empty, and there are undelivered changes. Neither action overwrites a draft or interrupts an answer.
8. Cards are stored per conversation. A new conversation (`/c/...`) gets a new card. A card created on a not-yet-addressed draft conversation migrates when ChatGPT assigns the conversation URL after sending.

> Read [`chatgpt-extension/README.md`](chatgpt-extension/README.md) for boundaries, DOM compatibility notes, and failure fallbacks (Chinese).

## Persistence and scope

- **DSH**: task-card operations are recorded in DSH session-log command events (`command/run` / `command/done` for `inspire`), with no custom event types. Reload, reopen, and cold reads rebuild the same card. Attachments are stored in the log only as durable DSH attachment references — never as base64 or host absolute paths; images and ordinary files live on this machine under DSH’s own `~/.dsh/attachments` store. Cards belong to their conversation.
- **ChatGPT**: cards live in browser `chrome.storage.local`, keyed by conversation path. They do not sync across devices; clearing extension data removes them.
- **DSH subagent isolation**: subagent sessions get no card, guidance, or reminder, and tool calls from them are refused.
- **ChatGPT extension**: no telemetry, no third-party upload, no account credentials. Automatic sending depends on page structure and selectors; on failure content is retained and can be copied or sent manually.
- **ChatGPT desktop boundary**: the Windows launcher injects through the app's **loopback-only remote debugging port**, so use it only on a trusted computer; while that desktop instance runs, other local processes can connect to the port. When you do not need it, quit the launcher-started app and open ChatGPT normally. Desktop and browser task cards use separate local storage and do not sync. Other platforms have no one-click launcher; `inject.mjs` can only attach to an app you already started with CDP enabled.
- The DSH side accepts text, images, and ordinary file attachments; the ChatGPT extension and desktop adapter remain plain text only. Attachments stay on this machine and are made readable to the AI, so do not upload content you do not want the model to read.

## Overwrite protection

- **DSH**: field edits capture the revision when editing begins and send `taskId` + `expectedRev`. If the AI or another operation changes the card or switches tasks while you edit, the host rejects the save, keeps your draft, and asks you to reload before saving again. Closing the panel with unsaved edits does not silently lose them. Leaving inspiration mode removes only the leading command chip, preserving rich draft nodes. Updates sent while running are coalesced into one pending delivery.
- **ChatGPT**: the extension never overwrites a draft already in the ChatGPT composer, does not auto-send while an answer is streaming, refuses **Send update now** when the composer is non-empty, pauses auto-send after a manual Stop, and keeps pending work with copy/retry fallbacks when DOM automation fails.

## Development and tests

No third-party runtime dependencies and no `npm install` required. Node.js 20+.

```sh
npm run check    # DSH Host/Client + ChatGPT extension core/content syntax
npm test         # DSH Host integration + DSH Client smoke + ChatGPT extension core tests
npm pack         # build the DSH plugin package; prepack runs check and test
```

- [Host integration tests](test/host-integration.test.mjs): minimal Cordis/Agent/Inbox mocks covering card creation, AI card updates, inspiration add/coalescing, delivery watermarks, delivered vs applied state, stale/wrong-task save rejection, edit/withdraw/restore/delete, turn-stopping steering, idle wake, no wake after abort, subagent isolation, and no-op acknowledgement; attachment coverage includes deferred commit, attach/detach, attachment-only inspirations, no raw bytes in the log, attachment blocks in updates, withdraw/restore, and authenticated download routes.
- [Client smoke tests](test/client-smoke.test.mjs): conversation definitions for the marker and hidden context, control rendering and claim creation, chip-only exit without flattening the draft, entering/submitting inspiration mode with attachments, direct panel uploads of images and ordinary files, the two-step attachment removal confirmation, the over-limit delivery notice, and attachment-card plus loading/empty/error/loaded/awaiting/applied rendering.
- [ChatGPT extension core tests](chatgpt-extension/test/core.test.js): ten cases covering card create/update, inspiration withdraw/restore/delete, blank task not auto-sent, delivery watermark, Chinese/English prompt content excluding withdrawn text, quoted answer context, desktop conversation-ID extraction, and manifest/resource self-checks.
- [Desktop injector tests](chatgpt-desktop/test/inject.test.mjs): main-window selection with auxiliary-window exclusion, loopback restriction, CLI validation, injected bundle contents, target polling, and a mock CDP WebSocket covering `Page.addScriptToEvaluateOnNewDocument`, immediate evaluation, and floating-button verification. `start.ps1 -SelfTest` checks AUMID derivation, package scoring, and compilation of the COM activator type.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for event flow and state machines (Chinese). Contributions follow [CONTRIBUTING.md](CONTRIBUTING.md); security reports follow [SECURITY.md](SECURITY.md).

## Verification scope

- The self-contained Node tests can be repeated locally or in any CI (`npm test`, Node 20+).
- In the author’s environment (DSH Desktop 0.3.0-rc.5), the plugin was installed and enabled at runtime, the `inspiration_board` tool read and wrote cards successfully, and the three client slots `inspiration-board.controls`, `inspiration-update`, and `inspiration-board.panel` were inspected as `active`. A real inspiration was also sent through the UI and arrived as a step-boundary update in the AI context.
- On DSH Desktop 0.4.0-rc.1 the plugin was confirmed enabled at runtime, the `inspiration_board` tool executed, and the three client slots `inspiration-board.controls`, `inspiration-update`, and `inspiration-board.panel` were `active`. Live UI delivery uses the same extension points and was not separately re-tested end-to-end as a live message on this release.
- The attachment update was exercised in the real DSH Desktop window: a 360×180 PNG and a 90-byte UTF-8 text file were uploaded from the task-card panel; both attachment cards and the image thumbnail rendered, and the task update reached the AI context with image and file blocks. Saving the text attachment produced a byte-identical SHA-256. Deleting the test inspiration returned the timeline to zero. The composer attachment path is covered by automated tests and was not separately exercised as a live message.
- **ChatGPT extension**: `core.js` card model/prompt generation/manifest resources are covered by Node tests; `content.js` passed syntax checks and code review. **The author’s environment cannot sign in to a live ChatGPT page, so DOM injection and automatic sending have not been verified end-to-end on live chatgpt.com.** Different ChatGPT versions, themes, languages, or redesigns may affect auto-send; use the panel’s copy/manual fallback on failure and report issues with reproduction details.
- **ChatGPT desktop**: target selection, waiting, and CDP registration/evaluation are covered with a mock CDP service; AUMID discovery logic and compilation of the Windows COM activation type were exercised. **The authoring environment does not have the real ChatGPT Windows desktop app installed and signed in, so this adapter has not been exercised end-to-end in a live desktop window.** Desktop routes, DOM, or single-instance activation may change between versions; the copy/send-now fallback remains available.
- Pixel-level appearance and every model’s adherence to prompt guidance are not covered by automated tests. After installing, send one real inspiration as described under “Verify the installation”.

## Known limitations

- **DSH plugin** uses DSH 0.4.0-rc.1 extension points (`slots`, `uiConversation.events`, `ctx.commands`, `ctx.sessionData`, `agent.inject/steer/turn-stopping`, etc.); future DSH releases may require adaptation. Task switching and card maintenance rely on the model following tool guidance; the delivered/applied status distinction makes that visible.
- **ChatGPT extension** is not same-turn injection: ChatGPT’s web app exposes no such public interface, so it continues after the current answer ends, and the update appears as a normal user message. Task-card fields are user-maintained (ChatGPT cannot call the extension’s tool to write fields back). Auto-send depends on DOM selectors and may break after a redesign. Chromium desktop only; manually loaded in developer mode; not on the Chrome Web Store.
- **DSH attachment scope**: image formats and admission limits come from DSH’s own attachment support (by default PNG / JPEG / WebP / GIF, subject to per-image byte, pixel, and image-batch limits). Other files are stored byte-for-byte with no type whitelist. Each inspiration holds at most 20 attachments. To keep one model request bounded, a single task update carries at most the 16 most recent images and 48 files; all remaining active attachments stay in the task card and are listed by name. Attachment objects stay on this machine and DSH does not garbage-collect them automatically; withdrawing, deleting, or removing only drops the reference and stops delivery.
- Inspiration input on the ChatGPT extension remains plain text only.
- **ChatGPT desktop** support is Windows-first (PowerShell launcher + Node 22+). It does not modify the official app's files and does not guarantee automatic sending on every version or UI rollout; see the debugging-port security boundary above.
- The DSH plugin is main-conversation only.

## Repository layout

```text
inspiration-board/                 # GitHub repo root; also the DSH npm package root
├─ index.js                        # DSH Host
├─ client.js                       # DSH Desktop Client
├─ cordis.patch.yml                # DSH bundle entry
├─ package.json
├─ locale/{zh,en}.json
├─ icon.svg
├─ docs/ARCHITECTURE.md
├─ test/
│  ├─ host-integration.test.mjs
│  └─ client-smoke.test.mjs
├─ chatgpt-extension/              # Unpacked ChatGPT browser extension
│  ├─ manifest.json
│  ├─ core.js
│  ├─ content.js
│  ├─ icons/
│  ├─ test/core.test.js
│  ├─ package.json
│  └─ README.md
├─ chatgpt-desktop/               # Windows desktop launcher + CDP injector for ChatGPT
│  ├─ start.ps1 / start.cmd
│  ├─ inject.mjs
│  ├─ test/inject.test.mjs
│  └─ README.md
├─ README.md / README.en.md
├─ CHANGELOG.md
├─ CONTRIBUTING.md
├─ SECURITY.md
└─ LICENSE
```

> The repository root itself is the DSH-installable npm package directory and contains `chatgpt-extension/`. Running `npm pack` at the root builds only the DSH plugin tarball (the ChatGPT extension is distributed separately).

## License

[MIT License](LICENSE) © 2026 听雨. Use, modify, distribute, sublicense, or sell freely; keep the copyright and license notice. Issues and pull requests are welcome.
