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
