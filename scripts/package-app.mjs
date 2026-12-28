import { browserFiles } from '../server/assets.mjs'
import { build } from 'esbuild'
import { zipSync, strToU8 } from 'fflate'
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

// Package only explicitly listed assets. Account data, uploads and backups stay out.
const clientFiles = browserFiles.filter((name) => name !== 'writer.bundle.js')
const members = {
  'Start.cmd': readFileSync('Start.cmd'),
  'backup.mjs': readFileSync('scripts/backup.mjs'),
  'QUICKSTART.md': readFileSync('docs/portable.md')
}
for (const file of clientFiles) members['client/' + file] = readFileSync('client/' + file)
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
await bundle('server/server.mjs', 'nexus.cjs', 'node', 'cjs')
await bundle('client/writer.js', 'client/writer.bundle.js', 'browser', 'esm')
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
  ...clientFiles.map((file) => 'client/' + file),
  'client/writer.js',
  ...['server', 'assets', 'accounts', 'live', 'workspace', 'practice'].map(
    (name) => 'server/' + name + '.mjs'
  ),
  ...[
    'api',
    'accessibility',
    'browser',
    'collaboration',
    'migration',
    'restart',
    'soak',
    'volume',
    'package'
  ].map((name) => 'tests/' + name + '.test.mjs'),
  'scripts/package-app.mjs',
  'scripts/backup.mjs',
  'scripts/eslint.config.js',
  'docs/board.png',
  'docs/portable.md',
  'docs/architecture.md',
  'Start.cmd',
  'package.json',
  'package-lock.json',
  '.gitignore',
  'README.md',
  '.github/workflows/verify.yml'
]
const sourceFiles = Object.fromEntries(sources.map((path) => [path, readFileSync(path)]))
writeFileSync('dist/Nexus-source.zip', zipSync({ 'Nexus-source': sourceFiles }, { level: 6 }))
console.log('Created dist/Nexus-source.zip with ' + sources.length + ' files.')
