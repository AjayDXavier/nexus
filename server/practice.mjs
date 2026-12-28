// Invoked only when the user chooses Create practice space.
// The caller wraps workspace creation and all of these inserts in one transaction.
export function seedPractice(run, space, user) {
  const tasks = [
    [
      'Sign in and start your lab',
      'This private workspace belongs to you. Studio stays unchanged.',
      2,
      'Low',
      0,
      []
    ],
    [
      'Share a practice file',
      'Upload a small text file in Files. Attach it here and compare its size to the GET /state response.',
      0,
      'Normal',
      4,
      ['Upload a file', 'Attach it here', 'Preview and download it']
    ],
    [
      'Test two permission levels',
      'Try this last. In People, make your second account a viewer and check which actions it can still use.',
      0,
      'Normal',
      3,
      ['Switch the second account to viewer', 'Confirm it can read documents', 'Return it to editor']
    ],
    [
      'Protect an older draft',
      'Open this card in both windows. Edit the details differently and save one. Use Save a copy in the other.',
      0,
      'High',
      2,
      ['See a conflict warning', 'Keep the second draft as a copy']
    ],
    [
      'Write together',
      'Open the lab notebook in Docs from two accounts. Choose Write live and type at opposite ends.',
      0,
      'Normal',
      2,
      ['Open the same document twice', 'Wait for Saved in both windows']
    ],
    [
      'Invite a teammate',
      'Register a second account in a private browser window. Use People here to add it as an editor. Choose Nexus Lab in both windows and send a message.',
      0,
      'High',
      1,
      ['Register a second account', 'Add it to this workspace', 'Send a message in Chat']
    ],
    [
      'Trace your first save',
      'With Learn Nexus open, check a step and save. Expand POST /edit and GET /state. What did each request do?',
      1,
      'High',
      0,
      ['Save a change', 'Inspect the request timing', 'Answer the first lesson question']
    ]
  ]
  for (const [title, body, stage, priority, offset, steps] of tasks) {
    const date = new Date()
    date.setDate(date.getDate() + offset)
    const due = new Date(date - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
    const checklist = JSON.stringify(steps.map((title) => ({ title, done: false })))
    run(
      `INSERT INTO items(space,kind,title,body,stage,author,updated,priority,due,assignee,checklist)
    VALUES(?,'task',?,?,?,'Demo',?,?,?,?,?)`,
      space,
      title,
      body,
      stage,
      Date.now(),
      priority,
      due,
      user,
      checklist
    )
  }
  const notebook = `# My first Nexus experiment

## Before I click Save

What do I think happens between my browser and the database?

## After I click Save

- The first request I saw was …
- The server responded with …
- The second window changed because …

## Live editing experiment

Open this notebook in two accounts. Choose **Write live** in both. Add a heading above this text in one window and a sentence below it in the other.

> Wait for Saved before leaving the editor.

## Questions for my next session

- How does Nexus know which account sent a request?
- Why does a task need a version number?
- Which parts stop working if the server shuts down?`
  run(
    "INSERT INTO items(space,kind,title,body,stage,author,updated) VALUES(?,'doc','Lab notebook',?,0,'Demo',?)",
    space,
    notebook,
    Date.now()
  )
}
