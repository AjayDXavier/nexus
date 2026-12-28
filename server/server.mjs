import { gzip } from 'node:zlib'
import { assets } from './assets.mjs'
import { liveDocuments } from './live.mjs'
import { workspaceStore } from './workspace.mjs'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { accounts } from './accounts.mjs'
import { mkdirSync, readFileSync } from 'node:fs'

const folder = process.env.NEXUS_DIR || '.data'
mkdirSync(folder, { recursive: true })
const db = new DatabaseSync(folder + '/workspace.db')
db.exec(`
 CREATE TABLE IF NOT EXISTS users(name TEXT PRIMARY KEY,salt TEXT,hash BLOB);
 CREATE TABLE IF NOT EXISTS items(id INTEGER PRIMARY KEY AUTOINCREMENT,kind TEXT,title TEXT,body TEXT,stage INTEGER,author TEXT,updated INTEGER,version INTEGER DEFAULT 1,data BLOB);
`)
const run = (sql, ...args) => db.prepare(sql).run(...args)
const insert = (kind, title, body, stage, author, data = null) =>
  run(
    'INSERT INTO items(kind,title,body,stage,author,updated,data) VALUES(?,?,?,?,?,?,?)',
    kind,
    title,
    body,
    stage,
    author,
    Date.now(),
    data
  )
if (!db.prepare('PRAGMA user_version').get().user_version) {
  for (const [title, body, stage] of [
    ['Sketch the welcome screen', 'Make the first action obvious for new teammates.', 0],
    ['Plan the first usability test', 'Write three tasks for a teammate to try.', 0],
    ['Design workspace icons', 'Explore a small set of consistent line icons.', 1],
    ['Write onboarding copy', 'Explain how to share the first document.', 1],
    ['Choose the color palette', 'Iris, slate and mint.', 2]
  ])
    insert('task', title, body, stage, 'Demo')
  insert(
    'doc',
    'Welcome to Nexus',
    'This is one shared local workspace. Try moving a card on the board, then post an update in Chat. Everyone who signs up here can edit the same documents and tasks. You can delete these sample items.',
    0,
    'Demo'
  )
  db.exec('PRAGMA user_version=1')
}
const store = workspaceStore(db, check)
const sessions = new Map()
const streams = new Set()
function broadcast(space, name, skip) {
  for (const client of streams) {
    if (skip && client.view === skip) continue
    if (client.space === space || client.user === name) client.res.write('data: changed\n\n')
  }
}
function presence(space) {
  const group = [...streams].filter((c) => c.space === space)
  const active = [...new Set(group.map((c) => c.user))]
  const event = 'event: presence\ndata: ' + JSON.stringify(active) + '\n\n'
  for (const client of group) client.res.write(event)
}
function signOut(key) {
  sessions.delete(key)
  live.revoke((client) => client.key === key)
  for (const client of streams)
    if (client.key === key) {
      client.res.end('data: logout\n\n')
      streams.delete(client)
      presence(client.space)
    }
}
setInterval(() => {
  for (const [key, session] of sessions) if (session.expires < Date.now()) signOut(key)
  for (const client of streams) client.res.write(': alive\n\n')
}, 20000).unref()
const account = accounts(db, sessions, signOut, check, field)
function check(ok, message, status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status })
}
function field(value, max, required = true) {
  check(
    typeof value === 'string' && value.length <= max && (!required || value.trim()),
    'Check the required fields and length limits.'
  )
  return value
}

