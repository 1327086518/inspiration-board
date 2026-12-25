# Inspiration Board

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
English | [简体中文](README.md)

> The AI keeps thinking. You keep steering.

Inspiration Board is an open-source plugin for the DeepSeek Harness (DSH) desktop app. When a new requirement hits you while the AI is streaming or working through a multi-step task, turn on **Inspire** next to the composer and press Enter. Your thought goes into the current conversation's task card and inspiration timeline instead of becoming an ordinary chat message, and the AI receives it at its next model step without interrupting its current output.

## Features

- **Inspiration mode** on the native composer: the current draft, references, quotes, and line breaks are preserved. Enter only records an inspiration; the composer exits the mode automatically after a successful send. Empty text is refused, and attachments produce an explanation instead of a silent disabled button.
- **Step-boundary delivery without interruption**: `agent.inject` while running; steering at `agent/turn-stopping` so the current output finishes naturally and the next step continues; steering when idle; explicit user aborts are never auto-woken. Rapid updates are coalesced.
- **Structured task card + inspiration timeline**: title, goal, constraints, acceptance criteria, forbidden scope, priorities; every inspiration keeps its original text and can be edited, withdrawn, restored, or deleted.
- **Lightweight marker and floating panel**: Chat gets only a compact “Task updated” marker. Clicking it opens a panel, scrolls to, and highlights the affected inspiration. The timeline comes first; editable task-card fields and archived cards follow.
- **New inspiration wins, quietly**: the delivered context tells the AI to keep unaffected completed work and only revise what is affected. Withdrawn or manually edited items are not mechanically re-added.
- **AI-maintained card**: the `inspiration_board` Agent tool supports `get`, `start_task`, and `update_card`. Ordinary messages are classified by the AI as a new task or a continuation; the previous card is archived on a new task.
- **Per-conversation persistence**: state is folded from existing DSH session events; no custom session event types are written. Reload, reopen, and cold reads rebuild the same card.
- **No stale overwrites**: human field edits send the task id and the revision captured when editing began. A save is rejected if the AI updated the card or switched tasks meanwhile, and the draft is kept.
- **Honest delivery states**: `AI receives this next` → `Delivered to AI · awaiting apply` → `Applied to task card`.

## Install

### Requirements

- DSH Desktop 0.3.0-rc.5 (tested) or a compatible version within `engines.dsh` (`^0.3.0-rc.5`).
- A main-conversation Agent with tool calling. Subagent conversations do not use task cards.

### Option 1: Release package (recommended)

1. Download `dsh-inspiration-board-1.0.0.zip` or `dsh-inspiration-board-1.0.0.tgz` from this repository's **Releases** page.
2. Extract it. The zip yields `dsh-inspiration-board-1.0.0/`; the tgz (`tar -xzf dsh-inspiration-board-1.0.0.tgz`) yields `package/`.
3. In DSH Desktop open **Plugins → Add plugin** and select the extracted directory that directly contains `package.json`, `index.js`, and `client.js` (not the archive or its parent directory).
4. Enable **Inspiration Board**. If the new controls do not appear immediately, reopen the conversation window or restart DSH when prompted.

### Option 2: Clone the repository

```sh
git clone <this repository's GitHub URL>
```

Then choose the cloned repository directory (the one containing `package.json`) in **Plugins → Add plugin**.

### Option 3: Build the package locally

```sh
npm run check
npm test
npm pack
```

`npm pack` produces `dsh-inspiration-board-1.0.0.tgz`; `prepack` runs the syntax checks and all tests. Extract it and choose `package/` in the plugin installer.

### Verify the installation

