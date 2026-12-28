import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync, readdirSync } from 'node:fs'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { resolve, join } from 'node:path'
import assert from 'node:assert/strict'
import { scryptSync } from 'node:crypto'

const folder = resolve(mkdtempSync('.test-migrate-'))
const script = resolve('scripts/backup.mjs')
const env = { ...process.env, PORT: '0', NEXUS_DIR: folder, NEXUS_BACKUPS: folder }
let proc
try {
  const db = new DatabaseSync(join(folder, 'workspace.db'))
  db.exec(`
  CREATE TABLE users(name TEXT PRIMARY KEY,salt TEXT,hash BLOB);
  CREATE TABLE items(id INTEGER PRIMARY KEY AUTOINCREMENT,kind TEXT,title TEXT,body TEXT,stage INTEGER,author TEXT,updated INTEGER,version INTEGER DEFAULT 1,data BLOB);
  INSERT INTO items VALUES(1,'doc','Earlier document','Text from version one',0,'alex',12345,7,NULL);
  INSERT INTO items VALUES(2,'file','notes.txt','4 bytes',0,'alex',12345,1,X'54657374');
  PRAGMA user_version=1;
 `)
  db.prepare("INSERT INTO users VALUES('alex','salt',?)").run(scryptSync('password1', 'salt', 64))
  db.close()
  proc = spawn(process.execPath, ['server/server.mjs'], { env })
  const url = (await once(proc.stdout, 'data'))[0].toString().trim().split(' ').pop()
  const login = await fetch(url + '/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'alex', password: 'password1' })
  })
  const cookie = login.headers.get('set-cookie').split(';')[0]
  const state = await (await fetch(url + '/state', { headers: { cookie } })).json()
  assert.deepEqual(state.members, ['alex'])
  assert.equal(state.items[1].version, 7)
  assert.equal(state.items[1].body, 'Text from version one')
  assert.equal(await (await fetch(url + '/file/2', { headers: { cookie } })).text(), 'Test')
  execFileSync(process.execPath, [script, 'backup'], { cwd: folder, env })
  const file = readdirSync(folder).find((name) => name.startsWith('nexus-'))
  execFileSync(process.execPath, [script, 'restore', file], { cwd: folder, env })
  const restored = readdirSync(folder).find((name) => name.startsWith('.restore-'))
  const copy = new DatabaseSync(join(folder, restored, 'workspace.db'), { readOnly: true })
  assert.equal(copy.prepare('SELECT version FROM items WHERE id=1').get().version, 7)
  assert.equal(
    Buffer.from(copy.prepare('SELECT data FROM items WHERE id=2').get().data).toString(),
    'Test'
  )
  assert.equal(copy.prepare('SELECT count(*) AS n FROM members').get().n, 1)
  copy.close()
  console.log('Version-one migration, online backup, restored membership and file bytes passed')
} finally {
  if (proc && proc.exitCode === null) {
    proc.kill()
    await once(proc, 'exit')
  }
  rmSync(folder, { recursive: true })
}