const server = createServer(async (req, res) => {
  const started = performance.now()
  const announce = (space, name) => broadcast(space, name, req.headers['x-nexus-view'])
  const send = (value, status = 200) => {
    const json = Buffer.from(JSON.stringify(value))
    const finish = (bytes, compressed = false) => {
      if (res.destroyed) return
      if (compressed) res.setHeader('Content-Encoding', 'gzip')
      res.writeHead(status, {
        'Content-Type': 'application/json',
        Vary: 'Accept-Encoding',
        'Content-Length': bytes.length,
        'X-JSON-Bytes': json.length,
        'Server-Timing': 'handler;dur=' + (performance.now() - started).toFixed(2)
      })
      res.end(bytes)
    }
    const acceptsGzip = req.headers['accept-encoding']
      ?.split(',')
      .some((word) => word.trim().toLowerCase() === 'gzip')
    if (json.length < 8192 || !acceptsGzip) return finish(json)
    gzip(json, { level: 2 }, (err, compressed) => (err ? finish(json) : finish(compressed, true)))
  }
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' blob:; connect-src 'self' ws://127.0.0.1:*; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
  )
  try {
    const url = new URL(req.url, 'http://127.0.0.1')
    const path = url.pathname
    check(req.headers.host === '127.0.0.1:' + server.address().port, 'Use the printed local URL.', 403)
    if (Object.hasOwn(assets, path)) {
      res.setHeader('Content-Type', assets[path] + '; charset=utf-8')
      return res.end(readFileSync('./client' + (path === '/' ? '/index.html' : path)))
    }
    const key = req.headers.cookie?.match(/(?:^|; *)nexus=([a-f0-9]+)/)?.[1]
    if (req.method === 'GET') {
      const user = sessions.get(key)?.name
      check(user, 'Sign in first.', 401)
      const space = Number(url.searchParams.get('space') ?? 1)
      if (path === '/personal') return send(store.personal(user))
      if (path === '/state') return send(store.state(space, user))
      store.access(space, user)
      if (path === '/events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' })
        const client = { key, user, space, res, view: url.searchParams.get('view') }
        streams.add(client)
        res.on('close', () => {
          if (streams.delete(client)) presence(space)
        })
        presence(space)
        res.write('data: ready\n\n')
        return
      }
      if (path === '/history') {
        const id = Number(url.searchParams.get('id'))
        check(
          db.prepare("SELECT 1 FROM active_items WHERE space=? AND kind='doc' AND id=?").get(space, id),
          'Missing document',
          404
        )
        return send(db.prepare('SELECT * FROM revisions WHERE item=? ORDER BY version DESC').all(id))
      }
      const match = path.match(/^\/file\/(\d+)$/)
      const file =
        match &&
        db
          .prepare("SELECT title,data FROM items WHERE kind='file' AND id=? AND space=?")
          .get(match[1], space)
      check(file, 'Missing file', 404)
      res.setHeader(
        'Content-Disposition',
        "attachment; filename*=UTF-8''" + encodeURIComponent(file.title)
      )
      res.setHeader('Content-Type', 'application/octet-stream')
      return res.end(file.data)
    }
    check(
      req.method === 'POST' &&
        req.headers['content-type'] === 'application/json' &&
        (!req.headers.origin || req.headers.origin === 'http://' + req.headers.host),
      'Invalid request',
      403
    )
    let size = 0,
      chunks = []
    for await (const chunk of req) {
      size += chunk.length
      check(size <= 7100000, 'File too large')
      chunks.push(chunk)
    }
    let p
    try {
      p = JSON.parse(Buffer.concat(chunks))
    } catch {
      check(false, 'Expected JSON.')
    }

    check(p && typeof p === 'object', 'Invalid request')
    if (path === '/register' || path === '/login') {
      const id = await account.authenticate(p, path === '/register', key)
      if (path === '/register') announce(1)
      res.setHeader('Set-Cookie', 'nexus=' + id + '; HttpOnly; SameSite=Strict; Path=/')
      return send(true)
    }
    const user = sessions.get(key)?.name
    check(user, 'Sign in first.', 401)
    if (path === '/password') {
      await account.changePassword(user, key, p)
      return send(true)
    }
    if (path === '/logout-others') {
      account.signOutOthers(user, key)
      return send(true)
    }
    if (path === '/logout') {
      signOut(key)
      res.setHeader('Set-Cookie', 'nexus=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/')
      return send(true)
    }
    if (
      ['/create-space', '/invite', '/remove-member', '/role', '/leave', '/rename', '/transfer'].includes(
        path
      )
    ) {
      p.name = path === '/leave' ? user : field(p.name, 40).trim()
      const result = store.manage(path, user, p)
      if (path === '/role' && p.role === 'viewer')
        live.revoke((client, room) => client.name === p.name && room.space === result.id)
      if (path === '/remove-member' || path === '/leave') {
        live.revoke((client, room) => client.name === p.name && room.space === result.id)
        for (const client of streams)
          if (client.user === p.name && client.space === result.id) {
            client.res.end('data: revoked\n\n')
            streams.delete(client)
          }
      }
      presence(result.id)
      announce(result.id, user)
      if (path === '/rename') {
        for (const client of streams)
          if (
            client.space !== result.id &&
            db.prepare('SELECT 1 FROM members WHERE name=? AND space=?').get(client.user, result.id)
          )
            client.res.write('data: changed\n\n')
      } else if (path !== '/create-space') announce(null, p.name)
      return send(result)
    }
    const space = p.space ?? 1
    const group = store.access(space, user)
    check(
      group.role !== 'viewer' || ['/favorite', '/read', '/position'].includes(path),
      'This workspace is read-only for you.',
      403
    )
    if (
      [
        '/comment',
        '/remove-comment',
        '/favorite',
        '/channel',
        '/read',
        '/react',
        '/position',
        '/restore',
        '/purge'
      ].includes(path)
    ) {
      store.interact(path, space, user, p)
      if (['/favorite', '/read', '/position'].includes(path)) announce(null, user)
      else announce(space)
      return send(true)
    }
    let old
    if (path === '/delete' || path === '/edit') {
      check(Number.isInteger(p.id) && Number.isInteger(p.version), 'Invalid item')
      old = db
        .prepare(
          'SELECT id,kind,title,body,stage,author,updated,version,assignee FROM active_items WHERE id=? AND space=?'
        )
        .get(p.id, space)
      check(old?.version === p.version, 'Item changed. Reopen it to see the latest version.', 409)
      check(!live.busy(p.id), 'Live editing is active. Join live or wait until everyone leaves.', 409)
      if (path === '/delete') {
        check(
          ['task', 'doc'].includes(old.kind) || old.author === user,
          'Only the author can remove this.',
          403
        )
        store.save(space, user, null, old, true)
        announce(space)
        return send(true)
      }
      check(['task', 'doc'].includes(old.kind) && p.kind === old.kind, 'Invalid edit')
    } else check(path === '/add', 'Unknown route', 404)
    const { kind, stage = 0 } = p
    check(['task', 'doc', 'chat', 'file'].includes(kind) && [0, 1, 2].includes(stage), 'Invalid item')
    const title = kind === 'chat' ? '' : field(p.title, 180).trim()
    let body = field(p.body ?? '', 50000, kind === 'chat'),
      data = null
    if (kind === 'file') {
      data = Buffer.from(field(p.data, 7000000, false), 'base64')
      check(data.length <= 5242880, 'Maximum 5 MB')
      body = data.length + ' bytes'
    }
    const { priority = 'Normal', assignee = '', due = '' } = kind === 'task' ? p : {}
    check(
      ['Low', 'Normal', 'High'].includes(priority) && typeof assignee === 'string',
      'Invalid task details.'
    )
    check(
      typeof due === 'string' &&
        (!due ||
          (/^\d{4}-\d\d-\d\d$/.test(due) &&
            Number.isFinite(Date.parse(due)) &&
            new Date(due).toISOString().startsWith(due))),
      'Invalid date.'
    )
    const channel = kind === 'chat' ? (p.channel ?? 'general') : 'general'
    store.save(
      space,
      user,
      {
        kind,
        title,
        body,
        stage,
        data,
        priority,
        assignee,
        due,
        channel,
        checklist: p.checklist,
        source: p.source,
        files: p.files
      },
      old
    )
    announce(space)
    send(true)
  } catch (e) {
    send({ error: e.status ? e.message : 'Could not process request.' }, e.status || 400)
  }
})
const live = liveDocuments(server, db, store, sessions, broadcast)
server.on('error', (error) => {
  console.error(
    error.code === 'EADDRINUSE'
      ? 'This port is already in use. Check whether Nexus is already running.'
      : error.message
  )
  process.exitCode = 1
})
server.listen(Number(process.env.PORT || 3210), '127.0.0.1', () => {
  const url = 'http://127.0.0.1:' + server.address().port
  console.log('Nexus running at ' + url)
  if (process.env.NEXUS_OPEN === '1' && process.platform === 'win32' && process.env.PORT !== '0') {
    const browser = spawn('explorer.exe', [url], { windowsHide: true, stdio: 'ignore' })
    browser.on('error', () => console.log('Open the local address above in your browser.'))
    browser.unref()
  }
})
