// Run independently to exercise sustained collaboration without touching real data.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import assert from 'node:assert/strict'
const rounds = Number(process.argv[2] || 12)
const interval = Number(process.argv[3] || 10000)
const folder = mkdtempSync('.test-soak-')
const proc = spawn(process.execPath, ['server/server.mjs'], {
  env: { ...process.env, PORT: '0', NEXUS_DIR: folder }
})
const url = (await once(proc.stdout, 'data'))[0].toString().trim().split(' ').pop()
async function register(name) {
  const res = await fetch(url + '/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, password: 'soak-test-pass' })
  })
  assert.equal(res.status, 200)
  const cookie = res.headers.get('set-cookie').split(';')[0]
  return async (path, body) => {
    const r = await fetch(url + '/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
    assert.equal(r.status, 200)
    return path === 'events' ? r.body : r.json()
  }
}
let reader
try {
  const writer = await register('writer')
  const observer = await register('observer')
  reader = (await observer('events')).pipeThrough(new TextDecoderStream()).getReader()
  const start = Date.now()
  const latencies = []
  for (let n = 1; n <= rounds; n++) {
    const sent = Date.now()
    const message = 'Update ' + n
    await writer('add', { kind: 'chat', body: message })
    let data = ''
    const deadline = setTimeout(() => reader.cancel(), 5000)
    try {
      while (!data.includes('data: changed')) {
        const { value, done } = await reader.read()
        assert(!done, 'Event stream ended or timed out')
        data += value
      }
    } finally {
      clearTimeout(deadline)
    }
    const received = await observer('state')
    assert.equal(received.items[0].body, message)
    latencies.push(Date.now() - sent)
    if (n % 12 === 0) console.log(n + ' deliveries verified')
    if (n < rounds) await wait(interval)
  }
  latencies.sort((a, b) => a - b)
  console.log(
    JSON.stringify({
      rounds,
      seconds: Math.round((Date.now() - start) / 1000),
      medianMs: latencies[Math.floor(rounds / 2)],
      maxMs: latencies.at(-1)
    })
  )
} finally {
  await reader?.cancel()
  proc.kill()
  await once(proc, 'exit')
  rmSync(folder, { recursive: true })
}
