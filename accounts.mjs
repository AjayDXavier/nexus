import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const derive = promisify(scrypt)
const token = () => randomBytes(24).toString('hex')
const lifetime = 12 * 60 * 60 * 1000
export function accounts(db, sessions, signOut, check, field) {
  const attempts = new Map()
  const lookup = db.prepare('SELECT * FROM users WHERE name=?')
  const register = db.prepare('INSERT INTO users VALUES(?,?,?)')
  const join = db.prepare('INSERT INTO members(space,name) VALUES(1,?)')
  const rotate = db.prepare('UPDATE users SET hash=?,salt=? WHERE name=? AND salt=?')
  setInterval(() => {
    for (const [name, limit] of attempts) if (limit.reset < Date.now()) attempts.delete(name)
  }, 60000).unref()

  // Reserve a slot before starting the asynchronous password check.
  function limit(name) {
    let entry = attempts.get(name)
    if (!entry || entry.reset < Date.now()) {
      entry = { count: 0, reset: Date.now() + 60000 }
      attempts.set(name, entry)
    }
    check(++entry.count <= 8, 'Too many attempts. Try again in a minute.', 429)
  }
  function password(value) {
    check(field(value, 128).length >= 8, 'Use at least eight characters.')
    return value
  }
  async function verify(name, secret) {
    limit(name)
    const row = lookup.get(name)
    const hash = await derive(password(secret), row?.salt || token(), 64)
    check(
      row && timingSafeEqual(row.hash, hash) && lookup.get(name)?.salt === row.salt,
      'Incorrect name or password.'
    )
    attempts.delete(name)
    return row
  }
  async function authenticate(p, create, key) {
    const name = field(p.name, 24).trim().toLowerCase()
    check(
      /^[a-z0-9_-]{2,24}$/.test(name) && name !== 'demo',
      'Use 2–24 letters, digits, underscores or hyphens. Demo is reserved.'
    )
    if (create) {
      const salt = token()
      const hash = await derive(password(p.password), salt, 64)
      check(!lookup.get(name), 'Name already taken.')
      db.exec('BEGIN IMMEDIATE')
      try {
        register.run(name, salt, hash)
        join.run(name)
        db.exec('COMMIT')
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    } else await verify(name, p.password)
    const id = token()
    signOut(key)
    sessions.set(id, { name, expires: Date.now() + lifetime })
    return id
  }
  function signOutOthers(user, key) {
    for (const [id, session] of sessions) if (id !== key && session.name === user) signOut(id)
  }
  async function changePassword(user, key, p) {
    const row = await verify(user, p.current)
    check(p.current !== p.next, 'Choose a different password.')
    const salt = token()
    const hash = await derive(password(p.next), salt, 64)
    check(sessions.get(key)?.name === user, 'Sign in first.', 401)
    check(rotate.run(hash, salt, user, row.salt).changes, 'Your password has already changed.', 409)
    signOutOthers(user, key)
  }
  return { authenticate, changePassword, signOutOthers }
}
