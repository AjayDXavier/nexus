import * as Y from 'yjs'
import { EditorState } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { defaultKeymap } from '@codemirror/commands'
import { markdown } from '@codemirror/lang-markdown'
import { yCollab, yUndoManagerKeymap } from 'y-codemirror.next'
import { marked } from 'marked'
import DOMPurify from 'dompurify'

export function markdownPreview(raw) {
  return DOMPurify.sanitize(marked.parse(raw), {
    ALLOWED_TAGS: [
      'p',
      'strong',
      'em',
      'del',
      'pre',
      'code',
      'h1',
      'h2',
      'h3',
      'h4',
      'h5',
      'h6',
      'ul',
      'ol',
      'li',
      'blockquote',
      'hr',
      'br',
      'table',
      'thead',
      'tbody',
      'tr',
      'th',
      'td'
    ],
    ALLOWED_ATTR: []
  })
}

const modal = document.querySelector('#writer')
const find = (s) => modal.querySelector(s)
export function writeLive(item, space, finish) {
  const report = (detail) => document.dispatchEvent(new CustomEvent('nexus:live', { detail }))
  const socket = new WebSocket('ws://' + location.host + '/live?space=' + space + '&id=' + item.id)
  socket.binaryType = 'arraybuffer'
  const doc = new Y.Doc(),
    text = doc.getText('body')
  let editor,
    pending = 0,
    offline = false
  const status = find('output'),
    preview = find('.preview'),
    parent = find('.writing')
  const toggle = find('.toggle')
  const toolbar = find('#formatting')
  toolbar.hidden = false
  const rescue = find('#rescue')
  rescue.hidden = true
  modal.readDraft = () => (editor ? { kind: 'doc', title: item.title, body: text.toString() } : null)
  rescue.onclick = () => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([text.toString()], { type: 'text/plain;charset=utf-8' }))
    link.download = 'nexus-draft-' + item.id + '.md'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 5000)
  }
  toolbar.onclick = (e) => {
    const command = e.target.closest('button')?.dataset.format
    if (!editor || !command || offline) return
    const range = editor.state.selection.main
    const selected = editor.state.sliceDoc(range.from, range.to)
    const markers = { bold: '**', italic: '*', code: '`', heading: '## ', list: '- ' }
    const prefix = markers[command]
    const suffix = ['heading', 'list'].includes(command) ? '' : prefix
    const value = selected || 'text'
    const start = range.from + prefix.length
    editor.dispatch({
      changes: { from: range.from, to: range.to, insert: prefix + value + suffix },
      selection: { anchor: start, head: start + value.length }
    })
    editor.focus()
  }
  const renderPreview = () => {
    const count = text.toString().match(/\S+/g)?.length || 0
    find('#liveWords').textContent = count + ' words'
    if (preview.hidden) return
    preview.innerHTML = markdownPreview(text.toString())
  }
  find('h2').textContent = item.title
  status.textContent = 'Connecting…'
  find('.participants').textContent = ''
  preview.hidden = true
  parent.hidden = false
  toggle.textContent = 'Preview'
  toggle.onclick = () => {
    preview.hidden = !preview.hidden
    parent.hidden = !preview.hidden
    toolbar.hidden = !preview.hidden
    toggle.textContent = preview.hidden ? 'Preview' : 'Write'
    renderPreview()
    if (preview.hidden) editor?.focus()
  }
  const danger = (e) => {
    if (pending) {
      e.preventDefault()
      e.returnValue = ''
    }
  }
  window.addEventListener('beforeunload', danger)
  modal.oncancel = (e) => {
    if (pending && !confirm('Some changes are unsaved. Leave anyway?')) e.preventDefault()
  }
  find('.exit').onclick = () => modal.requestClose()
  modal.onclose = () => {
    window.removeEventListener('beforeunload', danger)
    socket.onmessage = null
    socket.onclose = null
    socket.close()
    modal.readDraft = null
    rescue.onclick = null
    editor?.destroy()
    doc.destroy()
    preview.replaceChildren()
    finish()
  }
  modal.showModal()
  doc.on('update', (bytes, origin) => {
    renderPreview()
    if (origin === socket) return
    pending++
    if (socket.readyState === WebSocket.OPEN) {
      status.textContent = 'Saving…'
      socket.send(bytes)
      report('sent')
    } else status.textContent = 'Offline · copy your work before leaving'
  })
  socket.onmessage = (e) => {
    if (typeof e.data === 'string') {
      const data = JSON.parse(e.data)
      if (data.users)
        find('.participants').textContent = data.users.map((name) => '@' + name).join('  ·  ')
      if (data.saved) {
        report('saved')
        pending--
        if (!pending) status.textContent = 'Saved'
      }
      return
    }
    report(editor ? 'received' : 'opened')
    Y.applyUpdate(doc, new Uint8Array(e.data), socket)
    if (editor) return
    editor = new EditorView({
      parent,
      state: EditorState.create({
        doc: text.toString(),
        extensions: [
          markdown(),
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({ 'aria-label': 'Live document' }),
          EditorState.changeFilter.of((tr) => !offline && tr.newDoc.length <= 50000),
          keymap.of([...yUndoManagerKeymap, ...defaultKeymap]),
          yCollab(text, null)
        ]
      })
    })
    status.textContent = 'Saved'
    editor.focus()
  }
  socket.onclose = (e) => {
    offline = true
    if (e.code === 4001) {
      modal.close()
      return
    }
    rescue.hidden = !editor
    status.textContent = editor
      ? 'Disconnected · download a copy before leaving'
      : 'Could not connect. Close and reopen the document.'
    find('.participants').textContent = ''
  }
}
