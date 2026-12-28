import { calendarAction, monthHTML, downloadCalendar } from './calendar.js'
import { documentTools } from './documents.js'
import { setupAccount } from './account.js'
import { setupLookup } from './lookup.js'
import { personalView } from './personal.js'
import { icon } from './icons.js'
import { setupUpload, fileCards, previewFile } from './files.js'
import { trace, resetLessons } from './learn.js'
for (const id of ['personal', 'find', 'inbox', 'learnButton'])
  document.getElementById(id).insertAdjacentHTML('afterbegin', icon(id))
const viewId = crypto.randomUUID()
const $ = (s) => document.querySelector(s)
const views = {
  task: ['Board', 'Task board', 'New task'],
  doc: ['Docs', 'Documents', 'New document'],
  chat: ['Chat', 'Team chat', 'New channel'],
  file: ['Files', 'Shared files', 'Upload file'],
  activity: ['Activity', 'Recent activity', ''],
  people: ['People', 'Workspace members', 'Add member']
}
const stages = ['To do', 'In progress', 'Done']
const content = $('#content'),
  dialog = $('#item'),
  form = $('#editor'),
  search = $('#search')
let view = 'task',
  items = [],
  user = '',
  current,
  last = '',
  request = 0,
  timer
const escapeHTML = (s) =>
  String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
let trash = [],
  showTrash = false
let viewers = [],
  online = [],
  reactions = [],
  positions = [],
  replyTo = null,
  readTimer
const chatDrafts = new Map()
const batchSize = 80
let visibleMessages = batchSize
let channels = ['general'],
  channel = 'general',
  notices = [],
  comments = []
const lookup = $('#lookup')
let layout = 'board',
  source = null
let initialDraft = '',
  practice = null
