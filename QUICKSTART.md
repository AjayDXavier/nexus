# Nexus local edition

Unzip the entire Nexus folder somewhere writable. Use a location outside cloud sync for local-only data. Node.js 24 or newer is required. Tested on Windows with Node.js 26.4.

On Windows double-click Start.cmd and leave its terminal open. On other systems run `node nexus.cjs` in the extracted folder. Open http://127.0.0.1:3210/ if the browser does not open automatically. Press Ctrl+C in the terminal to stop.

Create a practice account, then open **Learn Nexus → Create practice space** and try the task **Trace your first save**. Press Ctrl+K to search. Create another account in a private browser window to try live chat and simultaneous document editing. Use Studio in both windows, or add the second account under **People** in Nexus Lab first. Choose **Write live** in the same saved document in both windows.

Everyone registered on this local server shares Studio. Use the + button next to Studio for a private workspace. Add registered users under People. Use your username to switch appearance, change your password or export workspace JSON.

The local SQLite database in .data/workspace.db holds all accounts, file bytes, messages and documents. It is unencrypted. Run `node backup.mjs backup` to create a separate database snapshot in .backups. Run `node backup.mjs restore <path-to-backup>` to inspect a copy in a new folder. Never share your database or backup.

Each extracted copy starts with its own data directory. Keep this learning build on the local computer. It has no hosted service, email recovery or cloud sync.
