// This browser-only inspector stores route names, timings and status codes.
// Never record request bodies, cookies, query strings, or responses.
const panel = document.querySelector('#learn')
const recent = []
const steps = [
  [
    'Follow a task',
    'Board',
    'Add a task or move a card. Watch for POST /add or /edit, then GET /state.',
    'app.js reads the form and sends JSON. server.mjs checks the session and fields. workspace.mjs commits the task to SQLite. render() then groups cards by their numeric stage.'
  ],
  [
    'Watch a second window',
    'Chat',
    'Sign in as someone else in a private window. Send a message there. Keep this panel open here.',
    'An EventSource holds GET /events open. When the server sends a change signal, the receiving tab asks for a fresh copy of the workspace. Your chat message travels to the server by POST.'
  ],
  [
    'Edit together',
    'Docs',
    'Open a saved document in two windows and choose Write live in each. Type in both, wait for Saved and click Done.',
    'writer.js uses CodeMirror to edit text. Yjs merges changes. live.mjs sends the edits over a two-way WebSocket and writes the resulting text to SQLite. A save acknowledgement follows each accepted edit.'
  ],
  [
    'Try a conflict',
    'Board',
    'Open one task in two windows. Save the first and then try saving the second. Look for 409.',
    'Each editor keeps the version it loaded. If another save has increased the number, the server refuses the older write. Copy your changes before reopening the latest version.'
  ],
  [
    'Test membership',
    'People',
    'Use + by Studio to create a workspace. Add the second account, enter the workspace there, then remove that account here.',
    'The members table links accounts to spaces. Server checks run for data, files and live editing. Removing a member also ends their active connection to the workspace.'
  ],
  [
    'Trace a file',
    'Files',
    'Upload a small practice file. Click its name to download it again.',
    'FileReader converts the bytes to a string for the JSON upload. Node decodes it and stores bytes in SQLite. GET /state carries metadata. The browser requests the actual bytes directly with GET /file/:id when you download.'
  ]
]
let page = 0,
  active = false
