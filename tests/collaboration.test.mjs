import { WebSocket } from 'ws'
import * as Y from 'yjs'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import assert from 'node:assert/strict'

const rounds = Number(process.argv[2] || 10)
const delay = Number(process.argv[3] || 50)
const folder = mkdtempSync('.test-doc-')
const proc = spawn(process.execPath, ['server/server.mjs'], {
  env: { ...process.env, PORT: '0', NEXUS_DIR: folder }
})
const url = (await once(proc.stdout, 'data'))[0].toString().trim().split(' ').pop()
const clients = []
async function until(fn) {
  for (let i = 0; i < 150; i++) {
    if (fn()) return
    await wait(20)
  }
  throw Error('Timed out waiting for document synchronization')
}
async function signIn(name) {
  const signup = await fetch(url + '/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, password: 'practice123' })
  })
  assert.equal(signup.status, 200)
  const cookie = signup.headers.get('set-cookie').split(';')[0]
  const api = async (path, body) => {
    const result = await fetch(url + '/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
    return { status: result.status, data: await result.json() }
  }
  return { name, cookie, api }
}
async function join(user, id) {
  const socket = new WebSocket(url.replace('http:', 'ws:') + '/live?space=1&id=' + id, {
    headers: { cookie: user.cookie },
    origin: url
  })
  const doc = new Y.Doc()
  const client = {
    socket,
    doc,
    text: doc.getText('body'),
    opened: false,
    acks: 0,
    received: 0,
    name: user.name
  }
  clients.push(client)
  socket.on('message', (value, binary) => {
    if (binary) {
      Y.applyUpdate(doc, value, socket)
      if (client.opened) client.received++
      client.opened = true
    } else if (JSON.parse(value.toString()).saved) client.acks++
  })
  doc.on('update', (value, origin) => {
    if (origin !== socket) socket.send(value)
  })
  await until(() => client.opened)
  return client
}
try {
  const users = await Promise.all(['one', 'two', 'three'].map(signIn))
  const api = users[0].api
  const before = (await api('state')).data.items.find((i) => i.kind === 'doc')
  await Promise.all(users.map((user) => join(user, before.id)))
  assert.equal((await api('edit', before)).status, 409)
  for (let n = 1; n <= rounds; n++) {
    // Insert in the same position from three peers before any peer receives the others' edits.
    for (const c of clients) c.text.insert(0, '[' + c.name + '-' + n + ']')
    await until(() => clients.every((c) => c.acks === n && c.received === 2 * n))
    const expected = clients[0].text.toString()
    assert(clients.every((c) => c.text.toString() === expected))
    const saved = (await api('state')).data.items.find((i) => i.id === before.id)
    assert.equal(saved.body, expected)
    assert.equal(saved.version, before.version + n * 3)
    if (n % 10 === 0) console.log(n + ' rounds of concurrent edits verified')
    if (n < rounds) await wait(delay)
  }
  const final = clients[0].text.toString()
  for (let n = 1; n <= rounds; n++)
    for (const client of clients) assert(final.includes('[' + client.name + '-' + n + ']'))
  await Promise.all(
    clients.map((client) => {
      client.socket.close()
      return once(client.socket, 'close')
    })
  )
  await wait(50)
  const again = await join(users[0], before.id)
  assert.equal(again.text.toString(), final)
  const snapshots = (await api('history?id=' + before.id)).data
  assert.equal(snapshots.at(-1).body, before.body)
  console.log(
    JSON.stringify({
      updates: rounds * 3,
      peerDeliveries: rounds * 6,
      checkpoints: snapshots.length,
      reopened: true
    })
  )
} finally {
  for (const client of clients) {
    client.socket.terminate()
    client.doc.destroy()
  }
  proc.kill()
  await once(proc, 'exit')
  rmSync(folder, { recursive: true })
}
