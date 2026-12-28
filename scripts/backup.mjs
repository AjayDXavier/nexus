import { DatabaseSync, backup } from 'node:sqlite'
import { mkdirSync, existsSync } from 'node:fs'
import { resolve, join } from 'node:path'

const directory = resolve(process.env.NEXUS_DIR || '.data')
const backups = resolve(process.env.NEXUS_BACKUPS || '.backups')
const mode = process.argv[2] || 'backup'
const stamp = new Date().toISOString().replace(/[:.]/g, '-')
function verify(db) {
  const result = db.prepare('PRAGMA integrity_check').all()
  if (result.length !== 1 || result[0].integrity_check !== 'ok')
    throw Error('Database failed its integrity check.')
  if (db.prepare('PRAGMA foreign_key_check').get()) throw Error('Database has missing references.')
  const count = db
    .prepare("SELECT count(*) AS n FROM sqlite_master WHERE type='table' AND name IN ('users','items')")
    .get()
  if (count.n !== 2) throw Error('Expected a Nexus database.')
}
async function copy(source, destination) {
  if (!existsSync(source)) throw Error('Missing database. Start Nexus first or check the backup path.')
  if (existsSync(destination)) throw Error('Destination already exists. No files changed.')
  const original = new DatabaseSync(source, { readOnly: true })
  try {
    await backup(original, destination)
  } finally {
    original.close()
  }
  const saved = new DatabaseSync(destination, { readOnly: true })
  try {
    verify(saved)
  } finally {
    saved.close()
  }
}
try {
  if (mode === 'backup') {
    mkdirSync(backups, { recursive: true })
    const name = join(backups, 'nexus-' + stamp + '.db')
    await copy(join(directory, 'workspace.db'), name)
    console.log('Verified backup saved to ' + name)
  } else if (mode === 'restore' && process.argv[3]) {
    // Always restore to a fresh directory. Never replace the running database.
    const folder = resolve('.restore-' + stamp)
    mkdirSync(folder)
    await copy(resolve(process.argv[3]), join(folder, 'workspace.db'))
    console.log('Restored copy in ' + folder)
    console.log('To inspect it in PowerShell, run the following from this directory.')
    console.log(
      "$env:NEXUS_DIR='.restore-" +
        stamp +
        "'; $env:PORT='3211'; node " +
        (existsSync('nexus.cjs') ? 'nexus.cjs' : 'server/server.mjs')
    )
  } else throw Error('Choose backup or restore <backup-file>.')
} catch (e) {
  console.error(e.message)
  process.exitCode = 1
}
