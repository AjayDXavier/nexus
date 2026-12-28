const $ = (s) => document.querySelector(s)
export function setupLookup({ context, openItem, change, escapeHTML, views }) {
  const lookup = $('#lookup'),
    query = $('#query')
  let inbox = false
  function openLookup(showInbox) {
    inbox = showInbox
    query.value = ''
    query.hidden = inbox
    $('#lookup h2').textContent = inbox ? 'Your inbox' : 'Search ' + context().group.name
    renderLookup()
    lookup.showModal()
    if (!inbox) query.focus()
  }
  function renderLookup() {
    const { items, comments, notices } = context()
    $('#mark').hidden = !inbox || !notices.some((n) => !n.seen)
    const q = query.value.trim().toLowerCase()
    const index = new Map(items.map((i) => [i.id, i]))
    const hits = new Set(comments.filter((c) => c.body.toLowerCase().includes(q)).map((c) => c.item))
    const results = inbox
      ? notices.map((n) => [index.get(n.item), n])
      : items
          .filter(
            (i) =>
              hits.has(i.id) ||
              [
                i.title,
                i.body,
                i.author,
                i.assignee,
                i.checklist.map((c) => c.title).join(' '),
                'NX-' + i.id,
                i.kind === 'chat' ? '#' + i.channel : ''
              ]
                .join(' ')
                .toLowerCase()
                .includes(q)
          )
          .sort((a, b) => b.favorite - a.favorite || b.updated - a.updated)
          .map((i) => [i])
    $('#results').innerHTML =
      results
        .map(([i, n]) => {
          if (!i) return ''
          const label = n
            ? '@' + n.actor + ' ' + n.action
            : views[i.kind][0] + (i.kind === 'chat' ? ' · #' + i.channel : '') + ' · NX-' + i.id
          return `<div class="result ${n && !n.seen ? 'unread' : ''}"><button data-open="${i.id}" data-notice="${n?.id || ''}"><b>${escapeHTML(label)}</b><span>${escapeHTML((i.title || i.body).slice(0, 130))}</span><time>${new Date(n?.created || i.updated).toLocaleString()}</time></button><button aria-label="${i.favorite ? 'Remove from favorites' : 'Add to favorites'}" data-star="${i.id}">${i.favorite ? '★' : '☆'}</button></div>`
        })
        .join('') ||
      '<p>' +
        (inbox
          ? 'Assignments, comments and @mentions will appear here.'
          : 'No matches in this workspace.') +
        '</p>'
  }
  $('#results').onclick = (e) => {
    const d = e.target.closest('button')?.dataset
    if (!d) return
    const item = context().items.find((i) => i.id === Number(d.star || d.open))
    if (!item) return
    if (d.star) {
      change('favorite', { id: item.id, on: !item.favorite })
      return
    }
    lookup.close()
    if (d.notice) change('read', { notice: Number(d.notice) })
    openItem(item)
  }

  $('#find').onclick = () => openLookup(false)
  $('#inbox').onclick = () => openLookup(true)
  $('#mark').onclick = () => change('read', { through: context().notices[0].id })
  $('#lookup .row button').onclick = () => lookup.close()
  query.oninput = renderLookup
  query.onkeydown = (e) => {
    if (e.key === 'Enter') $('#results [data-open]')?.click()
  }

  return { openLookup, renderLookup }
}
