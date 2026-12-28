import { spawn } from 'node:child_process'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
const folder = mkdtempSync('.test-')
let proc, url
async function start() {
  proc = spawn(process.execPath, ['server/server.mjs'], {
    env: { ...process.env, PORT: '0', NEXUS_DIR: folder }
  })
  url = (await once(proc.stdout, 'data'))[0].toString().trim().split(' ').pop()
}
async function stop() {
  proc.kill()
  await once(proc, 'exit')
}
function client(name) {
  let cookie = ''
  return async (path, p, status = 200) => {
    if (['login', 'register'].includes(path) && !p) p = { name, password: 'test-pass' }
    const r = await fetch(url + '/' + path, {
      method: p ? 'POST' : 'GET',
      headers: { cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify(p)
    })
    assert.equal(r.status, status, path)
    if (r.headers.has('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0]
    return path.startsWith('file/') ? r.text() : r.json()
  }
}
try {
  await start()
  const a = client('alice'),
    b = client('bob')
  await a('state', undefined, 401)
  await a('register')
  await b('register')
  for (const kind of ['task', 'doc', 'chat', 'file']) {
    await a('add', { kind, title: 'Sample', body: 'hello', data: 'aGVsbG8=' })
    const item = (await b('state')).items[0]
    assert.equal(item.author, 'alice')
    if (kind === 'task' || kind === 'doc') {
      await b('edit', { ...item, stage: 2, body: 'new' })
      await a('edit', item, 409)
      assert.equal((await a('state')).items[0].body, 'new')
    } else await b('delete', item, 403)
    if (kind === 'file') assert.equal(await b('file/' + item.id), 'hello')
  }
  await a('logout', {})
  await a('state', undefined, 401)
  await stop()
  await start()
  await b('state', undefined, 401)
  await b('login')
  assert.equal((await b('state')).items.length, 10)
  await a('login')
  await a('delete', (await a('state')).items[0])
  assert.equal((await b('state')).items.length, 9)
  console.log('Two-user integration checks passed')
  const { id: space } = await a('create-space', { name: 'Private' })
  await a('add', { kind: 'doc', space, title: 'Private notes', body: 'hello' })
  const doc = (await a('state?space=' + space)).items[0]
  await b('state?space=' + space, undefined, 403)
  await b('edit', { ...doc, space }, 403)
  await b('edit', doc, 409)
  await b('history?space=1&id=' + doc.id, undefined, 404)
  await a('invite', { space, name: 'bob' })
  await b('remove-member', { space, name: 'alice' }, 403)
  await b('edit', { ...doc, space, body: 'Updated' })
  await a('edit', { ...doc, space, body: 'Conflict' }, 409)
  const history = await a('history?space=' + space + '&id=' + doc.id)
  assert.equal(history.length, 1)
  assert.equal(history[0].body, 'hello')
  await a('comment', { id: doc.id, space, body: '@bob Please review' })
  const state = await b('state?space=' + space)
  assert.equal(state.notices.length, 1)
  assert.equal((await b('state')).notices.length, 0)
  await b('remove-comment', { space, id: doc.id, comment: state.comments[0].id }, 403)
  await b('favorite', { space, id: doc.id, on: true })
  await a('add', { kind: 'file', space, title: 'secret', data: 'aGk=' })
  const file = (await a('state?space=' + space)).items[0]
  await b('file/' + file.id, undefined, 404)
  await a('role', { space, name: 'bob', role: 'viewer' })
  assert.equal((await b('state?space=' + space)).group.role, 'viewer')
  await b('add', { space, kind: 'task', title: 'Test' }, 403)
  await b('delete', { space, ...state.items[0] }, 403)
  await b('edit', { space, ...state.items[0] }, 403)
  await b('comment', { space, id: doc.id, body: 'test' }, 403)
  await b('role', { space, name: 'bob', role: 'editor' }, 403)
  assert.equal(await b('file/' + file.id + '?space=' + space), 'hi')
  await a('remove-member', { space, name: 'bob' })
  await b('file/' + file.id + '?space=' + space, undefined, 403)
  await b('state?space=' + space, undefined, 403)
  await a('delete', { space, ...state.items[0] })
  assert.equal((await a('state?space=' + space)).comments.length, 0)
  const trashed = (await a('state?space=' + space)).trash[0]
  await a('history?space=' + space + '&id=' + doc.id, undefined, 404)
  await a('restore', { space, ...trashed })
  const recovered = await a('state?space=' + space)
  assert.equal(recovered.comments.length, 1)
  assert.equal(recovered.items.find((i) => i.id === doc.id).body, 'Updated')
  await a('delete', { space, ...recovered.items.find((i) => i.id === doc.id) })
  const again = (await a('state?space=' + space)).trash[0]
  await a('purge', { space, ...trashed }, 409)
  await a('purge', { space, ...again })
  assert.equal((await a('state?space=' + space)).trash.length, 0)
  console.log('Membership isolation, comments, history, restore and final deletion passed')
  await a('invite', { space, name: 'bob' })
  await b('rename', { space, name: 'Denied' }, 403)
  await a('rename', { space, name: 'New name' })
  assert.equal((await b('state?space=' + space)).group.name, 'New name')
  await a('leave', { space }, 403)
  await a('transfer', { space, name: 'bob' })
  await a('remove-member', { space, name: 'bob' }, 403)
  await a('leave', { space })
  await a('state?space=' + space, undefined, 403)
  await b('leave', { space: 1 }, 403)
  console.log('Rename, transfer and leave passed')
  const practice = { name: 'Nexus Lab', practice: true }
  const count = (await a('state')).items.length
  const lab = await a('create-space', practice)
  assert.equal((await a('create-space', practice)).id, lab.id)
  const exercises = await a('state?space=' + lab.id)
  assert.equal(exercises.items.length, 8)
  assert.equal(exercises.items.filter((i) => i.assignee === 'alice').length, 7)
  assert.equal((await a('state')).items.length, count)
  await b('state?space=' + lab.id, undefined, 403)
  console.log('Private practice workspace setup and reuse passed')
  const c = client('alice')
  await c('login')
  await a('password', { current: 'incorrect', next: 'password2' }, 400)
  await a('password', { current: 'test-pass', next: 'password2' })
  await c('state', undefined, 401)
  await c('login', { name: 'alice', password: 'test-pass' }, 400)
  await c('login', { name: 'alice', password: 'password2' })
  await a('logout-others', {})
  await c('state', undefined, 401)
  for (let n = 0; n < 8; n++) await c('login', { name: 'alice', password: 'wrong-pass' }, 400)
  await c('login', { name: 'alice', password: 'wrong-pass' }, 429)
  console.log('Password update, session revocation and login throttling passed')
} finally {
  if (proc && !proc.killed) await stop()
  rmSync(folder, { recursive: true })
}