let link = location.hash.match(/^#space\/(\d+)\/item\/(\d+)$/)
let space = Number(link?.[1]) || 1,
  group = {},
  members = [],
  activity = [],
  stream,
  connectedSpace
const team = $('#team'),
  filter = $('#filter')
let recovery = null,
  retry
const renew = $('#renew')
const credentials = $('#renewForm')
function suspendDraft() {
  if (renew.open) return true
  const data = dirty() ? draft() : $('#writer').open ? $('#writer').readDraft?.() : null
  if (!data) return false
  recovery = { data, space, user }
  stream?.close()
  stream = null
  request++
  $('#shell').hidden = true
  document.querySelectorAll('dialog[open]').forEach((d) => d.close())
  credentials.reset()
  credentials.elements.name.value = user
  renew.showModal()
  credentials.elements.password.focus()
  return true
}
function recover() {
  const pending = recovery
  recovery = null
  if (user !== pending.user || space !== pending.space || group.role === 'viewer') {
    error('The workspace or your access changed. Cannot recover this draft.')
    return
  }
  const data = pending.data
  navigate(data.kind)
  if (!items.some((i) => i.id === data.source)) data.source = null
  if (!members.includes(data.assignee) || viewers.includes(data.assignee)) data.assignee = ''
  edit(
    { checklist: [], files: [], ...data, title: ('Recovered · ' + data.title).slice(0, 180) },
    0,
    null,
    true
  )
}
credentials.onsubmit = async (e) => {
  e.preventDefault()
  const submit = credentials.querySelector('.primary')
  submit.disabled = true
  try {
    if (await api('login', { name: recovery.user, password: credentials.elements.password.value })) {
      credentials.reset()
      renew.close()
      last = ''
      await refresh()
    }
  } catch (e) {
    error(e.message)
  } finally {
    submit.disabled = false
  }
}
$('#abandon').onclick = () => {
  if (confirm('Discard this draft and return to sign-in?')) {
    recovery = null
    renew.close()
    endSession()
  }
}
renew.oncancel = (e) => e.preventDefault()
function error(message) {
  const box = $('#error')
  ;($('dialog[open]') || document.body).append(box)
  box.textContent = message
  box.hidden = false
  clearTimeout(timer)
  timer = setTimeout(() => (box.hidden = true), 5500)
}
async function api(path, p) {
  const start = performance.now()
  const r = await fetch(
    '/' + path,
    p
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Nexus-View': viewId },
          body: JSON.stringify(p)
        }
      : {}
  )
  trace(p ? 'POST' : 'GET', path, r.status, Math.round(performance.now() - start), {
    server: Number(r.headers.get('Server-Timing')?.split('dur=')[1]),
    bytes: Number(r.headers.get('Content-Length')),
    jsonBytes: Number(r.headers.get('X-JSON-Bytes'))
  })
  if (r.status === 401) {
    resetLessons()
    $('#account').close()
    if (user) {
      if (suspendDraft()) return
      endSession()
      return
    }
    stream?.close()
    stream = null
    space = Number(link?.[1]) || 1
    team.close()
    lookup.close()
    $('#writer').close()
    dialog.close()
    $('#gate').hidden = false
    $('#shell').hidden = true
    items = []
    user = ''
    last = ''
    content.replaceChildren()
    return
  }
  const result = await r.json()
  if (!r.ok) throw Object.assign(Error(result.error), { status: r.status })
  return result
}
function endSession() {
  stream?.close()
  stream = null
  document.querySelectorAll('dialog[open]').forEach((d) => d.close())
  $('#shell').hidden = true
  location.reload()
}
async function refresh() {
  if (renew.open) return
  clearTimeout(retry)
  const id = ++request
  try {
    const data = await api('state?space=' + space)
    if (!data || id !== request) return
    if (user && user !== data.user) return endSession()
    trash = data.trash
    reactions = data.reactions
    positions = data.positions
    channels = data.channels
    comments = data.comments
    notices = data.notices
    if (group.role && group.role !== data.group.role) {
      dialog.close()
      team.close()
      $('#writer').close()
      reply(null)
    }
    refreshPersonal()
    group = data.group
    practice = data.lab
    $('#practice').textContent = practice ? 'Open practice space' : 'Create practice space'
    $('#practice').hidden = practice === space
    members = data.members
    activity = data.activity
    viewers = data.viewers
    $('#shell').classList.toggle('readOnly', group.role === 'viewer')
    $('#spaceName').title = group.role === 'viewer' ? 'Read-only access' : ''
    $('#spaces').replaceChildren(
      ...data.spaces.map((s) => new Option(s.name, s.id, false, s.id === space))
    )
    $('#spaceName').textContent = group.name
    document.title = 'Nexus · ' + group.name
    if (!stream || connectedSpace !== space) connect()
    $('#gate').hidden = true
    $('#shell').hidden = false
    user = data.user
    $('#user').innerHTML = avatar(user) + '<span>@' + user + '</span>' + icon('settings')
    const snapshot = JSON.stringify(data)
    if (last !== snapshot) {
      const attached = new Map()
      for (const { task, file } of data.attachments) {
        if (!attached.has(task)) attached.set(task, [])
        attached.get(task).push(file)
      }
      items = data.items.map((i) => ({ ...i, files: attached.get(i.id) || [] }))
      last = snapshot
      render()
    }
    if (recovery) recover()
    if (link) {
      const item = items.find((i) => i.id === Number(link[2]))
      link = null
      history.replaceState(null, '', location.pathname)
      if (item) openItem(item)
      else error('This item is no longer available.')
    }
  } catch (e) {
    if (id !== request) return
    if (e.status === 403 && space !== 1) {
      link = null
      history.replaceState(null, '', location.pathname)
      switchSpace(1)
      error('Workspace unavailable. Returned to Studio.')
      return
    }
    $('#sync').textContent = 'Offline'
    if (e instanceof TypeError && e.message.includes('fetch')) {
      error('Waiting for Nexus. Keep this tab open and restart the local server.')
      retry = setTimeout(refresh, 4000)
    } else error(e.message)
  }
}
async function change(path, p, done) {
  const origin = space
  try {
    const result = await api(path, { ...p, space })
    if (result && origin === space) {
      done?.(result)
      await refresh()
    }
  } catch (e) {
    error(e.message)
  }
}
function connect() {
  stream?.close()
  connectedSpace = space
  stream = new EventSource('/events?space=' + space + '&view=' + viewId)
  stream.addEventListener('presence', (e) => {
    if (e.target !== stream) return
    online = JSON.parse(e.data)
    $('#online').textContent = online.length + ' online'
    $('#online').title = online.map((name) => '@' + name).join(', ')
    if (view === 'people') render()
  })
  stream.onmessage = (e) => {
    if (e.target !== stream) return
    trace('SSE', 'events', e.data)
    if (e.data === 'logout') return endSession()
    $('#sync').textContent = '●  Live'
    refresh()
  }
  stream.onerror = (e) => {
    if (e.target !== stream) return
    online = []
    $('#online').textContent = ''
    $('#sync').textContent = 'Reconnecting…'
    if (stream.readyState === EventSource.CLOSED) {
      stream = null
      setTimeout(refresh, 2000)
    }
  }
}
$('#practice').onclick = () => {
  if (practice) {
    switchSpace(practice)
    return
  }
  if (
    confirm(
      'Create Nexus Lab? This adds seven practice tasks and a notebook to a new private workspace.'
    )
  ) {
    change('create-space', { name: 'Nexus Lab', practice: true }, (result) => switchSpace(result.id))
  }
}
function switchSpace(id) {
  stream?.close()
  stream = null
  space = id
  layout = 'board'
  last = ''
  items = []
  members = []
  activity = []
  group = {}
  clearTimeout(readTimer)
  $('#fileView').close()
  $('#uploadStatus').textContent = ''
  chatDrafts.clear()
  visibleMessages = batchSize
  trash = []
  showTrash = false
  online = []
  reactions = []
  positions = []
  reply(null)
  $('#online').textContent = ''
  channels = ['general']
  channel = 'general'
  notices = []
  comments = []
  dialog.close()
  team.close()
  lookup.close()
  $('#writer').close()
  $('#message').reset()
  filter.value = ''
  navigate('task')
  refresh()
}
$('#spaces').onchange = (e) => switchSpace(Number(e.target.value))
function manage(create, chat = false) {
  const f = $('#membership')
  f.reset()
  $('#role').hidden = create || chat
  f.dataset.mode = create ? 'create-space' : 'invite'
  $('#team h2').textContent = create ? 'Create workspace' : 'Add a member'
  $('#team p').textContent = create
    ? 'Only people you add can open this workspace.'
    : 'Enter the username of someone registered in Studio. They will immediately have access.'
  $('#team label span').textContent = create ? 'Workspace name' : 'Username'
  $('#team .primary').textContent = create ? 'Create workspace' : 'Add member'
  if (chat) {
    f.dataset.mode = 'channel'
    $('#team h2').textContent = 'New channel'
    $('#team p').textContent = 'Everyone in this workspace can read and post here.'
    $('#team label span').textContent = 'Channel name'
    $('#team .primary').textContent = 'Create channel'
  }
  team.showModal()
}
$('#create').onclick = () => manage(true)
$('#team button[type=button]').onclick = () => team.close()
$('#membership').onsubmit = (e) => {
  e.preventDefault()
  const f = e.target,
    create = f.dataset.mode === 'create-space',
    name = f.elements.name.value.trim()
  change(
    f.dataset.mode,
    {
      name: create || f.dataset.mode === 'rename' ? name : name.toLowerCase(),
      role: f.elements.role.value
    },
    (result) => {
      team.close()
      if (create) switchSpace(result.id)
      if (f.dataset.mode === 'channel') setChannel(name.toLowerCase())
    }
  )
}
const docs = documentTools(error)
setupAccount(change, () => ({ user, space, group, members, channels, items, comments }))
const { openLookup, renderLookup } = setupLookup({
  context: () => ({ items, comments, notices, group }),
  openItem,
  change,
  escapeHTML,
  views
})
function navigate(k) {
  view = k
  showTrash = false
  search.value = ''
  const [label, title, action] = views[k]
  $('#crumb').textContent = label
  $('#heading').textContent = title
  $('#add').hidden = !action
  $('#add').textContent = '+  ' + action
  $('#message').hidden = k !== 'chat'
  search.placeholder = 'Search ' + label.toLowerCase() + '…'
  $('nav').innerHTML = Object.entries(views)
    .map(
      ([key, [name]]) =>
        '<button data-view="' +
        key +
        '" class="' +
        (key === k ? 'active' : '') +
        '" aria-current="' +
        (key === k ? 'page' : 'false') +
        '">' +
        icon(key) +
        name +
        '</button>'
    )
    .join('')
  render(true)
}
$('#online').onclick = () => navigate('people')
$('nav').onclick = (e) => {
  const b = e.target.closest('button')
  if (b) navigate(b.dataset.view)
}
search.oninput = filter.onchange = () => {
  visibleMessages = batchSize
  render(true)
}
function setChannel(name) {
  const input = $('#message input')
  chatDrafts.set(channel, { text: input.value, parent: replyTo?.id })
  channel = name
  const saved = chatDrafts.get(name)
  input.value = saved?.text || ''
  reply(items.find((i) => i.id === saved?.parent))
  visibleMessages = batchSize
  search.value = ''
  render(true)
}
$('#channels').onchange = (e) => setChannel(e.target.value)
$('#trash').onclick = () => {
  showTrash = !showTrash
  search.value = ''
  render()
}
$('#layouts').onclick = (e) => {
  if (!e.target.dataset.layout) return
  layout = e.target.dataset.layout
  render(true)
}
function reply(item) {
  replyTo = item
  $('#reply').hidden = !item || view !== 'chat'
  $('#reply span').textContent = item
    ? 'Replying to @' + item.author + ' · ' + item.body.slice(0, 90)
    : ''
  if (item) $('#message input').focus()
}
$('#reply button').onclick = () => reply(null)
function jump(id) {
  if (view === 'chat' && !$('[data-ref="' + id + '"]')) {
    const offset = items
      .filter((i) => i.kind === 'chat' && i.channel === channel)
      .findIndex((i) => i.id === Number(id))
    if (offset >= 0) {
      visibleMessages = offset + batchSize
      render()
    }
  }
  const target = $('[data-ref="' + id + '"]')
  target?.scrollIntoView({ block: 'center' })
  target?.animate([{ background: '#d1c5ff' }, { background: 'transparent' }], 1600)
}
function avatar(name) {
  const color = ['violet', 'blue', 'rose', 'mint', 'clay'][name.charCodeAt(0) % 5]
  return '<span aria-hidden="true" class="avatar ' + color + '">' + name[0].toUpperCase() + '</span>'
}
function messageHTML(item, meta, del, index, emojiIndex) {
  const original = item.source && index.get(item.source)
  const quote = original
    ? `<button class="quote" data-jump="${original.id}">@${original.author} · ${escapeHTML(original.body.slice(0, 120))}</button>`
    : ''
  const row = emojiIndex.get(item.id) || []
  const emojis = ['👍', '❤️', '🎉', '👀']
    .map((emoji) => {
      const people = row.filter((r) => r.emoji === emoji).map((r) => r.name)
      return `<button aria-label="React ${emoji}" aria-pressed="${people.includes(user)}" title="${people.join(', ')}" data-emoji="${emoji}" data-msg="${item.id}">${emoji} ${people.length || ''}</button>`
    })
    .join('')
  return `<article data-ref="${item.id}">${del}${avatar(item.author)}${meta}${quote}<div>${escapeHTML(item.body)}</div>
  <div class="actions">${emojis}<button data-reply="${item.id}">Reply</button><button data-convert="${item.id}">Create task</button></div></article>`
}
function channelCounts() {
  const last = new Map(positions.map((p) => [p.channel, p.last]))
  const counts = new Map()
  for (const i of items)
    if (i.kind === 'chat' && i.author !== user && i.id > (last.get(i.channel) || 0)) {
      counts.set(i.channel, (counts.get(i.channel) || 0) + 1)
    }
  $('#channels').replaceChildren(
    ...channels.map(
      (c) =>
        new Option('#' + c + (counts.has(c) ? ' (' + counts.get(c) + ')' : ''), c, false, c === channel)
    )
  )
  const total = [...counts.values()].reduce((a, b) => a + b, 0)
  const tab = $('[data-view=chat]')
  tab.querySelector('em')?.remove()
  if (total) {
    const badge = document.createElement('em')
    badge.textContent = total
    tab.append(badge)
  }
}
function markVisible() {
  clearTimeout(readTimer)
  if (
    view !== 'chat' ||
    document.hidden ||
    search.value ||
    content.scrollHeight - content.scrollTop - content.clientHeight > 65
  )
    return
  const latest = items.find((i) => i.kind === 'chat' && i.channel === channel)
  if (!latest || latest.id <= (positions.find((p) => p.channel === channel)?.last || 0)) return
  const target = space
  readTimer = setTimeout(() => {
    if (
      view === 'chat' &&
      !document.hidden &&
      target === space &&
      latest.channel === channel &&
      !search.value
    )
      change('position', { id: latest.id })
  }, 500)
}
content.onscroll = markVisible
function indicators(i) {
  const bits = []
  if (i.checklist.length)
    bits.push('✓ ' + i.checklist.filter((c) => c.done).length + '/' + i.checklist.length)
  if (i.files.length) bits.push(i.files.length + (i.files.length === 1 ? ' file' : ' files'))
  if (i.source) bits.push('From chat')
  const count = comments.filter((c) => c.item === i.id).length
  if (count) bits.push(count + (count === 1 ? ' comment' : ' comments'))
  return bits.length ? '<span class="indicators">' + bits.join(' · ') + '</span>' : ''
}
function teamActions() {
  if (!group.owner) return ''
  if (group.owner !== user) return '<button data-leave="1">Leave workspace</button>'
  return '<button data-rename="1">Rename workspace</button>'
}
function memberRow(name) {
  const owner = group.owner === name
  const role = owner ? 'Owner' : viewers.includes(name) ? 'Viewer' : 'Editor'
  const badge = online.includes(name) ? '<small class="connected">● Online</small>' : ''
  const controls =
    group.owner === user && !owner
      ? `<button class="role" data-member="${name}">Make ${role === 'Viewer' ? 'editor' : 'viewer'}</button>${role === 'Editor' ? '<button class="role" data-transfer="' + name + '">Make owner</button>' : ''}<button class="del" data-kick="${name}">Remove</button>`
      : ''
  return `<article>${avatar(name)}<b>@${name}</b> ${badge} ${name === user ? '(you)' : ''}<span>${role}</span>${controls}</article>`
}
function render(reset = false) {
  const readonly = group.role === 'viewer'
  $('#heading').textContent = views[view][1] + (readonly ? ' · View only' : '')
  $('#add').hidden = !views[view][2] || readonly
  $('#message').hidden = view !== 'chat' || readonly
  $('#layouts').hidden = view !== 'task'
  for (const control of $('#layouts').children)
    control.setAttribute('aria-pressed', control.dataset.layout === layout)
  $('#channels').hidden = view !== 'chat'
  channelCounts()
  $('#reply').hidden = view !== 'chat' || !replyTo
  $('#message input').placeholder = 'Message #' + channel + '…'
  const unread = notices.filter((n) => !n.seen).length
  $('#inbox em').textContent = unread || ''
  if (lookup.open) renderLookup()
  if (dialog.open) {
    renderComments()
    if (current && group.role !== 'viewer') {
      const updated = items.find((i) => i.id === current.id)
      $('#conflict').hidden = updated?.version === current.version
      $('#loadFresh').hidden = !updated
    }
  }
  const matches = (value) => value.toLowerCase().includes(search.value.toLowerCase().trim())
  const tasks = items.filter((i) => i.kind === 'task')
  const today = new Date()
  const local = new Date(today - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
  const late = (i) => i.stage !== 2 && i.due && i.due < local
  const passes = (i) =>
    !filter.value ||
    { mine: i.assignee === user, high: i.priority === 'High', late: late(i), free: !i.assignee }[
      filter.value
    ]
  const list = items.filter(
    (i) =>
      i.kind === view &&
      matches(
        [
          i.title,
          i.body,
          i.author,
          i.assignee,
          i.checklist.map((c) => c.title).join(' '),
          'NX-' + i.id
        ].join(' ')
      ) &&
      (view !== 'task' || passes(i)) &&
      (view !== 'chat' || i.channel === channel)
  )
  $('#fileTools').hidden = view !== 'file'
  filter.hidden = view !== 'task'
  const done = tasks.filter((i) => i.stage === 2).length
  $('#progress').innerHTML =
    view === 'task' && tasks.length
      ? '<progress aria-label="Tasks complete" max="' +
        tasks.length +
        '" value="' +
        done +
        '"></progress>' +
        done +
        ' of ' +
        tasks.length +
        ' done'
      : ''
  if (view === 'people') $('#add').hidden = group.owner !== user
  const bottom = content.scrollHeight - content.scrollTop - content.clientHeight < 60
  content.className = view
  $('#trash').hidden = view !== 'activity' || readonly
  if (view === 'people') {
    content.innerHTML =
      '<p>' +
      (group.owner
        ? 'Private workspace · ' + members.length + ' members'
        : 'Studio is open to everyone registered on this server.') +
      '</p>' +
      members.filter(matches).map(memberRow).join('') +
      teamActions()
    return
  }
  if (view === 'activity') {
    $('#trash').textContent = showTrash ? 'Recent activity' : 'Trash (' + trash.length + ')'
    if (showTrash && !readonly) {
      $('#heading').textContent = 'Trash'
      content.innerHTML =
        trash
          .filter((i) => matches(i.title + ' ' + i.archivedBy))
          .map((i) => {
            const del =
              group.owner === user || i.archivedBy === user
                ? `<button class="del" data-purge="${i.id}">Delete forever</button>`
                : ''
            return `<article>${del}<strong>${escapeHTML(i.title)}</strong><time>${i.kind} · Moved by @${i.archivedBy} · ${new Date(i.archived).toLocaleString()}</time><button data-restore="${i.id}">Restore</button></article>`
          })
          .join('') || '<p>No matching tasks or documents in Trash.</p>'
      return
    }
    content.innerHTML =
      activity
        .filter((a) => matches([a.actor, a.action, a.subject].join(' ')))
        .map(
          (a) =>
            `<article><b>@${a.actor}</b> ${escapeHTML(a.action)} · ${escapeHTML(a.subject)}<time>${new Date(a.created).toLocaleString()}</time></article>`
        )
        .join('') || '<p>No recent changes to show.</p>'
    return
  }
  if (view === 'task') {
    if (layout === 'calendar') {
      content.className = 'calendar'
      content.innerHTML = monthHTML(list, readonly, escapeHTML)
      return
    }
    if (layout === 'agenda') {
      content.className = 'agenda'
      const dates = [
        ...new Set(list.filter((i) => i.stage !== 2).map((i) => i.due || 'No due date'))
      ].sort()
      content.innerHTML =
        dates
          .map((date) => {
            const label = date === local ? 'Today · ' + date : date
            const rows = list.filter((i) => i.stage !== 2 && (i.due || 'No due date') === date)
            return (
              '<section><h3 class="' +
              (date < local ? 'late' : '') +
              '">' +
              label +
              '</h3>' +
              rows
                .map(
                  (i) =>
                    `<button data-id="${i.id}" class="line"><small>NX-${i.id}</small><strong>${escapeHTML(i.title)}</strong><span>${stages[i.stage]}</span><b>${i.assignee ? '@' + i.assignee : 'Unassigned'}</b><span class="tag ${i.priority}">${i.priority}</span></button>`
                )
                .join('') +
              '</section>'
            )
          })
          .join('') || '<p>No matching open tasks.</p>'
      return
    }
    content.innerHTML = stages
      .map((name, n) => {
        const cards = list.filter((i) => i.stage === n)
        return (
          '<section data-stage="' +
          n +
          '"><h3><i></i>' +
          name +
          '<em>' +
          cards.length +
          '</em></h3>' +
          cards
            .map(
              (i) =>
                `<button class="card" draggable="${!readonly}" data-id="${i.id}"><span class="tag ${i.priority}">${i.priority}</span><small>NX-${i.id}</small><strong>${escapeHTML(i.title)}</strong><p>${escapeHTML(i.body.slice(0, 150))}</p>${indicators(i)}<span class="row"><b class="${i.assignee ? 'assigned' : 'empty'}">${i.assignee ? avatar(i.assignee) + '@' + i.assignee : 'Unassigned'}</b><time class="${late(i) ? 'late' : ''}" title="${i.due}">${i.due ? icon('date') + new Date(i.due + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : ''}</time></span></button>`
            )
            .join('') +
          '<button class="plus" data-new="' +
          n +
          '">＋ Add task</button></section>'
        )
      })
      .join('')
    return
  }
  if (view === 'file') {
    content.innerHTML = fileCards(list, user, space, escapeHTML)
    return
  }
  if (view === 'doc') list.sort((a, b) => b.updated - a.updated)
  const index = new Map(),
    emojiIndex = new Map()
  let earlier = 0
  if (view === 'chat') {
    for (const i of items) index.set(i.id, i)
    for (const reaction of reactions) {
      if (!emojiIndex.has(reaction.item)) emojiIndex.set(reaction.item, [])
      emojiIndex.get(reaction.item).push(reaction)
    }
    earlier = Math.max(0, list.length - visibleMessages)
    list.length -= earlier
    list.reverse()
  }
  content.innerHTML =
    list
      .map((i) => {
        const meta = '<b>' + i.author + '</b>　<time>' + new Date(i.updated).toLocaleString() + '</time>'
        const del =
          i.author === user ? '<button class="del" data-delete="' + i.id + '">Delete</button>' : ''
        const title = escapeHTML(i.title)
        if (view === 'doc')
          return `<button class="card" data-id="${i.id}">${icon('doc')}<strong>${title}</strong><p>${escapeHTML(i.body.slice(0, 200))}</p>${meta}</button>`

        return messageHTML(i, meta, del, index, emojiIndex)
      })
      .join('') ||
    '<p>' +
      (search.value
        ? 'No matches.'
        : view === 'chat'
          ? 'Start the conversation.'
          : view === 'doc'
            ? 'Create your first document.'
            : 'Upload a file to share it here.') +
      '</p>'
  if (earlier)
    content.insertAdjacentHTML(
      'afterbegin',
      '<button class="older" data-older="1">Show ' +
        Math.min(batchSize, earlier) +
        ' earlier messages</button>'
    )
  if (view === 'chat' && (bottom || reset)) content.scrollTop = content.scrollHeight
  markVisible()
}
function appendStep(title = '', done = false) {
  if ($('#checks').childElementCount >= 50) return error('Maximum 50 steps.')
  const row = document.createElement('div')
  row.innerHTML =
    '<input type="checkbox" aria-label="Step complete"><input type="text" maxlength="160" placeholder="Next step" aria-label="Step name"><button type="button" aria-label="Remove step">✕</button>'
  const [flag, input, remove] = row.children
  flag.checked = done
  input.value = title
  input.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      appendStep()
    }
  }
  remove.onclick = () => {
    row.remove()
    counts()
  }
  $('#checks').append(row)
  if (!title) input.focus()
  counts()
}
function counts() {
  const total = $('#checks').childElementCount
  $('#steps span').textContent = total
    ? ' · ' + $('#checks').querySelectorAll(':checked').length + '/' + total
    : ''
  const linked = $('#links').querySelectorAll(':checked').length
  $('#links span').textContent = linked ? ' · ' + linked : ''
}
$('#extras').onchange = counts
$('#checkAdd').onclick = () => appendStep()
function setupTask(item, from) {
  $('#extras').hidden = view !== 'task'
  source = from?.id || item?.source || null
  const original = items.find((i) => i.id === source)
  $('#source').textContent = original
    ? 'From #' + original.channel + ' · @' + original.author + ' — ' + original.body.slice(0, 150)
    : ''
  $('#checks').replaceChildren()
  for (const c of item?.checklist || []) appendStep(c.title, c.done)
  $('#steps').open = Boolean(item?.checklist.length)
  $('#links').open = Boolean(item?.files.length)
  $('#links div').innerHTML =
    items
      .filter((i) => i.kind === 'file')
      .map(
        (i) =>
          `<div><label><input type="checkbox" value="${i.id}" ${item?.files.includes(i.id) ? 'checked' : ''}>${escapeHTML(i.title)}</label><a download href="/file/${i.id}?space=${space}">Download</a></div>`
      )
      .join('') || '<p>Upload something in Files first.</p>'
  counts()
}
function taskFields() {
  const checklist = [...$('#checks').children]
    .map((row) => ({ title: row.children[1].value.trim(), done: row.children[0].checked }))
    .filter((c) => c.title)
  const files = [...$('#links').querySelectorAll(':checked')].map((el) => Number(el.value))
  return { checklist, files, source }
}
function edit(item, stage = 0, from = null, recovered = false) {
  const readonly = group.role === 'viewer'
  setupTask(item, from)
  current = recovered ? null : item
  $('#comment').reset()
  renderComments()
  $('#item h2').textContent =
    (readonly ? 'View ' : current ? 'Edit ' : 'New ') + (view === 'task' ? 'task' : 'document')
  form.elements.title.value = item?.title || from?.body.trim().slice(0, 100) || ''
  form.elements.body.value = item?.body || from?.body || ''
  form.elements.stage.selectedIndex = item?.stage ?? stage
  form.elements.assignee.replaceChildren(
    new Option('Unassigned', ''),
    ...members.filter((m) => !viewers.includes(m)).map((m) => new Option('@' + m, m))
  )
  form.elements.assignee.value = item?.assignee || ''
  form.elements.due.value = item?.due || ''
  form.elements.priority.value = item?.priority || 'Normal'
  $('#history').hidden = true
  $('#live').hidden = readonly || !current || view !== 'doc'
  if (current && view === 'doc') historyFor(item)
  $('#fields').hidden = view !== 'task'
  $('#remove').hidden = readonly || !current
  $('#remove').textContent = 'Move to Trash'
  for (const field of form.querySelectorAll('input,textarea,select:not([name=revision]),#extras button'))
    field.disabled = readonly
  $('#editor .primary').hidden = readonly
  $('#comment').hidden = readonly
  docs.setup(view === 'doc', item, readonly)
  $('#copyLink').hidden = !current
  $('#copyLink').textContent = 'Copy link'
  $('#conflict').hidden = true
  initialDraft = recovered ? '' : JSON.stringify(draft())
  dialog.showModal()
  dialog.scrollTop = 0
  if (!readonly) form.elements.title.focus()
}
async function historyFor(item) {
  try {
    const rows = await api('history?space=' + space + '&id=' + item.id)
    if (!rows?.length || current !== item) return
    const field = form.elements.revision
    field.replaceChildren(
      new Option('Current version · ' + item.version, ''),
      ...rows.map(
        (r, n) =>
          new Option(
            'v' + r.version + ' · ' + r.author + ' · ' + new Date(r.updated).toLocaleString(),
            n
          )
      )
    )
    field.onchange = () => {
      if (dirty() && !confirm('Replace your unsaved draft with this version?')) {
        field.value = ''
        return
      }
      const version = rows[field.value] || item
      form.elements.title.value = version.title
      form.elements.body.value = version.body
      docs.reload()
    }
    $('#history').hidden = false
  } catch (e) {
    error(e.message)
  }
}
function remove(i) {
  if (
    confirm(
      ['task', 'doc'].includes(i.kind)
        ? 'Move to Trash? You can restore it from Activity.'
        : 'Permanently delete this item?'
    )
  )
    change('delete', { id: i.id, version: i.version }, () => dialog.close())
}
content.onclick = (e) => {
  const d = e.target.closest('button')?.dataset
  if (!d) return
  if (d.restore || d.purge) {
    const item = trash.find((i) => i.id === Number(d.restore || d.purge))
    if (item && (!d.purge || confirm('Permanently delete this item, its comments and version history?')))
      change(d.purge ? 'purge' : 'restore', { id: item.id, version: item.version })
    return
  }
  if (d.older) {
    const height = content.scrollHeight,
      position = content.scrollTop
    visibleMessages += batchSize
    render()
    content.scrollTop = position + content.scrollHeight - height
    return
  }
  if (d.preview)
    return previewFile(
      items.find((i) => i.id === Number(d.preview)),
      space
    )
  if (d.reply) return reply(items.find((i) => i.id === Number(d.reply)))
  if (d.jump) {
    search.value = ''
    render()
    jump(d.jump)
    return
  }
  if (d.emoji) {
    const id = Number(d.msg)
    const on = !reactions.some((r) => r.item === id && r.name === user && r.emoji === d.emoji)
    change('react', { id, emoji: d.emoji, on })
    return
  }
  if (d.convert) {
    const original = items.find((i) => i.id === Number(d.convert))
    if (original) {
      filter.value = ''
      layout = 'board'
      navigate('task')
      edit(null, 0, original)
    }
    return
  }
  if (d.rename) {
    manage(true)
    const f = $('#membership')
    f.dataset.mode = 'rename'
    $('#team h2').textContent = 'Rename workspace'
    $('#team p').textContent = 'The new name is visible to all members.'
    f.elements.name.value = group.name
    $('#team .primary').textContent = 'Save name'
    return
  }
  if (d.leave) {
    if (confirm('Leave ' + group.name + '? Your contributions stay here. The owner can add you back.'))
      change('leave', {}, () => switchSpace(1))
    return
  }
  if (d.transfer) {
    if (
      confirm(
        'Give ownership of ' +
          group.name +
          ' to @' +
          d.transfer +
          '? You will become an editor and lose member controls.'
      )
    )
      change('transfer', { name: d.transfer })
    return
  }
  if (d.member) {
    const role = viewers.includes(d.member) ? 'editor' : 'viewer'
    if (
      confirm(
        'Make @' +
          d.member +
          ' a ' +
          role +
          '?' +
          (role === 'viewer' ? ' This will unassign their tasks and end live editing.' : '')
      )
    )
      change('role', { name: d.member, role })
    return
  }
  if (d.kick) {
    if (confirm('Remove ' + d.kick + ' from this workspace?')) change('remove-member', { name: d.kick })
    return
  }
  if (d.calendarExport) return downloadCalendar(space)
  if (d.day) {
    calendarAction(d.day)
    render()
    content.querySelector('[data-day="' + d.day + '"]')?.focus({ preventScroll: true })
    return
  }
  if (d.due) {
    edit(null)
    form.elements.due.value = d.due
    initialDraft = JSON.stringify(draft())
    return
  }
  if (d.new !== undefined) return edit(null, +d.new)
  const item = items.find((i) => i.id === Number(d.id || d.delete))
  if (item) d.delete ? remove(item) : edit(item)
}
let dragged
content.ondragstart = (e) => {
  dragged = items.find((i) => i.id === Number(e.target.closest('.card')?.dataset.id))
}
content.ondragover = (e) => {
  if (dragged) e.preventDefault()
}
content.ondragend = () => (dragged = null)
content.ondrop = (e) => {
  e.preventDefault()
  const stage = Number(e.target.closest('[data-stage]')?.dataset.stage)
  if (dragged && Number.isInteger(stage) && stage !== dragged.stage)
    change('edit', { ...dragged, stage })
  dragged = null
}
$('#add').onclick = () =>
  view === 'chat'
    ? manage(false, true)
    : view === 'people'
      ? manage(false)
      : view === 'file'
        ? $('#upload').click()
        : edit(null)