const info = {
  '/role': 'Change a member’s permissions',
  '/transfer': 'Hand over ownership',
  '/rename': 'Rename the workspace',
  '/leave': 'Leave a private workspace',
  '/react': 'Change a reaction',
  '/position': 'Save the last message read',
  '/channel': 'Create a channel',
  '/restore': 'Restore from Trash',
  '/purge': 'Remove a trashed item permanently',
  '/remove-comment': 'Delete your comment',
  '/password': 'Change a password',
  '/logout-others': 'Close other sessions',
  '/personal': 'Read your assignments across workspaces',
  '/state': 'Read the current workspace',
  '/add': 'Create an item',
  '/edit': 'Update an item',
  '/delete': 'Delete an item',
  '/history': 'Read earlier document versions',
  '/comment': 'Post a comment',
  '/favorite': 'Update a personal favorite',
  '/read': 'Mark notifications read',
  '/create-space': 'Create a private workspace',
  '/invite': 'Grant access to a member',
  '/remove-member': 'Revoke membership',
  '/events': 'Workspace change stream',
  '/live': 'Live document connection',
  '/register': 'Create a local account',
  '/login': 'Start a session'
}
const el = (s) => panel.querySelector(s)
const quizzes = [
  [
    'Where does the task stay after a restart?',
    ['The open tab', 'The SQLite database'],
    1,
    'The database is a file. The browser reads its data through the server.'
  ],
  [
    'What tells another window to refresh?',
    ['A server-sent event', 'A new password'],
    0,
    'The browser listens for a small signal on /events, then requests fresh data.'
  ],
  [
    'Which connection lets both editors send changes?',
    ['A static HTML file', 'A WebSocket'],
    1,
    'The connection carries messages in both directions. Yjs merges the edits.'
  ],
  [
    'What should happen to a stale save?',
    ['Reject it with 409', 'Overwrite the newer row'],
    0,
    'Checking the version protects the first writer. Save a copy to keep your own draft.'
  ],
  [
    'Where must permissions be enforced?',
    ['Only in the sidebar', 'On the server'],
    1,
    'A browser can send requests without using the visible controls. The server checks membership and role.'
  ],
  [
    'Does GET /state include every uploaded file’s contents?',
    ['No, just file details', 'Yes, all bytes'],
    0,
    'A separate download reads the bytes. Watch the response size for /state before and after uploading.'
  ]
]
const solved = new Set()
function quiz() {
  const [question, answers, right, why] = quizzes[page]
  el('#quiz').open = false
  el('#quiz summary').textContent = solved.has(page)
    ? 'Answered correctly ✓'
    : 'Check your understanding'
  el('#quiz p').textContent = question
  const choices = el('#quiz div')
  choices.replaceChildren()
  el('#quiz output').textContent = ''
  answers.forEach((text, index) => {
    const answer = document.createElement('button')
    answer.textContent = text
    answer.onclick = () => {
      if (index === right) {
        solved.add(page)
        el('#quiz summary').textContent = 'Answered correctly ✓'
        el('#quiz output').textContent = 'Correct. ' + why
      } else el('#quiz output').textContent = 'Try again. ' + why
    }
    choices.append(answer)
  })
}
function explain(row) {
  const code = {
    200: 'Success. The server completed this request.',
    400: 'The server could not accept the submitted values.',
    401: 'A signed-in session is required.',
    403: 'Access was denied.',
    404: 'The requested item or route was unavailable.',
    409: 'The current state conflicts with this change. Check the latest version.',
    429: 'Too many attempts. Wait before retrying.'
  }
  if (row.method === 'WS')
    return (
      'writer.js ↔ live.mjs · ' +
      ({
        opened: 'The document opened.',
        received: 'Another writer sent an update.',
        sent: 'Local changes went to the room.',
        saved: 'The server acknowledged the saved change.'
      }[row.status] || 'Document event')
    )
  if (row.method === 'SSE')
    return 'server.mjs → app.js · The server signaled a connection or a workspace change. This signal contains no item content.'
  const route = ['/register', '/login', '/password', '/logout-others'].includes(row.path)
    ? 'accounts.mjs'
    : 'workspace.mjs'
  const duration = Number.isFinite(row.server) ? ' Handler time ' + row.server.toFixed(2) + ' ms.' : ''
  const size = row.bytes
    ? ' JSON response ' +
      row.bytes.toLocaleString() +
      ' bytes' +
      (row.jsonBytes > row.bytes ? ' after compression from ' + row.jsonBytes.toLocaleString() : '') +
      '.'
    : ''
  return (
    (code[row.status] || 'HTTP response.') +
    duration +
    size +
    ' Start in server.mjs and follow the route toward ' +
    route +
    '.'
  )
}
function lesson() {
  quiz()
  const [title, tab, action, why] = steps[page]
  el('small').textContent = 'LESSON ' + (page + 1) + ' / ' + steps.length + '   ·   ' + tab.toUpperCase()
  el('h3').textContent = title
  el('.try').textContent = action
  el('.why').textContent = why
  el('.previous').disabled = page === 0
  el('.next').textContent = page === steps.length - 1 ? 'Start over' : 'Next lesson →'
}
function render() {
  const list = el('ol')
  list.replaceChildren()
  for (const row of recent) {
    const li = document.createElement('li')
    const label = document.createElement('code')
    label.textContent = row.method + ' ' + row.path
    const status = document.createElement('span')
    status.textContent = row.status
    status.className = row.status >= 400 ? 'failed' : ''
    const detail = document.createElement('div')
    detail.textContent =
      (info[row.path] || 'Workspace action') + (row.ms === undefined ? '' : ' · ' + row.ms + ' ms')
    const details = document.createElement('details')
    const summary = document.createElement('summary')
    const body = document.createElement('p')
    details.open = Boolean(row.open)
    details.ontoggle = () => {
      row.open = details.open
    }
    body.textContent = explain(row)
    summary.append(label, status, detail)
    details.append(summary, body)
    li.append(details)
    list.append(li)
  }
  if (!recent.length) list.textContent = 'Try an action in Nexus to see it here.'
}
export function trace(method, path, status, ms, timing) {
  recent.unshift({
    method,
    path: '/' + path.split('?')[0],
    status,
    ms,
    server: timing?.server,
    bytes: timing?.bytes,
    jsonBytes: timing?.jsonBytes
  })
  recent.length = Math.min(24, recent.length)
  if (active) render()
}
export function resetLessons() {
  recent.length = 0
  page = 0
  solved.clear()
  show(false)
}
function show(open) {
  active = open
  panel.hidden = !open
  document.body.classList.toggle('learning', open)
  document.querySelector('#learnButton').setAttribute('aria-expanded', String(open))
  if (open) {
    lesson()
    render()
  }
}
document.querySelector('#learnButton').onclick = () => show(!active)
el('.dismiss').onclick = () => show(false)
el('.previous').onclick = () => {
  page = Math.max(page - 1, 0)
  lesson()
}
el('.next').onclick = () => {
  page = (page + 1) % steps.length
  lesson()
}
el('.clear').onclick = () => {
  recent.length = 0
  render()
}
document.addEventListener('nexus:live', (e) => trace('WS', 'live', e.detail))
