import { chromium } from 'playwright-core'
import { DatabaseSync } from 'node:sqlite'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const folder = mkdtempSync('.test-volume-')
const proc = spawn(process.execPath, ['server/server.mjs'], {
  env: { ...process.env, NEXUS_DIR: folder, PORT: '0' }
})
const url = (await once(proc.stdout, 'data'))[0].toString().trim().split(' ').pop()
let browser
try {
  browser = await chromium.launch({ channel: 'chrome' })
  const p = await browser.newPage()
  p.setDefaultTimeout(12000)
  const signup = await p.request.post(url + '/register', {
    data: { name: 'tester', password: 'practice123' }
  })
  assert.equal(signup.status(), 200)
  const db = new DatabaseSync(join(folder, 'workspace.db'))
  const add = db.prepare(
    "INSERT INTO items(kind,title,body,stage,author,updated,data) VALUES(?,?,?,?, 'tester',?,?)"
  )
  const react = db.prepare("INSERT INTO reactions(item,name,emoji) VALUES(?,'tester','👍')")
  const comment = db.prepare(
    "INSERT INTO comments(item,author,body,created) VALUES(?,'tester','A comment',?)"
  )
  db.exec('BEGIN')
  for (let i = 0; i < 250; i++) {
    const id = add.run(
      'task',
      'Task number ' + i,
      'Practice task with a little text',
      i % 3,
      Date.now(),
      null
    ).lastInsertRowid
    comment.run(id, Date.now())
  }
  for (let i = 0; i < 1600; i++) {
    const id = add.run(
      'chat',
      '',
      'Message number ' + i + ' ends here',
      0,
      Date.now(),
      null
    ).lastInsertRowid
    react.run(id)
  }
  for (let i = 0; i < 40; i++)
    add.run('doc', 'Document ' + i, 'A paragraph of practice content. '.repeat(90), 0, Date.now(), null)
  for (let i = 0; i < 20; i++)
    add.run('file', 'file' + i + '.txt', '131072 bytes', 0, Date.now(), Buffer.alloc(131072))
  db.exec('COMMIT')
  db.close()
  const zipped = await p.request.get(url + '/state', { headers: { 'Accept-Encoding': 'gzip' } })
  const raw = await p.request.get(url + '/state', { headers: { 'Accept-Encoding': 'identity' } })
  assert.deepEqual(await zipped.json(), await raw.json())
  assert.equal(zipped.headers()['content-encoding'], 'gzip')
  const transferred = Number(zipped.headers()['content-length'])
  const bytes = (await raw.body()).byteLength
  assert(transferred < bytes)
  assert(bytes < 2 * 1024 * 1024, 'File bodies must stay out of the state response')
  const start = performance.now()
  await p.goto(url)
  await p.waitForSelector('.card')
  const ready = performance.now()
  await p.click('[data-view=chat]')
  await p.waitForSelector('.chat article:last-child:has-text("Message number 1599 ends")')
  const opened = performance.now()
  const nodes = await p.locator('*').count()
  await p.fill('#search', 'Message number 0 ends')
  await p.waitForSelector('article:has-text("Message number 0 ends")')
  assert.equal(await p.locator('.chat article').count(), 1)
  const end = performance.now()
  await p.fill('#search', '')
  await p.locator('.chat').evaluate((el) => (el.scrollTop = 0))
  const anchor = p.locator('.chat article:has-text("Message number 1520 ends")')
  const before = (await anchor.boundingBox()).y
  await p.click('[data-older]')
  await p.waitForSelector('.chat article:has-text("Message number 1440 ends")')
  assert.equal(await p.locator('.chat article').count(), 160)
  const after = (await anchor.boundingBox()).y
  assert(Math.abs(before - after) < 3, 'Loading earlier messages should preserve the current position')
  assert(nodes < 3000, 'Chat should limit initial rendered messages.')
  console.log(
    JSON.stringify({
      responseBytes: bytes,
      transferred,
      initialMs: Math.round(ready - start),
      openChatMs: Math.round(opened - ready),
      nodes,
      findOldestMs: Math.round(end - opened)
    })
  )
} finally {
  await browser?.close()
  proc.kill()
  await once(proc, 'exit')
  rmSync(folder, { recursive: true })
}
