# How Nexus works

Start Nexus, open **Learn Nexus**, and keep this guide beside the app. You can learn the first five ideas with one task and two browser windows.

## 1. What makes a button do something?

Open [index.html](index.html) and search for `id="editor"`. This is the form behind the task editor. HTML describes the inputs, their labels and the Save button. [style.css](style.css) determines how they look.

Now open [app.js](app.js). Find `form.onsubmit`. The browser calls this function when you click Save. Calling `preventDefault()` lets the app handle the submission without navigating to a new page. The function reads the form with `draft()`, picks the add or edit route and calls `change()`.

**Try it.** Create a task named “Learn how Save works.” Look for POST /add in the learning panel.

## 2. How does the browser talk to the server?

The browser and the Node process run separately. Their agreement about which requests and replies they understand is the API.

```text
Browser                               Node.js                       SQLite
   │                                     │                            │
   │  POST /add with the form values      │                            │
   ├────────────────────────────────────►│  Check user and membership  │
   │                                     ├── INSERT task ────────────►│
   │                                     │◄─ Commit succeeded ────────┤
   │◄──────────── HTTP 200 ──────────────┤                            │
   │  GET /state?space=1                 │                            │
   ├────────────────────────────────────►├── SELECT workspace ───────►│
   │◄──────────── JSON data ─────────────┤◄─ Rows ────────────────────┤
   │  render() rebuilds the board         │                            │
```

In [app.js](app.js), `api()` uses the browser's fetch function. The POST request carries JSON, a text representation of data. A simplified example looks like this.

```json
{
  "space": 1,
  "kind": "task",
  "title": "Learn how Save works",
  "stage": 0,
  "priority": "High"
}
```

In [server.mjs](server.mjs), follow the request from `createServer` to `store.save`. The server checks fields such as the stage, allowed priority and due date. The server determines who is writing from the session cookie.

**Read the numbers.** Expand any JSON request in Learn Nexus. The browser time runs from starting fetch to receiving the response headers. The server time measures request handling before those headers are sent. The response size counts body bytes. For large JSON responses, you can see how many bytes gzip saved. The inspector keeps only the latest 24 events and excludes request bodies, cookie values and query strings.

**Try it.** Press F12 and open Network. Save another task. Select the add request and inspect its Payload and Response. Use practice data. Never share session cookies, passwords or unedited network logs.

## 3. Where does a task live after you close the browser?

Open [workspace.mjs](workspace.mjs) and find `function save`. A new task gets a row in the items table. SQLite assigns it an ID. Its stage is 0 for To do, 1 for In progress and 2 for Done. The browser displays the ID with an NX prefix.

SQLite is a database engine embedded in the server process. Its file is .data/workspace.db. A **transaction** groups several writes. If saving an attachment fails partway through, the database rolls the group back so you do not get a half-saved task.

| Table | What it holds | How it connects |
| --- | --- | --- |
| users | Local account names, salts and password hashes | A name identifies an account |
| spaces and members | Workspaces, owners and roles | A membership pairs a name with a space |
| items | Tasks, documents, messages and files | The kind selects the item type |
| attachments | Links between tasks and files | Both columns refer to item IDs |
| comments and reactions | Discussions and emoji reactions | Each belongs to one item |
| notices and favorites | Per-person updates and stars | Each refers to a person and an item |
| revisions | Earlier versions of document text | An item ID plus a version identifies a snapshot |
| channels and read_positions | Chat channels and the last message read | A position belongs to a person in one channel |

**Try it.** Stop Nexus with Ctrl+C and restart. Sign in again. Your task returns because it was written to SQLite. Your old session is gone because the active sessions were in memory.

## 4. How do two people see the same thing?

Open a private window with a second account. Pick Studio in both windows. Move a task in one. The other window gets a change signal through an open connection to /events.

Nexus uses three kinds of communication.

| Mechanism | Direction | Example |
| --- | --- | --- |
| HTTP request and response | Browser asks, server answers | Upload a file, save a task or fetch state |
| Server-sent events (SSE) | Server sends a signal over an open response | Refresh when a teammate posts a message |
| WebSocket | Both ends can send as changes happen | Two people typing in one live document |

Find `connect()` in [app.js](app.js) and `broadcast()` in [server.mjs](server.mjs). The tab that saved already knows to refresh. A tab identifier lets the server skip sending that same tab a duplicate change signal. The other tabs fetch their own authorized view.

**Try it.** Keep Learn Nexus open in the receiving tab. Post a message from the other window. You should see an SSE event followed by a GET request.

## 5. What happens when edits collide?

Ordinary saves use a version number. Imagine both users open version 4 of a task. One saves first and creates version 5. The second tries to save version 4. The server replies with HTTP 409 because the version has changed. They can save their draft as a copy or reload the latest task.

Live documents solve a different problem. [writer.js](writer.js) connects CodeMirror, the text editor, to Yjs, the library that identifies and merges text changes. [live.mjs](live.mjs) hosts an in-memory room for each active document. It accepts changes from authorized editors, writes the resulting text to SQLite, forwards changes to peers and acknowledges the sender.

The room checkpoints the earlier text on the first change and at most once a minute thereafter. Ordinary saves also retain earlier versions. History entries can skip version numbers because a live session can contain many edits. Choosing an old version loads it into the editor. Saving it creates a new version.

**Try it.** Type a heading at the top in one window and a sentence at the bottom in the other. Wait for Saved in both. Close the editors and inspect version history.

## 6. Who is allowed to change what?

Authentication answers “Who signed in?” [accounts.mjs](accounts.mjs) uses Node's scrypt function with a random salt to check a password. It creates a random session ID that is sent to the browser in an HttpOnly cookie.

Authorization answers “What can this account do here?” In [workspace.mjs](workspace.mjs), `access()` checks membership. In [server.mjs](server.mjs), write routes also check roles. The interface hides editing controls for viewers. The server separately rejects unauthorized writes.

**Try it.** Create a private space, add the second account as a viewer, then promote it to editor. Notice what changes. In [test.mjs](test.mjs), look for the tests expecting 403.

## 7. How do you know it still works?

Run `npm.cmd run verify` in PowerShell from the source folder. Each suite exercises a different layer.

- [test.mjs](test.mjs) uses the API like two independent clients.
- [migration.test.mjs](migration.test.mjs) starts with an earlier database, then checks the upgraded and restored copies.
- [browser.test.mjs](browser.test.mjs) drives Chrome at desktop and mobile widths.
- [accessibility.test.mjs](accessibility.test.mjs) checks selected pages with axe and checks for horizontal overflow. Automated checks cannot judge every interaction.
- [package.test.mjs](package.test.mjs) extracts the distribution and edits a document using the bundled server.
- [restart.test.mjs](restart.test.mjs) interrupts the server while a form and a live editor are open, then checks that signing in can recover the draft.
- [collaboration.test.mjs](collaboration.test.mjs) inserts text from three clients at the same position and checks every client's text against the stored document.
- [volume.test.mjs](volume.test.mjs) loads a larger workspace, verifies compression and checks that scrolling back through earlier messages keeps your place.
- [soak.test.mjs](soak.test.mjs) runs separately. It checks a long-lived event stream and records delivery times.

## Your first small code change

Try changing only the display name of the middle board column. In [app.js](app.js), find `const stages` and change In progress to Building. Match the visible option in [index.html](index.html). Reload. The old tasks stay in the middle column because the database still stores 1. Change the labels back when you're done.

That small experiment separates three ideas you will use often in application development. Data represents what happened. Code decides what it means. The interface decides how to show it.
