const $ = (selector) => document.querySelector(selector)
const modal = $('#fileView')
const fileInput = $('#upload')
const textExtensions = [
  'txt',
  'md',
  'json',
  'csv',
  'tsv',
  'log',
  'js',
  'mjs',
  'css',
  'py',
  'html',
  'ts',
  'xml',
  'yaml',
  'yml'
]
const images = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif'
}
const extension = (name) => name.split('.').pop().toLowerCase()
const typeOf = (name) => {
  const ext = extension(name)
  if (textExtensions.includes(ext)) return 'Text'
  if (Object.hasOwn(images, ext)) return 'Image'
  return 'Other'
}
const human = (bytes) =>
  bytes >= 1048576
    ? (bytes / 1048576).toFixed(1) + ' MB'
    : bytes >= 1024
      ? (bytes / 1024).toFixed(1) + ' KB'
      : bytes + ' bytes'
let previewURL, lastRequest
function clear() {
  lastRequest?.abort()
  if (previewURL) URL.revokeObjectURL(previewURL)
  previewURL = null
  $('#fileContent').replaceChildren()
}
modal.onclose = clear
$('#fileView button').onclick = () => modal.close()

export function fileCards(list, user, space, escape) {
  const filter = $('#fileType').value
  const order = $('#fileOrder').value
  const rows = list.filter((item) => !filter || filter === typeOf(item.title))
  if (order === 'name') rows.sort((a, b) => a.title.localeCompare(b.title))
  if (order === 'size') rows.sort((a, b) => parseInt(b.body) - parseInt(a.body))
  const total = rows.reduce((sum, item) => sum + parseInt(item.body), 0)
  $('#fileCount').textContent =
    rows.length + ' ' + (rows.length === 1 ? 'file' : 'files') + ' · ' + human(total)
  return (
    rows
      .map((item) => {
        const type = typeOf(item.title)
        const preview = type !== 'Other' ? '<button data-preview="' + item.id + '">Preview</button>' : ''
        const del =
          item.author === user ? '<button class="del" data-delete="' + item.id + '">Delete</button>' : ''
        return `<article data-ref="${item.id}">${del}<small>${type.toUpperCase()} · ${human(parseInt(item.body))}</small>
  <strong>${escape(item.title)}</strong><b>@${item.author}</b> <time>${new Date(item.updated).toLocaleDateString()}</time>
  <div><a href="/file/${item.id}?space=${space}" download>Download</a>${preview}</div></article>`
      })
      .join('') || '<p>No matching files.</p>'
  )
}
export async function previewFile(item, space) {
  clear()
  const controller = new AbortController()
  lastRequest = controller
  const filename = item.title
  const href = '/file/' + item.id + '?space=' + space
  $('#fileView h2').textContent = filename
  $('#fileView a').href = href
  const target = $('#fileContent')
  target.textContent = 'Loading…'
  modal.showModal()
  try {
    const response = await fetch(href, { signal: controller.signal })
    if (!response.ok) throw Error('File is no longer available.')
    const bytes = await response.arrayBuffer()
    if (controller.signal.aborted) return
    const kind = typeOf(filename)
    if (kind === 'Image') {
      previewURL = URL.createObjectURL(new Blob([bytes], { type: images[extension(filename)] }))
      const img = new Image()
      img.alt = filename
      img.onerror = () => {
        if (!controller.signal.aborted) target.textContent = 'Could not display this image.'
      }
      img.src = previewURL
      target.replaceChildren(img)
    } else if (kind === 'Text') {
      const pre = document.createElement('pre')
      pre.textContent = new TextDecoder().decode(bytes.slice(0, 100000))
      target.replaceChildren(pre)
      if (bytes.byteLength > 100000) target.prepend('Preview limited to the first 100 KB.')
    }
  } catch (e) {
    if (!controller.signal.aborted) target.textContent = e.message
  }
}
function read(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result.split(',')[1])
    reader.onerror = () => reject(Error('Could not read ' + file.name))
    reader.readAsDataURL(file)
  })
}
export function setupUpload({ context, send, notify }) {
  const zone = $('#drop')
  let busy = false
  async function upload(files) {
    if (!files.length) return
    if (busy) return notify('Wait for the current upload to finish.')
    if (files.length > 20) return notify('Select up to 20 files at a time.')
    const { space, user } = context()
    const same = () => context().space === space && context().user === user
    const output = $('#uploadStatus')
    busy = true
    const failed = []
    try {
      for (const [index, file] of files.entries()) {
        if (!same()) return
        output.textContent = 'Uploading ' + (index + 1) + ' of ' + files.length + ' · ' + file.name
        try {
          if (file.size > 5242880) throw Error('exceeds 5 MB')
          const data = await read(file)
          if (!same()) return
          await send({ kind: 'file', space, title: file.name, data })
        } catch (e) {
          failed.push(file.name + ' · ' + e.message)
        }
      }
    } finally {
      busy = false
      if (same()) output.textContent = failed.length ? failed.join(' / ') : 'Upload complete'
    }
  }
  fileInput.onchange = () => {
    const files = Array.from(fileInput.files)
    fileInput.value = ''
    upload(files)
  }
  zone.onclick = () => fileInput.click()
  zone.ondragover = (e) => {
    e.preventDefault()
    zone.classList.add('over')
  }
  zone.ondragleave = () => zone.classList.remove('over')
  zone.ondrop = (e) => {
    e.preventDefault()
    zone.classList.remove('over')
    upload(Array.from(e.dataTransfer.files))
  }
}
