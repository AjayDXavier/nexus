// The server and ZIP builder share this allowlist. Never expose arbitrary paths.
export const browserFiles = [
  'index.html',
  'style.css',
  'mark.svg',
  'app.js',
  'calendar.js',
  'account.js',
  'lookup.js',
  'files.js',
  'icons.js',
  'personal.js',
  'documents.js',
  'learn.js',
  'writer.bundle.js'
]
const types = { html: 'text/html', css: 'text/css', svg: 'image/svg+xml', js: 'text/javascript' }
export const assets = Object.fromEntries(
  browserFiles.map((file) => [file === 'index.html' ? '/' : '/' + file, types[file.split('.').at(-1)]])
)
