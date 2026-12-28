const modal = document.querySelector('#myWork')
const filters = modal.querySelectorAll('select')
const [workspace, status] = filters
const list = modal.querySelector('section')
const totals = modal.querySelector('#totals')
let tasks = []
const matches = (item, filter, date) => {
  const open = item.stage !== 2
  if (filter === 'today') return open && item.due === date
  if (filter === 'late') return open && item.due && item.due < date
  if (filter === 'done') return !open
  return filter === 'all' || open
}
function render() {
  const now = new Date()
  const day = new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
  const items = tasks.filter((t) => !workspace.value || t.space === Number(workspace.value))
  totals.replaceChildren()
  for (const [name, filter] of [
    ['Open', 'open'],
    ['Due today', 'today'],
    ['Overdue', 'late'],
    ['Done', 'done']
  ]) {
    const button = document.createElement('button')
    button.setAttribute('aria-pressed', status.value === filter)
    button.textContent = name
    const count = document.createElement('strong')
    count.textContent = items.filter((t) => matches(t, filter, day)).length
    button.append(count)
    button.onclick = () => {
      status.value = filter
      render()
    }
    totals.append(button)
  }
  list.replaceChildren()
  for (const item of items.filter((t) => matches(t, status.value, day))) {
    const button = document.createElement('button')
    button.dataset.id = item.id
    const title = document.createElement('strong')
    title.textContent = item.title
    const detail = document.createElement('span')
    detail.textContent =
      item.workspace +
      ' · ' +
      ['To do', 'In progress', 'Done'][item.stage] +
      ' · ' +
      item.priority +
      ' priority'
    const date = document.createElement('time')
    date.textContent = item.due || 'No due date'
    if (matches(item, 'late', day)) date.className = 'late'
    button.append(title, detail, date)
    list.append(button)
  }
  if (!list.childElementCount)
    list.textContent = tasks.length
      ? 'No assignments match this filter.'
      : 'Open a task and assign it to yourself to see it here.'
}
export function personalView(api, open) {
  let count = 0
  async function refresh() {
    if (!modal.open) return
    const id = ++count
    let data
    try {
      data = await api('personal')
    } catch {
      if (id === count) list.textContent = 'Could not load your assignments. Reopen My work to retry.'
      return
    }
    if (!modal.open || !data || id !== count) return
    tasks = data
    const selected = workspace.value
    const spaces = new Map(data.map((t) => [t.space, t.workspace]))
    workspace.replaceChildren(
      new Option('All workspaces', ''),
      ...[...spaces].map(([id, name]) => new Option(name, id, false, String(id) === selected))
    )
    render()
  }
  document.querySelector('#personal').onclick = () => {
    status.value = 'open'
    workspace.replaceChildren()
    list.textContent = 'Loading…'
    modal.showModal()
    refresh()
  }
  for (const filter of filters) filter.onchange = render
  modal.querySelector('.row button').onclick = () => modal.close()
  list.onclick = (e) => {
    const item = tasks.find((t) => t.id === Number(e.target.closest('button')?.dataset.id))
    if (item) {
      modal.close()
      open(item)
    }
  }
  modal.onclose = () => {
    count++
    tasks = []
    totals.replaceChildren()
    list.replaceChildren()
  }
  return refresh
}