$('#live').onclick = async () => {
  const item = current,
    origin = space
  if (
    (item.title !== form.elements.title.value || item.body !== form.elements.body.value) &&
    !confirm('Leave unsaved changes and open the last saved document?')
  )
    return
  try {
    const { writeLive } = await import('/writer.bundle.js')
    if (dialog.open && item === current && space === origin) {
      dialog.close()
      writeLive(item, space, refresh)
    }
  } catch {
    error('Could not open the live editor. Run npm run build and reload.')
  }
}
function draft() {
  const f = form.elements
  return {
    kind: view,
    title: f.title.value,
    body: f.body.value,
    stage: f.stage.selectedIndex,
    assignee: f.assignee.value,
    due: f.due.value,
    priority: f.priority.value,
    ...taskFields()
  }
}
function dirty() {
  return dialog.open && group.role !== 'viewer' && initialDraft !== JSON.stringify(draft())
}
function discard() {
  return !dirty() || confirm('Discard the unsaved changes?')
}
$('#copyLink').onclick = async () => {
  const address = location.origin + '/#space/' + space + '/item/' + current.id
  try {
    await navigator.clipboard.writeText(address)
    $('#copyLink').textContent = 'Copied'
  } catch {
    prompt('Copy this workspace link', address)
  }
}
$('#loadFresh').onclick = () => {
  const updated = items.find((i) => i.id === current.id)
  if (updated && discard()) {
    dialog.close()
    edit(updated)
  }
}
$('#keepDraft').onclick = () => {
  const copy = draft()
  copy.title = ('Copy of ' + copy.title).slice(0, 180)
  if (!members.includes(copy.assignee) || viewers.includes(copy.assignee)) copy.assignee = ''
  copy.files = copy.files.filter((id) => items.some((i) => i.id === id))
  if (!items.some((i) => i.id === copy.source)) copy.source = null
  change('add', copy, () => dialog.close())
}
window.addEventListener('beforeunload', (e) => {
  if (dirty() || recovery) {
    e.preventDefault()
    e.returnValue = ''
  }
})
dialog.oncancel = (e) => {
  if (!discard()) e.preventDefault()
}
$('#close').onclick = () => dialog.requestClose()
$('#remove').onclick = () => remove(current)
form.onsubmit = (e) => {
  e.preventDefault()
  if (group.role === 'viewer' || $('#editor .primary').disabled) return
  const save = $('#editor .primary')
  save.disabled = true
  change(current ? 'edit' : 'add', { ...current, ...draft() }, () => dialog.close()).finally(
    () => (save.disabled = false)
  )
}
$('#message').onsubmit = (e) => {
  e.preventDefault()
  const input = $('#message input'),
    body = input.value
  const sentTo = channel
  const submit = $('#message button')
  if (submit.disabled) return
  submit.disabled = true
  change('add', { kind: 'chat', body, channel, source: replyTo?.id }, () => {
    if (sentTo !== channel) {
      if (chatDrafts.get(sentTo)?.text === body) chatDrafts.delete(sentTo)
      return
    }
    reply(null)
    if (input.value === body) input.value = ''
    search.value = ''
    content.scrollTop = content.scrollHeight
  }).finally(() => (submit.disabled = false))
}
$('#fileType').onchange = $('#fileOrder').onchange = () => render()
setupUpload({
  context: () => ({ space, user }),
  notify: error,
  send: async (data) => {
    if (await api('add', data)) await refresh()
  }
})
function renderComments() {
  $('#discussion').hidden = !current
  if (!current) return
  const entries = comments.filter((c) => c.item === current.id)
  $('#comments').innerHTML = entries
    .map(
      (c) =>
        `<article>${c.author === user && group.role !== 'viewer' ? '<button class="del" data-remove="' + c.id + '">Delete</button>' : ''}<b>@${c.author}</b> <time>${new Date(c.created).toLocaleString()}</time><div>${escapeHTML(c.body)}</div></article>`
    )
    .join('')
}
$('#comment').onsubmit = (e) => {
  e.preventDefault()
  const input = $('#comment input'),
    body = input.value
  change('comment', { id: current.id, body }, () => {
    if (input.value === body) input.value = ''
  })
}
$('#comments').onclick = (e) => {
  const id = e.target.dataset.remove
  if (id && confirm('Delete this comment?'))
    change('remove-comment', { id: current.id, comment: Number(id) })
}
function openItem(item) {
  filter.value = ''
  if (item.kind === 'chat' && item.channel !== channel) setChannel(item.channel)
  navigate(item.kind)
  if (['task', 'doc'].includes(item.kind)) return edit(item)
  jump(item.id)
}
document.addEventListener('keydown', (e) => {
  if (!user) return
  if (dialog.open && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault()
    if (group.role !== 'viewer') form.requestSubmit()
    return
  }
  if ($('dialog[open]')) return
  if (
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    !e.target.closest('input,textarea,select,[contenteditable]')
  ) {
    if (e.key === '/') {
      e.preventDefault()
      search.focus()
    }
    if (e.key === 'n' && !$('#add').hidden) {
      e.preventDefault()
      $('#add').click()
    }
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    openLookup(false)
  }
})
window.addEventListener('hashchange', () => {
  const next = location.hash.match(/^#space\/(\d+)\/item\/(\d+)$/)
  if (!next) return
  if ($('dialog[open]')) {
    history.replaceState(null, '', location.pathname)
    error('Close the current dialog before opening a link.')
    return
  }
  link = next
  if (user) switchSpace(Number(next[1]))
  else space = Number(next[1])
})
const refreshPersonal = personalView(api, (item) => {
  link = [null, item.space, item.id]
  switchSpace(item.space)
})
navigate(view)
refresh()
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && user) refresh()
})
