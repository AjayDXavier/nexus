# A first trip through Nexus

The screenshots use a temporary workspace called Nexus Lab and three fictional teammates. Your copy opens in **Studio**, with sample tasks and a welcome document. Nothing from the screenshots was added to your own database. For your own set of exercises, open **Learn Nexus → Create practice space**. You'll get seven tasks plus a notebook to record what you discover.

## 1. Give yourself a task

Double-click **Start.cmd**, create a practice account, then choose **New task**. Name it “Learn what Save does,” assign it to yourself and set a deadline. Save it.

![Nexus Lab board with tasks in three stages, priorities, assignments and due dates](guide/board.png)

Try all three ways to look at that task.

- **Board** shows what stage it is in. Drag it to In progress or change Status in the editor.
- **Agenda** groups unfinished tasks by due date.
- **Calendar** shows dates across a month. Pick a date and choose Add task to schedule another one.

**My work** collects your assignments across workspaces. The **+** beside the workspace name creates a private space. The owner controls membership under People.

## 2. See what Save actually did

Open **Learn Nexus**. Change your task's title and save again. Expand POST /edit under Live requests.

![Learning panel next to the task board with the edit request expanded](guide/learn.png)

The browser sent the changed fields to Node. The server checked the signed-in account, workspace permissions and version of the task. SQLite stored the new row values. GET /state brought back the updated workspace.

The number beside the request is the HTTP response status. **200** means the request succeeded. The expanded row shows server processing time and response size. Use Check your understanding to try a question. These lesson answers and timing entries stay in the tab.

## 3. Try being two teammates

Open the same local URL in a private browser window. Register a second account. Use Studio in both windows, or add the new account under **People** in your private space and select that space in both windows. Post a message that mentions your first username.

![Nexus chat with three people, a mention, reactions and Create task actions](guide/chat.png)

Watch the other window. A change signal tells it to refresh. Your first account also gets an Inbox notice. Choose **Create task** under the message to bring it onto the board. The task keeps the message as context.

Upload a small practice file in **Files**. Reopen the task and expand **Attach workspace files**. You can also add checklist steps and comments there.

## 4. Write at the same time

In **Docs**, start from a template, save it, then reopen it in both windows. Choose **Write live** in each. Insert a heading from one window and a paragraph from the other. Wait for Saved.

![Markdown preview of a live document with two connected authors](guide/writing.png)

The editor uses a WebSocket for two-way communication and Yjs to merge changes. **Preview** renders Markdown. **Done** closes the live session. Once all live writers leave, reopen the standard editor to inspect version history or download the text.

Now try an ordinary task edit from both windows. Save different changes and see how Nexus protects the older draft. This is the difference between merging real-time text edits and checking whether a record changed since you opened it.

## Where to go next

- [Follow a click through the source code](HOW-IT-WORKS.md)
- [Run tests, back up the database or review permissions](README.md)
- [Use the portable build on another computer](QUICKSTART.md)
