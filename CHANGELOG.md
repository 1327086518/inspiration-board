# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Fixed

- DSH Desktop 0.4.0-rc.1 compatibility (1.0.1): raise `engines.dsh` from `^0.3.0-rc.5` to
  `^0.4.0-rc.1`, and migrate the Client `inject` key from `remote.commands` to `remote:commands`
  (the `ctx.remote.commands.execute` property call is unchanged).

### Added

- DSH attachments for inspirations: upload images and ordinary files directly from the task-card
  panel, add attachments to an active inspiration, detach one attachment, preview image thumbnails,
  and download files through an authenticated route.
- Inspiration mode in the DSH composer now declares and forwards attachments. Text plus attachments
  and attachment-only inspirations are both accepted; the built-in upload progress, retry, and
  draft-retention behavior stays in charge until the host accepts the update.
- Durable attachment references in the board log, bounded per inspiration (20) and per delivered
  update (16 most recent images, 48 files), with honest delivery: active attachments travel as
  native image/file blocks, while withdrawn, deleted, or detached attachments are omitted.
- Attachment cards in the timeline, bilingual labels, error feedback for failed uploads/downloads,
  and authenticated, session-scoped streaming preview/download endpoints with `nosniff` and safe
  `Content-Disposition` handling.
- ChatGPT desktop support for Windows: `chatgpt-desktop/start.ps1` / `start.cmd` discover the
  installed ChatGPT or Codex MSIX package (or accept a classic executable), launch it with a
  loopback-only remote debugging port, and call `inject.mjs`. The injector reuses the browser
  extension's `core.js` and `content.js` over CDP, registers injection for future documents, and
  verifies that the inspiration overlay mounted in the main window.
- Quote-to-inspiration for the ChatGPT extension and desktop adapter: select text inside an
  assistant answer, click **✦ Quote as inspiration**, and the selected excerpt is attached to the
  next inspiration. The timeline shows the excerpt, and follow-up prompts carry both the quoted
  fragment and the requested change, so feedback is anchored without copy-pasting or re-explaining
  which paragraph is meant.

### Changed

- Board state version is now 2. Older task cards without `attachments` remain readable.
- `inspire` command accepts DSH-admitted attachments through a deferred visible command followed by
  one hidden command carrying only durable references; raw bytes, base64, and host paths never enter
  the session log.
- English and Chinese documentation now distinguish DSH attachment support from the ChatGPT
  extension, which remains plain text only.
- `chatgpt-extension/content.js` now guards against duplicate injection, falls back from
  `chrome.storage.local` to page-local storage in the desktop page world, shows desktop-accurate
  storage copy, and recognizes conversation IDs in desktop path and `initialRoute` forms such as
  `/c/<id>`, `/conversations/<id>`, and `conversationId` / `chatId` / `threadId`.
- The ChatGPT task model accepts an optional sanitized `quote` on each inspiration; quotes survive
  edit/withdraw/restore and are omitted from follow-up prompts while their inspiration is inactive.

### Tests

- Host integration tests cover deferred attachment commit, attach/detach, attachment-only
  inspirations, log redaction, delivery blocks, withdraw/restore behavior, invalid references, and
  preview/download routes (including missing objects and cross-session denial).
- Client smoke tests cover composer attachments, panel uploads, attachment-only submission, the
  two-step removal confirmation, the over-limit delivery notice, and attachment card rendering.
- Desktop injector tests cover main-window target ranking, auxiliary-window exclusion, loopback
  WebSocket restriction, CLI validation, bundle contents, target polling, and a mock CDP protocol
  exchange for script registration, immediate evaluation, and overlay verification. PowerShell
  helper tests cover AUMID derivation, package scoring, and COM activator compilation.

## [1.0.0] - 2026-12-25

### Added

- DSH Desktop main-conversation "Inspiration mode": the composer temporarily becomes a task-update
  channel; Enter only records an inspiration and never sends it as an ordinary chat message.
- Structured task card: title, goal, constraints, acceptance criteria, forbidden scope, priorities.
- Inspiration timeline with edit, withdraw, restore, and delete actions.
- Lightweight "Task updated" marker in Chat that opens a floating task-card panel.
- Real-time delivery: `agent.inject` during an active turn, steering at turn-stopping, idle wake-up,
  coalescing of rapid updates, and no automatic wake after an explicit user stop.
- AI-maintained task cards through the `inspiration_board` Agent tool and automatic task switching
  through the `inspire` command lifecycle.
- Log-derived persistence using existing DSH session events; no custom session event types.
- Optimistic concurrency on human field edits (`taskId` + expected revision).
- Honest delivery states: pending, delivered to AI awaiting apply, and applied to the task card.
- Rich-draft-preserving inspiration-mode exit, dirty-close guard, modal focus management, and
  light/dark theme-token styling.
- Local automated tests for Host lifecycle behavior and Client render logic.
- ChatGPT browser extension (Manifest V3, Chromium): floating Inspire panel on `chatgpt.com`,
  structured task card and inspiration timeline stored per conversation in `chrome.storage.local`,
  recording while ChatGPT answers, automatic follow-up after the current answer ends, manual-stop
  pause, composer-draft protection, copy-prompt / send-now fallbacks, and Chinese/English update prompts.
- ChatGPT extension core tests (card operations, delivery watermark, prompts, manifest/resources).

### Verification notes

- DSH Host/Client and ChatGPT extension core tests run through `npm test`.
- ChatGPT DOM injection/auto-send was not exercised against live chatgpt.com in the authoring
  environment; the extension documents this limit and provides copy/manual fallbacks.
