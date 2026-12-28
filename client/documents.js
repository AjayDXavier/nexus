const $ = (s) => document.querySelector(s)
const templates = {
  brief: [
    'Project brief',
    '# Goal\n\nWhat will change for the person using this?\n\n## Scope\n\n- Included\n- Out of scope\n\n## Milestones\n\n| Deliverable | Owner | Due |\n| --- | --- | --- |\n| Prototype | | |\n\n## How we measure success\n\n'
  ],
  meeting: [
    'Meeting notes',
    '# Meeting notes\n\n**Date** · ' +
      new Date().toLocaleDateString() +
      '\n\n**Attendees** · \n\n## Agenda\n\n1. \n2. \n\n## Decisions\n\n- \n\n## Action items\n\n- @owner · Next step · Due date'
  ],
  decision: [
    'Decision log',
    '# Decision\n\n**Status** · Proposed\n\n## Context\n\n## Options considered\n\n## Decision and reasoning\n\n## Consequences\n\n## When to revisit\n'
  ],
  bug: [
    'Bug report',
    '# What happened?\n\n## Steps to reproduce\n\n1. \n2. \n\n## Expected result\n\n## Actual result\n\n## Environment\n\n- Browser\n- Operating system\n- Version'
  ]
}
export function documentTools(report) {
  const form = $('#editor')
  const title = form.elements.title,
    body = form.elements.body
  const preview = $('#rendered')
  const toggle = $('#previewDoc')
  let revision = 0
  function count() {
    const total = body.value.match(/\S+/g)?.length || 0
    $('#words').textContent = total + ' word' + (total === 1 ? '' : 's')
  }
  async function display(reading) {
    const id = ++revision
    count()
    preview.hidden = !reading
    $('#bodyLabel').hidden = reading
    toggle.textContent = reading ? (body.disabled ? 'Source' : 'Edit text') : 'Preview'
    if (!reading) return
    preview.textContent = 'Loading preview…'
    try {
      const { markdownPreview } = await import('/writer.bundle.js')
      if (id === revision) preview.innerHTML = markdownPreview(body.value)
    } catch {
      display(false)
      report('Preview unavailable. Check the local server.')
    }
  }
  toggle.onclick = () => display(preview.hidden)
  body.addEventListener('input', count)
  $('#template').onchange = (e) => {
    const [nextTitle, nextBody] = templates[e.target.value] || ['', '']
    if (
      (title.value || body.value) &&
      !confirm('Replace the current title and text with this template?')
    ) {
      e.target.value = ''
      return
    }
    title.value = nextTitle
    body.value = nextBody
    display(false)
    title.focus()
  }
  $('#downloadDoc').onclick = () => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([body.value], { type: 'text/markdown;charset=utf-8' }))
    link.download = (title.value.replace(/[^a-z0-9 _-]/gi, '_').slice(0, 90) || 'Document') + '.md'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 5000)
  }
  return {
    setup(doc, item, readonly) {
      $('#docOptions').hidden = !doc
      $('#templates').hidden = Boolean(item)
      $('#template').value = ''
      display(doc && readonly)
    },
    reload() {
      display(!preview.hidden)
    }
  }
}
