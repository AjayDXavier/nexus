import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import assert from 'node:assert/strict'
const folder = mkdtempSync('.test-restart-')
let server, url, browser
async function start() {
  const PORT = url ? new URL(url).port : '0'
  server = spawn(process.execPath, ['server/server.mjs'], {
    env: { ...process.env, PORT, NEXUS_DIR: folder, NEXUS_OPEN: '0' }
  })
  url = (await once(server.stdout, 'data'))[0].toString().trim().split(' ').pop()
}
async function stop() {
  if (server && server.exitCode === null && !server.killed) {
    server.kill()
    await once(server, 'exit')
  }
}
try {
  await start()
  browser = await chromium.launch({ channel: 'chrome' })
  const p = await browser.newPage()
  p.setDefaultTimeout(11000)
  p.on('pageerror', (e) => console.log(e.message))
  await p.goto(url)
  await p.fill('#auth [name=name]', 'alex')
  await p.fill('#auth [name=password]', 'password1')
  await p.click('#submitAuth')
  await p.click('[data-id="1"]')
  await p.fill('#editor textarea', 'Draft during server outage')
  await stop()
  await start()
  await p.click('#editor .primary')
  await p.waitForSelector('#renew[open]')
  await p.fill('#renew input[type=password]', 'password1')
  await p.click('#renew .primary')
  await p.waitForSelector('#item[open]')
  assert.equal(await p.inputValue('#editor textarea'), 'Draft during server outage')
  await p.click('#editor .primary')
  await p.waitForSelector('.card:has-text("Recovered")')
  await p.click('[data-view=doc]')
  await p.click('.card')
  await p.click('#live')
  await p.waitForSelector('.cm-content')
  await p.keyboard.insertText('Keep this paragraph.')
  await p.waitForSelector('#writer output:has-text("Saved")')
  await stop()
  await p.waitForSelector('#rescue')
  const download = p.waitForEvent('download')
  await p.click('#rescue')
  assert.match((await download).suggestedFilename(), /nexus-draft/)
  await start()
  await p.waitForSelector('#renew[open]')
  await p.fill('#renew input[type=password]', 'password1')
  await p.click('#renew .primary')
  await p.waitForSelector('#item[open]')
  assert.match(await p.inputValue('#editor textarea'), /Keep this paragraph/)
  await p.click('#editor .primary')
  await p.waitForSelector('.card:has-text("Recovered")')
  assert.equal(await p.locator('.doc .card').count(), 2)
  console.log('Draft recovery after two server restarts passed')
} finally {
  await browser?.close()
  await stop()
  rmSync(folder, { recursive: true })
}
