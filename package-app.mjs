import { browserFiles } from './assets.mjs'
import { build } from 'esbuild'
import { zipSync, strToU8 } from 'fflate'
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

// Package only explicitly listed assets. Account data, uploads and backups stay out.
const assets = [
  ...browserFiles.filter((name) => name !== 'writer.bundle.js'),
  'Start.cmd',
  'backup.mjs',
  'QUICKSTART.md'
]
const members = Object.fromEntries(assets.map((path) => [path, readFileSync(path)]))
const packages = new Set()
async function bundle(entry, filename, platform, format) {
  const output = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    platform,
    format,
    metafile: true,
    target: platform === 'node' ? 'node24' : 'es2022',
    minify: true,
    legalComments: 'inline'
  })
  members[filename] = output.outputFiles[0].contents
  for (const file of Object.keys(output.metafile.inputs)) {
    const match = file.match(/^(node_modules\/(?:@[^/]+\/)?[^/]+)/)
    if (match) packages.add(match[1])
  }
}
await bundle('server.mjs', 'nexus.cjs', 'node', 'cjs')
await bundle('writer.js', 'writer.bundle.js', 'browser', 'esm')
const notices = []
for (const folder of [...packages].sort()) {
  const pkg = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'))
  const file = readdirSync(folder).find((f) => /^licen[sc]e(?:\..*)?$/i.test(f))
  if (!file) throw Error('License missing for ' + folder)
  notices.push(pkg.name + ' ' + pkg.version + '\n\n' + readFileSync(join(folder, file), 'utf8'))
}
members['THIRD-PARTY.txt'] = strToU8(notices.join('\n\n--------------------\n\n'))
mkdirSync('dist', { recursive: true })
writeFileSync('dist/Nexus-local.zip', zipSync({ Nexus: members }, { level: 6 }))
console.log(
  'Created dist/Nexus-local.zip with ' +
    Object.keys(members).length +
    ' files and ' +
    packages.size +
    ' library notices.'
)

// Keep a second archive for learning and development. Include only reviewed project files.
const sources = [
  ...browserFiles.filter((name) => name !== 'writer.bundle.js'),
  'Start.cmd',
  'writer.js',
  'assets.mjs',
  'server.mjs',
  'workspace.mjs',
  'accounts.mjs',
  'live.mjs',
  'practice.mjs',
  'backup.mjs',
  'package.json',
  'package-lock.json',
  'package-app.mjs',
  'eslint.config.js',
  '.prettierignore',
  '.prettierrc',
  '.gitignore',
  'test.mjs',
  'accessibility.test.mjs',
  'browser.test.mjs',
  'collaboration.test.mjs',
  'migration.test.mjs',
  'restart.test.mjs',
  'soak.test.mjs',
  'volume.test.mjs',
  'package.test.mjs',
  'tour.mjs',
  'guide/board.png',
  'guide/chat.png',
  'guide/learn.png',
  'guide/writing.png',
  'README.md',
  'HOW-IT-WORKS.md',
  'QUICKSTART.md',
  'TOUR.md',
  'VERIFICATION.md',
  '.github/workflows/verify.yml'
]
const sourceFiles = Object.fromEntries(sources.map((path) => [path, readFileSync(path)]))
writeFileSync('dist/Nexus-source.zip', zipSync({ 'Nexus-source': sourceFiles }, { level: 6 }))
console.log('Created dist/Nexus-source.zip with ' + sources.length + ' files.')