Open a main conversation. The composer tool row should show **Inspire** and **Task card**. Turn on **Inspire**: a `/inspire` command chip appears at the start of the input. Send a test inspiration. Chat should show a “Task updated” marker, and the panel should contain the new entry. See [Verification scope](#verification-scope) for details.

## Usage

1. Open a main conversation in DSH Desktop. The composer tool row shows **Inspire** and **Task card**.
2. While the AI is streaming or calling tools, turn on **Inspire**. The existing composer enters inspiration mode; any current draft stays after the `/inspire` chip untouched.
3. Type the new requirement and press Enter. The composer clears and leaves inspiration mode automatically. The text enters the task card and timeline; it is not sent as an ordinary chat message and the AI's current generation is not stopped.
4. Chat shows a compact **Task updated** marker. The AI receives the latest card at its next model step, keeps unaffected work, and revises what is affected without a spoken acknowledgement. If the update arrives just as the turn is closing, the current output finishes naturally and the next step continues with the update.
5. Click the marker or **Task card** to open the floating panel. The timeline is shown first; the clicked update is scrolled into view and highlighted. Task-card fields and archived cards follow.
6. Edit a field with its **Edit** button and save with **Save**. List fields take one item per line. Every manual edit is synced to the AI immediately as a task update.
7. Inspiration items can be **edited**, **withdrawn**, **restored**, or **deleted**. Withdrawing keeps the item in the timeline with a strike-through and makes it inactive; deletion asks for confirmation.
8. Panel status:
   - **AI receives this next**: recorded, not yet in model-visible history.
   - **Delivered to AI · awaiting apply**: the update message is in model history, but the AI has not yet called the card tool.
   - **Applied to task card**: the AI has called `inspiration_board` to merge or confirm the card.
   - **Saved**: no pending update, or the conversation is not live.
9. Typing `/inspire some idea` manually also works as a plain-text fallback and produces the normal marker.

## Task switching

Ordinary messages still use DSH's normal delivery behavior. For each ordinary user message the plugin appends a model-only reminder; the AI decides:

- **New task**: call `inspiration_board(action="start_task", ...)`. The previous card is archived and remains viewable in the panel's archived list.
- **Continuation or follow-up**: keep the current card; use `update_card` if lasting constraints or acceptance criteria changed.
- **First inspiration without a card**: the plugin creates a card automatically and the AI fills in its goal and fields.

## Persistence and scope

- All task-card operations are DSH session-log command events (`command/run` / `command/done` for `inspire`), not a custom event type. Reload, reopen, and cold reads rebuild the same card.
- A card belongs to its conversation; archived cards remain in that conversation. Cards do not carry over to a new conversation.
- Main conversations only: subagent sessions get no card, guidance, or reminder, and tool calls from them are refused.
- Inspiration mode is text-only; no attachments are sent through it.
- No telemetry and no third-party data transfer. The client reads state through an authenticated, same-origin read-only route.

## Overwrite protection

- A field edit captures the task-card revision when editing starts. Saving sends the task id and `expectedRev`. If the AI or another operation changes the card or switches tasks while you edit, the host rejects the stale save, keeps your draft, and asks you to reload before saving again.
- Closing via the backdrop, Escape, or the close button with unsaved field or inspiration edits does not silently drop them; the panel asks you to save or cancel first.
- Leaving inspiration mode removes only the leading command chip and separator; rich draft nodes such as references and quotes survive.
- Updates sent while the AI is running are coalesced into one pending delivery.

## Development and tests

No third-party runtime dependencies. Node.js 20+ is required for the tests.

```sh
npm run check    # syntax checks for index.js and client.js
npm test         # Host lifecycle tests + Client render smoke tests
npm pack         # build the package; prepack runs check and test
```

- [Host integration tests](test/host-integration.test.mjs): minimal Cordis/Agent/Inbox mocks covering card creation, AI card updates, inspiration add/coalescing, delivery watermarks, delivered vs applied state, stale/wrong-task save rejection, edit/withdraw/restore/delete, turn-stopping steering, idle wake, no wake after abort, subagent isolation, and no-op acknowledgement.
- [Client smoke tests](test/client-smoke.test.mjs): conversation definitions for the marker and hidden context, control rendering and claim creation, chip-only exit without flattening the draft, attachment explanation, and panel loading/empty/error/loaded/awaiting/applied rendering.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for event flow, state machine, and extension points (Chinese). Contributions follow [CONTRIBUTING.md](CONTRIBUTING.md).

## Verification scope

- The self-contained Node tests can be repeated locally or in CI (`npm test`); CI targets Node 20 and 22.
- In the author's environment (DSH Desktop 0.3.0-rc.5), the plugin was installed and enabled at runtime, the `inspiration_board` tool read and wrote cards successfully, and the three client slots `inspiration-board.controls`, `inspiration-update`, and `inspiration-board.panel` were inspected as `active`.
- Pixel-level appearance, a full automated mouse-click pass in the real window, and every model's adherence to prompt guidance are not covered by automated tests. After installing, send one real inspiration as described under “Verify the installation”; report compatibility issues with DSH version and reproduction steps.

## Known limitations

- Uses DSH 0.3.0-rc.5 extension points (`slots`, `uiConversation.events`, `ctx.commands`, `ctx.sessionData`, `agent.inject` / `steer` / `turn-stopping`, etc.); future DSH releases may require adaptation.
- Task switching and automatic card maintenance rely on the model following tool guidance. The plugin guarantees delivery and distinguishes “delivered” from “applied”, but cannot force every model to call the tool.
- Inspiration mode is text-only.
- Main conversations only.

## License

[MIT License](LICENSE) © 2026 听雨. Use, modify, distribute, sublicense, or sell freely; keep the copyright and license notice. Issues and pull requests are welcome.
