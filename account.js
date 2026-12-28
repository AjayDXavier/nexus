const $ = (s) => document.querySelector(s)
export function setupAccount(change, context) {
  let register = true
  $('#switch').onclick = () => {
    register = !register
    $('#auth input[type=password]').autocomplete = register ? 'new-password' : 'current-password'
    $('#welcome').textContent = register ? 'Create your account' : 'Welcome back'
    $('#submitAuth').textContent = register ? 'Create account' : 'Sign in'
    $('#switch').textContent = register ? 'Already registered? Sign in' : 'New here? Create account'
  }
  $('#auth').onsubmit = (e) => {
    e.preventDefault()
    const submit = $('#submitAuth')
    if (submit.disabled) return
    submit.disabled = true
    change(register ? 'register' : 'login', Object.fromEntries(new FormData(e.target)), () =>
      e.target.reset()
    ).finally(() => (submit.disabled = false))
  }
  const account = $('#account')
  const theme = $('#theme'),
    media = matchMedia('(prefers-color-scheme: dark)')
  function applyTheme() {
    document.documentElement.classList.toggle(
      'dark',
      theme.value === 'dark' || (theme.value === 'system' && media.matches)
    )
  }
  try {
    theme.value = localStorage.getItem('nexus-theme') || 'light'
  } catch {
    /* Theme preferences are optional. */
  }
  theme.onchange = () => {
    applyTheme()
    try {
      localStorage.setItem('nexus-theme', theme.value)
    } catch {
      /* Storage can be disabled by the browser. */
    }
  }
  media.onchange = applyTheme
  applyTheme()
  $('#user').onclick = () => {
    $('#accountName').textContent = 'Signed in as @' + context().user
    $('#accountResult').textContent = ''
    account.showModal()
  }
  $('#accountClose').onclick = () => account.close()
  account.onclose = () => $('#password').reset()
  $('#others').onclick = () =>
    change('logout-others', {}, () => ($('#accountResult').textContent = 'Other sessions signed out.'))
  $('#password').onsubmit = (e) => {
    e.preventDefault()
    const form = e.target
    change('password', Object.fromEntries(new FormData(form)), () => {
      form.reset()
      $('#accountResult').textContent = 'Password changed. Other sessions signed out.'
    })
  }
  $('#export').onclick = () => {
    const { space, group, members, channels, items, comments } = context()
    const out = {
      workspace: group,
      exported: new Date().toISOString(),
      members,
      channels,
      items,
      comments
    }
    const link = document.createElement('a')
    link.href = URL.createObjectURL(
      new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' })
    )
    link.download = 'nexus-workspace-' + space + '.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 5000)
  }
  $('#logout').onclick = () => change('logout', {}, () => location.reload())
}
