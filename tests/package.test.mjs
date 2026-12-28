import { unzipSync } from 'fflate'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
const folder = mkdtempSync('.test-package-')
let proc, browser
try {
  const source = unzipSync(readFileSync('dist/Nexus-source.zip'))
  for (const [path, content] of Object.entries(source)) {
    if (path.endsWith('/')) continue
    assert(path.startsWith('Nexus-source/'))
    assert(!path.includes('..') && !path.includes('node_modules') && !path.endsWith('.db'))
    assert.deepEqual(Buffer.from(content), readFileSync(path.slice('Nexus-source/'.length)))
  }
  for (const path of [
    'README.md',
    'client/app.js',
    'server/server.mjs',
    'client/writer.js',
    'package-lock.json',
    'docs/board.png'
  ])
    assert(source['Nexus-source/' + path])
  const files = unzipSync(readFileSync('dist/Nexus-local.zip'))
  mkdirSync(join(folder, 'client'))
  for (const [name, bytes] of Object.entries(files)) {
    if (name === 'Nexus/' || name === 'Nexus/client/') continue
    assert.match(name, /^Nexus\/(?:client\/)?[a-zA-Z][\w.-]+$/)
    assert(!name.endsWith('.db'))
    writeFileSync(join(folder, name.slice(6)), bytes)
  }
  assert(files['Nexus/THIRD-PARTY.txt'])
  proc = spawn(process.execPath, ['nexus.cjs'], {
    cwd: folder,
    env: { ...process.env, PORT: '0', NEXUS_DIR: '.data' },
    stdio: ['ignore', 'pipe', 'inherit']
  })
  const url = await Promise.race([
    once(proc.stdout, 'data').then(([buf]) => buf.toString().trim().split(' ').pop()),
    once(proc, 'exit').then(() => {
      throw Error('Packaged server stopped before startup')
    })
  ])
  browser = await chromium.launch({ channel: 'chrome' })
  const p = await browser.newPage()
  p.setDefaultTimeout(5000)
  await p.goto(url)
  await p.fill('#auth [name=name]', 'tester')
  await p.fill('#auth [name=password]', 'practice123')
  await p.click('#submitAuth')
  p.on('dialog', (d) => d.accept())
  await p.click('#learnButton')
  await p.click('#practice')
  await p.waitForSelector('.card:has-text("Trace your first save")')
  await p.click('[data-view=doc]')
  await p.click('.card:has-text("Lab notebook")')
  await p.click('#live')
  await p.waitForSelector('.cm-content')
  await p.keyboard.insertText('Packaged app test')
  await p.waitForSelector('output:has-text("Saved")')
  await p.click('.exit')
  await p.waitForSelector('.card:has-text("Packaged app test")')
  console.log('Extracted ZIP passed registration, database creation and live edit.')
} finally {
  await browser?.close()
  if (proc && proc.exitCode === null) {
    proc.kill()
    await once(proc, 'exit')
  }
  rmSync(folder, { recursive: true })
}
