# Nexus

A local collaboration app and a working example of how a web app fits together. The browser handles interaction. A Node.js server checks permissions and writes to SQLite. Open **Learn Nexus** inside the app to follow requests while you work.

[Visual tour](TOUR.md) · [Code walkthrough](HOW-IT-WORKS.md) · [Portable quick start](QUICKSTART.md) · [Verification results](VERIFICATION.md)

## Start here

If you extracted **Nexus-source.zip**, follow [Developer setup](#developer-setup) first. The existing workspace and **Nexus-local.zip** are ready to launch on this PC.

1. On this PC, double-click [Start.cmd](Start.cmd). The installed Node.js runtime starts Nexus and the launcher asks Windows to open your default browser. Keep the terminal open.
2. If needed, visit [127.0.0.1:3210](http://127.0.0.1:3210/). Create a practice account. Use **Already registered? Sign in** on future visits.
3. Open **Learn Nexus → Create practice space**. Nexus Lab gives you seven practice tasks and a notebook. Start with **Trace your first save**. Drag a card from To do to In progress or use the editor's Status field.
4. Open the same URL in a private browser window and register another account. These two windows simulate teammates on one computer. In your first window, open **People** in Nexus Lab and add the second username as an editor. Select Nexus Lab in the second window.
5. Stop the server with Ctrl+C. Sign in again after restarting. Your work is in the database.

The first five cards and welcome doc are samples. **Studio is shared by every registered account** on this server. Use the + next to the workspace selector to create a private space, then open **People** to add an existing user.

For another machine, extract [Nexus-local.zip](dist/Nexus-local.zip) and follow [QUICKSTART.md](QUICKSTART.md). The ZIP includes application libraries. It needs Node.js 24 or newer. Testing used Windows, Node.js 26.4 and Chrome. A new copy starts with a fresh database.

## Ten minutes inside Nexus

| Time | Try this | What to look for |
| --- | --- | --- |
| 0–2 min | In **Board**, add a high-priority task. Assign the second user, choose a due date and add two steps. | A save sends JSON to the server. The item appears in the other window and in that person's Inbox and My work. |
| 2–4 min | Upload a practice file, attach it to the task, then post a comment using @username. | Files are stored once. The task keeps a reference. The mentioned person gets a notification. |
| 4–6 min | Start a channel in **Chat**. Send a message, reply from the other window, react and choose **Create task**. | One connection stays open so the server can signal changes. The new task keeps its source message. |
| 6–8 min | In **Docs**, start from a template and save. Open that saved doc in both windows and choose **Write live**. Type at opposite ends. | The editors exchange updates. Wait for **Saved** before leaving. Try Preview and then Done. |
| 8–10 min | Open a task in both windows, make different edits and save one. | The other window warns that its copy is stale. Save a separate copy to preserve both drafts. |

For the code tour, read [HOW-IT-WORKS.md](HOW-IT-WORKS.md).

## Finding things

- **My work** gathers your assignments from workspaces you can access. Filter by deadline or completion. **Agenda** lists open tasks in the selected workspace by due date. **Calendar** can export the filtered month's open deadlines to an .ics file. Importing this snapshot elsewhere is optional. There is no automatic calendar sync.
- **Search** looks through the selected workspace's active items, comments and checklist text. Star results to bring them to the top. Stars belong to your account.
- **Inbox** shows up to 100 recent assignment, mention, reply and discussion notices in this workspace. **Activity** displays the last 60 events and links to Trash for editors.
- **Copy link** opens a task or document directly. The recipient still needs membership on this local server.
- Click **your username** to change appearance, update the password, sign out other sessions or download a JSON workspace export.
- Use **Ctrl+K** for search, **/** for the current filter, **N** to start a new item when available and **Ctrl+S** in the standard task or document editor. On macOS, Command works in place of Ctrl.

## Permissions

| Action | Owner | Editor | Viewer |
| --- | --- | --- | --- |
| Read, search, download, maintain personal favorites | Yes | Yes | Yes |
| Edit tasks and docs, post, upload, restore from Trash | Yes | Yes | No |
| Delete a message, file or comment | Own only | Own only | No |
| Permanently delete a trashed task or doc | Yes | If they trashed it | No |
| Rename a space, manage access or transfer ownership | Yes | No | No |

Studio has no owner and everyone there is an editor. Private spaces have one owner. A member can leave a private workspace. An owner must hand it to an existing editor first. Removing someone or making them a viewer unassigns their tasks. A removed person's past contributions remain. Channels within a workspace are open to its members.

## Data and recovery

- The database is `.data/workspace.db` by default. It stores the accounts, document history, messages and file contents. Passwords are stored as salted scrypt hashes. Sessions are held in memory, expire after about 12 hours and end on restart.
- This workspace is inside OneDrive. Depending on your settings, the database and backup files may sync. Use practice data. The database is unencrypted. Keep the folder and backups private.
- **Trash** holds tasks and docs until an authorized user deletes them permanently. Deleted messages, files and comments have no Trash. Removing a file removes its task links. Activity may retain titles.
- The account menu's JSON download contains current workspace data, excluding file bytes, past document versions, Trash and credentials. It is for inspection, not a database backup.
- Run `node backup.mjs backup` in the app directory for a verified database snapshot in `.backups`. Save a separate copy somewhere private. To inspect a snapshot, run `node backup.mjs restore ".backups/your-file.db"`. It creates a new folder and prints the PowerShell command to open it. Stop the original server or use a different browser profile when inspecting the copy. Different local ports share browser cookies.
- The first launch on an older Nexus database updates its schema. Back up before upgrading a real workspace. The migration test starts with a disposable version-one database.

## Limits of this build

This server listens only on 127.0.0.1. It has local registration, no email recovery, no OAuth, no hosted deployment and no external storage. Keep it local. Workspace refreshes include all active item text, comments and reactions. This suits small groups. The editor accepts 50,000 characters per document. Live updates merge while connected. On a disconnect, use Download disconnected draft. After a server restart, leave the tab open and sign in again to recover the open live document or a changed standard draft as a new item. Explicit sign-out, loss of access, or closing the tab can discard unsaved changes. Ordinary document edits are blocked while a live room is active.

Files are limited to 5 MB each, up to 20 per batch. Image and plain-text previews support selected extensions. Long text previews show the first 100 KB. The app does not scan uploaded files. Only open files you trust.

## Developer setup

The [source ZIP](dist/Nexus-source.zip) contains the readable code, tests, visual tour and guides. It excludes dependencies and the compiled browser editor. Running `npm run verify` recreates both archives in dist. In a clean source checkout, use Node.js 24+ and run these commands from the project folder. Use npm.cmd in PowerShell if script execution is restricted.

```sh
npm ci
npm run build
npm start
```

| Command | Purpose |
| --- | --- |
| npm run verify | Build, lint, run integration, migration, browser and accessibility checks, package and test the extracted ZIP |
| npm test | API, migration, recovery and two-user browser workflows |
| npm run accessibility | Automated axe checks and overflow checks at five viewport widths |
| npm run volume | Check a workspace with 1,600 messages, 250 tasks, 40 documents and 20 files in addition to the samples |
| npm run tour | Regenerate the four visual walkthrough screenshots using an isolated example workspace |
| node collaboration.test.mjs 101 6000 | Write from three peers at the same position for roughly ten minutes and verify convergence |
| npm run soak | Exercise a sustained event stream with a disposable database |
| node soak.test.mjs 120 10000 | Send 120 messages ten seconds apart and verify each delivery |
| npm run package | Rebuild the portable app and source archives with no user data |
| npm run format | Apply the project's formatting rules |

The included [verification workflow](.github/workflows/verify.yml) runs the same checks on a Windows runner if this repository is hosted on GitHub with Actions enabled. It has no deployment step.

Chrome is required for the browser tests. The test servers use ephemeral ports and disposable folders. The optional environment variables PORT and NEXUS_DIR select the listening port and database folder. Keep the address printed by the server, including 127.0.0.1.
