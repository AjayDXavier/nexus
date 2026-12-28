// Regenerate the walkthrough with fictional people and a disposable database.
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import assert from 'node:assert/strict'
const folder = mkdtempSync('.test-tour-')
const proc = spawn(process.execPath, ['server.mjs'], {
  env: { ...process.env, PORT: '0', NEXUS_DIR: folder }
})
const url = (await once(proc.stdout, 'data'))[0].toString().trim().split(' ').pop()
let browser
async function teammate(name) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 970 }, locale: 'en-US' })
  p.setDefaultTimeout(5000)
  p.send = async (path, data) => {
    const r = await p.request.post(url + '/' + path, { data })
    assert.equal(r.status(), 200)
    return r.json()
  }
  await p.send('register', { name, password: 'sample-only' })
  return p
}
function due(offset) {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}
try {
  mkdirSync('guide', { recursive: true })
  browser = await chromium.launch({ channel: 'chrome' })
  const alex = await teammate('alex'),
    sam = await teammate('sam'),
    maya = await teammate('maya')
  const { id: space } = await alex.send('create-space', { name: 'Nexus Lab' })
  for (const name of ['sam', 'maya']) await alex.send('invite', { space, name })
  const tasks = [
    [
      'Map the sign-in flow',
      'Follow the session cookie from the browser to Node.',
      0,
      'Normal',
      'sam',
      4
    ],
    [
      'Test two editing sessions',
      'Open the same document in two browser windows.',
      0,
      'High',
      'alex',
      2
    ],
    ['Build a mobile layout', 'Check the board at 320 px and 390 px.', 1, 'Normal', 'maya', 1],
    ['Trace a saved task', 'Inspect POST /add and the GET /state response.', 1, 'High', 'alex', 0],
    [
      'Create a private workspace',
      'Give each teammate the right level of access.',
      2,
      'Normal',
      'maya',
      -2
    ],
    ['Set up the local database', 'Confirm records survive a server restart.', 2, 'Low', 'sam', -1]
  ]
  for (const [title, body, stage, priority, assignee, offset] of tasks) {
    const checklist = title.startsWith('Trace')
      ? [
          { title: 'Create a task', done: true },
          { title: 'Find the database row', done: false }
        ]
      : []
    await alex.send('add', {
      space,
      kind: 'task',
      title,
      body,
      stage,
      priority,
      assignee,
      due: due(offset),
      checklist
    })
  }
  await sam.send('add', {
    space,
    kind: 'doc',
    title: 'How live editing works',
    body: '# One document, two editors\n\nTry typing at the top in one window and at the bottom in another. Both windows should end up with the **same text**.\n\n## What happens when you type?\n\n1. CodeMirror handles the keystroke.\n2. Yjs describes the change.\n3. A WebSocket sends it to Node.\n4. SQLite stores the result.\n\n> Wait for Saved before closing the editor.\n\n## What to try next\n\nUse Preview, then open version history in the regular document editor.'
  })
  for (const [p, body] of [
    [sam, 'I moved the database card to Done. Everything was still there after a restart.'],
    [alex, 'Nice. Can someone try a simultaneous edit in Docs?'],
    [maya, 'I’m in the live editor. @alex try adding a heading while I type at the bottom.'],
    [sam, 'Both edits appeared here. I’ll test it with three windows next.']
  ]) {
    await p.send('add', { space, kind: 'chat', body })
  }
  const state = await (await alex.request.get(url + '/state?space=' + space)).json()
  const card = state.items.find((t) => t.title === 'Trace a saved task')
  await maya.send('comment', {
    space,
    id: card.id,
    body: '@alex the learning panel shows the response size now.'
  })
  const message = state.items.find((i) => i.kind === 'chat')
  await alex.send('react', { space, id: message.id, emoji: '🎉', on: true })
  async function open(p) {
    await p.goto(url)
    await p.selectOption('#spaces', String(space))
    await p.waitForSelector('#spaceName:has-text("Nexus Lab")')
  }
  await Promise.all([open(alex), open(sam), open(maya)])
  await alex.waitForSelector('#online:has-text("3 online")')
  async function capture(name) {
    await alex.mouse.move(0, 0)
    await alex.screenshot({ path: 'guide/' + name + '.png', animations: 'disabled' })
  }
  await capture('board')
  await alex.click('#learnButton')
  await alex.click('#learn .clear')
  await alex.click('[data-id="' + card.id + '"]')
  await alex.fill('#editor textarea', 'Inspect POST /edit and the GET /state response.')
  await alex.click('#editor .primary')
  await alex.click('#learn code:has-text("POST /edit")')
  await alex.waitForSelector('#learn li details[open] p:has-text("Handler time")')
  await capture('learn')
  await alex.click('#learnButton')
  await alex.click('[data-view=chat]')
  await alex.waitForSelector('.chat article')
  await capture('chat')
  for (const p of [sam, alex]) {
    await p.click('[data-view=doc]')
    await p.click('.card')
    await p.click('#live')
    await p.waitForSelector('.cm-content')
  }
  await alex.click('.toggle')
  await alex.waitForSelector('.participants:has-text("@sam")')
  await capture('writing')
  console.log('Four walkthrough screenshots created in guide/')
} finally {
  await browser?.close()
  proc.kill()
  await once(proc, 'exit')
  rmSync(folder, { recursive: true })
}
