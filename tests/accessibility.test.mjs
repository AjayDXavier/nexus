import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import assert from 'node:assert/strict'
const folder = mkdtempSync('.test-access-')
const proc = spawn(process.execPath, ['server/server.mjs'], {
  env: { ...process.env, NEXUS_DIR: folder, PORT: '0' }
})
const url = (await once(proc.stdout, 'data'))[0].toString().trim().split(' ').pop()
let browser
const violations = []
try {
  browser = await chromium.launch({ channel: 'chrome' })
  const page = await browser.newPage()
  page.setDefaultTimeout(5000)
  await page.addInitScript({ path: 'node_modules/axe-core/axe.min.js' })
  await page.goto(url)
  const check = async (name) => {
    const found = await page.evaluate(async () => {
      const audit = await window.axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }
      })
      return audit.violations.map((v) => [
        v.id,
        v.nodes.slice(0, 3).map((n) => n.target.join(' ')),
        v.nodes[0].failureSummary
      ])
    })
    if (found.length) violations.push([name, found])
  }
  await page.waitForSelector('#gate')
  await check('register')
  await page.fill('#auth [name=name]', 'alex')
  await page.fill('#auth [name=password]', 'practice123')
  await page.click('#submitAuth')
  await page.waitForSelector('.card')
  await check('board')
  for (const layout of ['calendar', 'agenda', 'board']) {
    await page.click('[data-layout=' + layout + ']')
    await check(layout)
  }
  await page.click('#add')
  await check('task editor')
  await page.click('#close')
  await page.click('#learnButton')
  await check('lessons')
  page.once('dialog', (d) => d.accept())
  await page.click('#practice')
  await page.waitForSelector('.card:has-text("Trace your first save")')
  await check('practice')
  await page.click('[data-layout=calendar]')
  await check('calendar with tasks')
  await page.click('[data-layout=board]')
  await page.click('#learnButton')
  for (const view of ['doc', 'chat', 'file', 'activity', 'people', 'task']) {
    await page.click('[data-view=' + view + ']')
    await check(view)
  }
  for (const button of ['find', 'inbox', 'create', 'personal', 'user']) {
    await page.click('#' + button)
    await check(button)
    await page.keyboard.press('Escape')
  }
  await page.click('#user')
  await page.selectOption('#theme', 'dark')
  await page.click('#accountClose')
  await check('dark board')
  for (const width of [320, 390, 768, 1024, 1366]) {
    await page.setViewportSize({ width, height: 800 })
    await page.click('[data-view=task]')
    for (const layout of ['calendar', 'agenda', 'board']) {
      await page.click('[data-layout=' + layout + ']')
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      if (overflow > 1) violations.push([width, layout, overflow])
    }
    for (const name of ['task', 'doc', 'chat', 'file', 'activity', 'people']) {
      await page.click('[data-view=' + name + ']')
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      if (overflow > 1) violations.push([width, name, overflow])
    }
  }
  if (violations.length) console.log(JSON.stringify(violations, null, 1))
  assert.equal(violations.length, 0)
  console.log('Automated accessibility checks and 45 viewport checks passed')
} finally {
  await browser?.close()
  proc.kill()
  await once(proc, 'exit')
  rmSync(folder, { recursive: true })
}
