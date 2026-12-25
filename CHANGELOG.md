# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project uses
[Semantic Versioning](https://semver.org/).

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
