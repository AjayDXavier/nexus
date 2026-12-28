// Calendar dates are local YYYY-MM-DD strings. Noon avoids date rollover near DST boundaries.
const dateKey = (day) =>
  [
    day.getFullYear(),
    String(day.getMonth() + 1).padStart(2, '0'),
    String(day.getDate()).padStart(2, '0')
  ].join('-')
const now = () => new Date()
const monthName = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' })
const accessibleDay = new Intl.DateTimeFormat(undefined, { dateStyle: 'full' })
const firstDay = (date) => new Date(date.getFullYear(), date.getMonth(), 1, 12)
let month = firstDay(now())
let selected = dateKey(now())
let scheduled = []

export function calendarAction(action) {
  if (action === 'today') {
    month = firstDay(now())
    selected = dateKey(now())
  } else if (action === 'previous' || action === 'next') {
    month.setMonth(month.getMonth() + (action === 'next' ? 1 : -1))
    selected = dateKey(month)
  } else if (/^\d{4}-\d\d-\d\d$/.test(action)) {
    selected = action
  }
}
function taskButton(item, escape) {
  const state = item.stage === 2 ? 'done' : item.priority.toLowerCase()
  return `<button data-id="${item.id}" class="scheduled ${state}">${escape(item.title)}</button>`
}
export function monthHTML(items, readonly, escape) {
  const today = dateKey(now())
  const year = month.getFullYear(),
    index = month.getMonth()
  const first = (month.getDay() + 6) % 7
  const count = new Date(year, index + 1, 0, 12).getDate()
  scheduled = items.filter((item) => item.stage !== 2 && item.due.startsWith(dateKey(month).slice(0, 7)))
  const days = new Map()
  let noDate = 0
  for (const item of items) {
    if (!item.due) {
      noDate++
      continue
    }
    if (!days.has(item.due)) days.set(item.due, [])
    days.get(item.due).push(item)
  }
  const cells = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((name) => '<b>' + name + '</b>')
  for (let n = 0; n < Math.ceil((first + count) / 7) * 7; n++) {
    const date = n - first + 1
    if (date < 1 || date > count) {
      cells.push('<div class="outside"></div>')
      continue
    }
    const day = new Date(year, index, date, 12),
      key = dateKey(day),
      tasks = days.get(key) || []
    const label = accessibleDay.format(day) + ' · ' + tasks.length + ' tasks'
    const more =
      tasks.length > 3
        ? '<button class="more" data-day="' + key + '">+' + (tasks.length - 3) + ' more</button>'
        : ''
    cells.push(`<div class="day ${key === today ? 'today' : ''} ${key === selected ? 'selected' : ''}">
   <button class="date" data-day="${key}" aria-pressed="${key === selected}" aria-label="${escape(label)}">${date}${tasks.length ? '<em>' + tasks.length + '</em>' : ''}</button>
   ${tasks
     .slice(0, 3)
     .map((i) => taskButton(i, escape))
     .join('')}${more}</div>`)
  }
  const chosen = days.get(selected) || []
  const label = accessibleDay.format(new Date(selected + 'T12:00:00'))
  const create = readonly ? '' : '<button data-due="' + selected + '">＋ Add task</button>'
  const chosenTasks = chosen.map((i) => taskButton(i, escape)).join('') || '<p>No tasks scheduled.</p>'
  return `<div class="month-head"><strong>${escape(monthName.format(month))}</strong><button data-day="previous" aria-label="Previous month">‹</button><button data-day="today">Today</button><button data-day="next" aria-label="Next month">›</button></div>
  <div class="dates">${cells.join('')}</div>
  <section class="chosen"><div class="row"><h3>${escape(label)}</h3>${create}</div>${chosenTasks}</section>
  <p>${noDate} with no due date · Select a date to see its tasks.</p>
  ${scheduled.length ? '<button data-calendar-export="yes">Download this month’s open tasks (.ics)</button>' : ''}`
}

// Fold long iCalendar lines on UTF-8 character boundaries.
function fold(line) {
  const encoder = new TextEncoder()
  let output = '',
    length = 0
  for (const ch of line) {
    const size = encoder.encode(ch).length
    if (length + size > 75) {
      output += '\r\n '
      length = 1
    }
    output += ch
    length += size
  }
  return output
}
export function calendarText(tasks, space) {
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '')
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Nexus//Local tasks//EN']
  for (const task of tasks) {
    const title = task.title
      .replaceAll('\\', '\\\\')
      .replace(/\r\n?|\n/g, '\\n')
      .replace(/[,;]/g, '\\$&')
    lines.push(
      'BEGIN:VEVENT',
      'UID:nexus-' + space + '-' + task.id + '@localhost',
      'DTSTAMP:' + stamp,
      'DTSTART;VALUE=DATE:' + task.due.replaceAll('-', ''),
      'TRANSP:TRANSPARENT',
      'SEQUENCE:' + task.version,
      'SUMMARY:' + title,
      'END:VEVENT'
    )
  }
  lines.push('END:VCALENDAR', '')
  return lines.map(fold).join('\r\n')
}
export function downloadCalendar(space) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(
    new Blob([calendarText(scheduled, space)], { type: 'text/calendar;charset=utf-8' })
  )
  link.download = 'Nexus-' + dateKey(month).slice(0, 7) + '.ics'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 5000)
}
