# Nexus

A local collaboration app for planning tasks, writing documents together, and turning chat messages into work. Built with JavaScript, Node.js, SQLite, and Yjs.

**[Run locally](#run-locally)** · **[Architecture](docs/architecture.md)** · **[Live editor](server/live.mjs)** · **[Tests](tests/)**

![Nexus task board showing priorities, owners, deadlines and progress in a sample workspace](docs/board.png)

## Run locally

Use Node.js 24 or newer. From the repository root, run

```sh
npm ci
npm start
```

Open [127.0.0.1:3210](http://127.0.0.1:3210/) and create a local account. The start command builds the editor automatically. SQLite creates the database on first launch.

**Try a two-minute demo.** Choose **Learn Nexus → Create practice space**. Open **Trace your first save**, check a step, and save. Expand `POST /edit` in the learning panel to see the server timing and response size. Switch to **Calendar** to see the same task by deadline.

To try simultaneous editing, register a second account in a private window. In **Studio**, open the same document in both windows and select **Write live**. Type in both, then reopen the document to check the saved result.

## Engineering highlights

| Design problem | How Nexus handles it | Read the code |
| --- | --- | --- |
| Two people save different versions of a task | A version check rejects a stale write with HTTP 409. The editor offers to keep the draft as a copy. | [Workspace store](server/workspace.mjs) |
| Two people type in the same document | CodeMirror and Yjs merge changes over a WebSocket. The server acknowledges each write after SQLite commits. | [Editor](client/writer.js) · [Live rooms](server/live.mjs) |
| A teammate changes the board | Server-sent events tell other tabs to refresh their authorized workspace view. | [HTTP server](server/server.mjs) · [Browser client](client/app.js) |
| A member loses editing access | The server checks membership and roles, and closes active live editors when access changes. | [Permissions](server/workspace.mjs) · [Integration tests](tests/api.test.mjs) |

## Verify

Run `npm run verify` with Google Chrome installed. It builds and lints the project, runs API and browser tests, checks migration and recovery, then builds and tests the portable ZIP.

For a focused example, run `node tests/collaboration.test.mjs`. Three clients insert text at the same position. The test compares all three documents with SQLite after every round and checks the result after reconnecting.

## Scope

Nexus runs on one computer. Studio is shared by all local accounts. Private workspaces have owner, editor, and viewer roles. The database and uploaded files live in `.data/workspace.db` and are unencrypted. Use practice data.

See [architecture and trade-offs](docs/architecture.md) for the request flow, storage model, and scaling limits. [Maintenance scripts](scripts/) handle backup, restore, and packaging.
