# How Nexus handles collaboration

[Back to the project](../README.md) · [API tests](../tests/api.test.mjs) · [Concurrency test](../tests/collaboration.test.mjs)

Nexus uses a single Node.js process and a SQLite file. Each browser tab has its own view of a workspace. The server decides which data each account can read or change.

```mermaid
flowchart LR
    UI[Browser] -->|HTTP requests| API[Node.js]
    API -->|Workspace change events| UI
    UI <-->|WebSocket updates| Room[Yjs document room]
    API --> DB[(SQLite)]
    Room --> DB
```

## Follow a task save

1. The [browser](../client/app.js) reads the editor fields and sends the task ID, current version and proposed changes to `POST /edit`.
2. The [server](../server/server.mjs) identifies the session, checks membership and validates the fields. [Accounts](../server/accounts.mjs) stores salted scrypt hashes. Session IDs live in memory.
3. The [workspace store](../server/workspace.mjs) writes the task, attachment links and related notices in a transaction. A failed write rolls the transaction back.
4. The saving tab requests `GET /state`. Other tabs receive a change signal over `/events` and fetch their own authorized state. A per-tab identifier avoids sending the signal back to the tab that made the change.

If two editors open version 4, the first save advances the record to version 5. The second save receives HTTP 409. The user can load version 5 or preserve the older draft as a new item.

## Why live documents work differently

Rejecting every overlapping keystroke would make collaborative writing impractical. The [live editor](../client/writer.js) binds CodeMirror to a Yjs text document. The [room manager](../server/live.mjs) maintains one shared document per active room, saves the merged text to SQLite, and forwards updates to connected peers.

Ordinary document saves are blocked while a live room is open. The first change and subsequent changes at least a minute apart create history checkpoints. When the last writer leaves, the server releases the room. Reopening starts from the stored text. There is no offline edit queue.

## Storage and recovery

| Data | Where it lives |
| --- | --- |
| Accounts and workspace roles | `users`, `spaces`, `members` |
| Tasks, documents, messages and uploaded bytes | `items`, with an item kind and workspace ID |
| Document history and task files | `revisions` and `attachments` |
| Activity and personal state | `activity`, `notices`, `favorites`, `read_positions` |

The [schema migrations](../server/workspace.mjs) upgrade earlier databases. Run `npm run backup` to create a verified snapshot in `.backups/`. Run `npm run restore -- "path/to/backup.db"` to inspect a copy in a fresh directory. The command leaves the running database untouched. [Recovery tests](../tests/migration.test.mjs) verify that historical records and file contents survive.

## Limits and tests

- **Workspace size.** Refreshes include active text, comments and reactions. File contents travel separately. Chat initially renders 80 messages. The [volume test](../tests/volume.test.mjs) checks rendering and search with 1,600 messages. Larger deployments would benefit from paginated reads and incremental updates.
- **One process.** Sessions and live rooms reside in memory. Restarting requires signing in again. The [restart test](../tests/restart.test.mjs) covers recovering an open draft from a surviving browser tab.
- **Local deployment.** The server binds to loopback. Public hosting would require a separate deployment and security review.

Use `npm run package` to generate portable and source archives in `dist/`. The [packager](../scripts/package-app.mjs) uses an explicit file list to exclude local databases, credentials and user uploads. See the [portable instructions](portable.md).
