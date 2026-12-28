// Each request is scoped to a membership before any workspace content is read.
import { seedPractice } from './practice.mjs'
export function workspaceStore(db, check) {
  const run = (sql, ...args) => db.prepare(sql).run(...args)
  const all = (sql, ...args) => db.prepare(sql).all(...args)
  const one = (sql, ...args) => db.prepare(sql).get(...args)
  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const value = fn()
      db.exec('COMMIT')
      return value
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  if (one('PRAGMA user_version').user_version === 1)
    transaction(() => {
      db.exec(`
   CREATE TABLE spaces(id INTEGER PRIMARY KEY, name TEXT NOT NULL, owner TEXT);
   INSERT INTO spaces VALUES(1,'Studio',NULL);
   CREATE TABLE members(space INTEGER, name TEXT, PRIMARY KEY(space,name));
   INSERT INTO members SELECT 1,name FROM users;
   ALTER TABLE items ADD COLUMN space INTEGER NOT NULL DEFAULT 1;
   ALTER TABLE items ADD COLUMN priority TEXT NOT NULL DEFAULT 'Normal';
   ALTER TABLE items ADD COLUMN assignee TEXT NOT NULL DEFAULT '';
   ALTER TABLE items ADD COLUMN due TEXT NOT NULL DEFAULT '';
   CREATE INDEX by_space ON items(space,kind);
   CREATE TABLE revisions(item INTEGER,version INTEGER,title TEXT,body TEXT,author TEXT,updated INTEGER,PRIMARY KEY(item,version));
   CREATE TABLE activity(id INTEGER PRIMARY KEY,space INTEGER, actor TEXT, action TEXT, subject TEXT, created INTEGER);
   CREATE INDEX recent ON activity(space,id);
   PRAGMA user_version=2;
  `)
    })
  if (one('PRAGMA user_version').user_version === 2)
    transaction(() => {
      db.exec(`
   ALTER TABLE items ADD COLUMN channel TEXT NOT NULL DEFAULT 'general';
   CREATE TABLE channels(space INTEGER, name TEXT, PRIMARY KEY(space,name));
   INSERT INTO channels SELECT id,'general' FROM spaces;
   CREATE TABLE comments(id INTEGER PRIMARY KEY AUTOINCREMENT,item INTEGER REFERENCES items(id) ON DELETE CASCADE,author TEXT,body TEXT,created INTEGER);
   CREATE INDEX discussion ON comments(item);
   CREATE TABLE notices(id INTEGER PRIMARY KEY AUTOINCREMENT, space INTEGER,recipient TEXT,actor TEXT,action TEXT,item INTEGER REFERENCES items(id) ON DELETE CASCADE,created INTEGER,seen INTEGER DEFAULT 0);
   CREATE INDEX inbox ON notices(space,recipient,id);
   CREATE TABLE favorites(item INTEGER REFERENCES items(id) ON DELETE CASCADE,name TEXT,PRIMARY KEY(item,name));
   PRAGMA user_version=3;
  `)
    })
  if (one('PRAGMA user_version').user_version === 3)
    transaction(() => {
      db.exec(`
   ALTER TABLE items ADD COLUMN checklist TEXT NOT NULL DEFAULT '[]';
   ALTER TABLE items ADD COLUMN source INTEGER REFERENCES items(id) ON DELETE SET NULL;
   CREATE TABLE attachments(task INTEGER REFERENCES items(id) ON DELETE CASCADE,
     file INTEGER REFERENCES items(id) ON DELETE CASCADE, PRIMARY KEY(task,file));
   PRAGMA user_version=4;
  `)
    })
  if (one('PRAGMA user_version').user_version === 4)
    transaction(() => {
      db.exec(`
   CREATE TABLE reactions(item INTEGER REFERENCES items(id) ON DELETE CASCADE,name TEXT,emoji TEXT,PRIMARY KEY(item,name,emoji));
   CREATE TABLE read_positions(space INTEGER,channel TEXT,name TEXT,last INTEGER,PRIMARY KEY(space,channel,name));
   PRAGMA user_version=5;
  `)
    })
  if (one('PRAGMA user_version').user_version === 5)
    transaction(() => {
      db.exec(`
   ALTER TABLE members ADD COLUMN role TEXT NOT NULL DEFAULT 'editor' CHECK(role IN ('editor','viewer'));
   PRAGMA user_version=6;
  `)
    })
  if (one('PRAGMA user_version').user_version === 6)
    transaction(() => {
      db.exec(`
   ALTER TABLE items ADD COLUMN archived INTEGER;
   ALTER TABLE items ADD COLUMN archivedBy TEXT;
   CREATE VIEW active_items AS SELECT * FROM items WHERE archived IS NULL;
   PRAGMA user_version=7;
  `)
    })
  if (one('PRAGMA user_version').user_version === 7)
    transaction(() => {
      db.exec(
        'CREATE TABLE labs(name TEXT PRIMARY KEY,space INTEGER UNIQUE REFERENCES spaces(id)); PRAGMA user_version=8;'
      )
    })
  db.exec('PRAGMA foreign_keys=ON')
  function access(space, user) {
    check(Number.isSafeInteger(space), 'Invalid workspace')
    const group = one(
      'SELECT s.*,m.role FROM spaces s JOIN members m ON s.id=m.space WHERE s.id=? AND m.name=?',
      space,
      user
    )
    check(group, 'Workspace unavailable.', 403)
    return group
  }
  function log(space, user, action, subject) {
    run(
      'INSERT INTO activity(space,actor,action,subject,created) VALUES(?,?,?,?,?)',
      space,
      user,
      action,
      subject,
      Date.now()
    )
  }
  function state(space, user) {
    const group = access(space, user)
    return {
      user,
      group,
      lab: one('SELECT space FROM labs WHERE name=?', user)?.space || null,
      spaces: all(
        'SELECT s.id,s.name FROM spaces s JOIN members m ON s.id=m.space WHERE m.name=? ORDER BY s.id',
        user
      ),
      viewers: all("SELECT name FROM members WHERE space=? AND role='viewer'", space).map((m) => m.name),
      members: all('SELECT name FROM members WHERE space=? ORDER BY name', space).map((m) => m.name),
      activity: all(
        'SELECT actor,action,subject,created FROM activity WHERE space=? ORDER BY id DESC LIMIT 60',
        space
      ),
      trash:
        group.role === 'viewer'
          ? []
          : all(
              'SELECT id,kind,title,version,archived,archivedBy FROM items WHERE space=? AND archived IS NOT NULL ORDER BY archived DESC',
              space
            ),
      reactions: all('SELECT r.* FROM reactions r JOIN items i ON i.id=r.item WHERE i.space=?', space),
      positions: all('SELECT channel,last FROM read_positions WHERE space=? AND name=?', space, user),
      channels: all('SELECT name FROM channels WHERE space=? ORDER BY name', space).map((c) => c.name),
      attachments: all(
        'SELECT a.task,a.file FROM attachments a JOIN active_items i ON i.id=a.task WHERE i.space=?',
        space
      ),
      comments: all(
        'SELECT c.* FROM comments c JOIN active_items i ON i.id=c.item WHERE i.space=? ORDER BY c.id',
        space
      ),
      notices: all(
        'SELECT id,actor,action,item,created,seen FROM notices WHERE space=? AND recipient=? AND item IN (SELECT id FROM active_items) ORDER BY id DESC LIMIT 100',
        space,
        user
      ),
      items: all(
        `SELECT id,kind,title,body,stage,author,updated,version,priority,due,assignee,channel,checklist,source,
    EXISTS(SELECT 1 FROM favorites f WHERE f.name=? AND f.item=active_items.id) AS favorite
    FROM active_items WHERE space=? ORDER BY id DESC`,
        user,
        space
      ).map((row) => ({ ...row, checklist: JSON.parse(row.checklist) }))
    }
  }
  function personal(user) {
    return all(
      `SELECT i.id,i.space,i.title,i.stage,i.priority,i.due,s.name AS workspace
   FROM active_items i
   JOIN members m ON m.space=i.space AND m.name=?
   JOIN spaces s ON s.id=i.space
   WHERE i.kind='task' AND i.assignee=m.name
   ORDER BY i.stage=2, i.due='', i.due, i.priority='High' DESC, i.updated DESC`,
      user
    )
  }
  function manage(path, user, p) {
    return transaction(() => {
      const name = String(p.name ?? '').trim()
      if (path === '/create-space') {
        if (p.practice === true) {
          const existing = one('SELECT space FROM labs WHERE name=?', user)
          if (existing) return { id: existing.space }
        }
        check(name.length > 0 && name.length <= 40, 'Choose a name up to 40 characters.')
        const id = run('INSERT INTO spaces(name,owner) VALUES(?,?)', name, user).lastInsertRowid
        run('INSERT INTO members(space,name) VALUES(?,?)', id, user)
        run("INSERT INTO channels VALUES(?,'general')", id)
        if (p.practice === true) {
          run('INSERT INTO labs VALUES(?,?)', user, id)
          seedPractice(run, id, user)
        }
        log(id, user, 'created workspace', name)
        return { id }
      }
      const group = access(p.space, user)
      if (path === '/leave') {
        check(
          group.owner && group.owner !== user && name === user,
          'You cannot leave Studio. Transfer ownership before leaving a private workspace.',
          403
        )
      } else {
        check(group.owner === user, 'Only the owner can manage this workspace.', 403)
        if (path === '/rename') {
          check(name.length > 0 && name.length <= 40, 'Choose a name up to 40 characters.')
          run('UPDATE spaces SET name=? WHERE id=?', name, p.space)
          log(p.space, user, 'renamed workspace to', name)
          return { id: p.space }
        }
        check(name !== user, 'The owner must stay in the workspace.')
        if (path === '/transfer') {
          check(
            one("SELECT 1 FROM members WHERE name=? AND space=? AND role='editor'", name, p.space),
            'Choose a current editor.'
          )
          run('UPDATE spaces SET owner=? WHERE id=?', name, p.space)
          run('DELETE FROM labs WHERE space=?', p.space)
          log(p.space, user, 'transferred ownership to', name)
          return { id: p.space }
        }
      }
      const role = p.role ?? 'editor'
      check(['viewer', 'editor'].includes(role), 'Invalid role.')
      if (path === '/role') {
        check(
          run('UPDATE members SET role=? WHERE space=? AND name=?', role, p.space, name).changes,
          'Unknown member.'
        )
        if (role === 'viewer')
          run(
            "UPDATE items SET assignee='',version=version+1 WHERE space=? AND assignee=?",
            p.space,
            name
          )
        log(p.space, user, 'set ' + role + ' access for', name)
      } else if (path === '/invite') {
        check(one('SELECT name FROM users WHERE name=?', name), 'Ask them to register in Studio first.')
        check(
          run('INSERT OR IGNORE INTO members(space,name,role) VALUES(?,?,?)', p.space, name, role)
            .changes,
          'Already a member.'
        )
        log(p.space, user, 'added member', name)
      } else {
        check(
          run('DELETE FROM members WHERE space=? AND name=?', p.space, name).changes,
          'Unknown member.'
        )
        run("UPDATE items SET assignee='',version=version+1 WHERE space=? AND assignee=?", p.space, name)
        run('DELETE FROM read_positions WHERE space=? AND name=?', p.space, name)
        run('DELETE FROM notices WHERE space=? AND recipient=?', p.space, name)
        run(
          'DELETE FROM favorites WHERE name=? AND item IN (SELECT id FROM items WHERE space=?)',
          name,
          p.space
        )
        log(
          p.space,
          user,
          path === '/leave' ? 'left workspace' : 'removed member',
          path === '/leave' ? group.name : name
        )
      }
      return { id: p.space }
    })
  }
  function notify(space, actor, id, action, people) {
    for (const person of new Set(people)) {
      if (person && person !== actor)
        run(
          `INSERT INTO notices(space,recipient,actor,action,item,created)
    SELECT space,name,?,?,?,? FROM members WHERE space=? AND name=?`,
          actor,
          action,
          id,
          Date.now(),
          space,
          person
        )
    }
  }
  function mentioned(text) {
    return [...text.matchAll(/(?:^|\s)@([a-zA-Z0-9_-]{2,24})(?![a-zA-Z0-9_-])/g)].map((m) =>
      m[1].toLowerCase()
    )
  }
  function interact(path, space, user, p) {
    return transaction(() => {
      if (path === '/channel') {
        check(
          typeof p.name === 'string' && /^[a-z0-9_-]{1,30}$/.test(p.name),
          'Use 1–30 lowercase letters, digits, underscores or hyphens.'
        )
        check(
          run('INSERT OR IGNORE INTO channels VALUES(?,?)', space, p.name).changes,
          'Channel already exists.'
        )
        log(space, user, 'created channel', '#' + p.name)
        return
      }
      if (path === '/read') {
        if (p.notice !== undefined) {
          check(Number.isSafeInteger(p.notice), 'Invalid notice')
          run('UPDATE notices SET seen=1 WHERE space=? AND recipient=? AND id=?', space, user, p.notice)
          return
        }
        check(Number.isSafeInteger(p.through), 'Invalid notice')
        run('UPDATE notices SET seen=1 WHERE space=? AND recipient=? AND id<=?', space, user, p.through)
        return
      }
      check(Number.isSafeInteger(p.id), 'Invalid item')
      if (path === '/restore' || path === '/purge') {
        const row = one(
          'SELECT id,kind,title,archivedBy,version FROM items WHERE space=? AND id=? AND archived IS NOT NULL',
          space,
          p.id
        )
        check(row && p.version === row.version, 'This item is no longer in Trash.', 409)
        if (path === '/purge') {
          check(
            row.archivedBy === user || access(space, user).owner === user,
            'Only the person who trashed this or the workspace owner can delete it permanently.',
            403
          )
          run('DELETE FROM items WHERE id=?', row.id)
          run('DELETE FROM revisions WHERE item=?', row.id)
          log(space, user, 'permanently deleted', row.kind + ' #' + row.id)
        } else {
          run('UPDATE items SET archived=NULL,archivedBy=NULL,version=version+1 WHERE id=?', row.id)
          log(space, user, 'restored ' + row.kind, row.title)
        }
        return
      }
      const item = one(
        'SELECT id,author,kind,assignee FROM active_items WHERE space=? AND id=?',
        space,
        p.id
      )
      check(item, 'This item is no longer available.', 404)
      if (path === '/position') {
        check(item.kind === 'chat', 'Select a message.')
        run(
          `INSERT INTO read_positions(space,channel,name,last)
     SELECT space,channel,?,id FROM items WHERE id=? AND space=?
     ON CONFLICT(space,channel,name) DO UPDATE SET last=max(last,excluded.last)`,
          user,
          p.id,
          space
        )
        return
      }
      if (path === '/react') {
        check(
          item.kind === 'chat' && ['👍', '❤️', '🎉', '👀'].includes(p.emoji),
          'Choose a message reaction.'
        )
        if (p.on === true) run('INSERT OR IGNORE INTO reactions VALUES(?,?,?)', p.id, user, p.emoji)
        else run('DELETE FROM reactions WHERE item=? AND name=? AND emoji=?', p.id, user, p.emoji)
        return
      }
      if (path === '/favorite') {
        if (p.on === true) run('INSERT OR IGNORE INTO favorites VALUES(?,?)', p.id, user)
        else run('DELETE FROM favorites WHERE item=? AND name=?', p.id, user)
        return
      }
      if (path === '/remove-comment') {
        check(
          Number.isSafeInteger(p.comment) &&
            run('DELETE FROM comments WHERE id=? AND item=? AND author=?', p.comment, p.id, user)
              .changes,
          'Only the author can delete this comment.',
          403
        )
        return
      }
      check(['task', 'doc'].includes(item.kind), 'This item cannot have comments.')
      check(
        typeof p.body === 'string' && p.body.trim() && p.body.length <= 3000,
        'Enter up to 3,000 characters.'
      )
      run(
        'INSERT INTO comments(item,author,body,created) VALUES(?,?,?,?)',
        p.id,
        user,
        p.body.trim(),
        Date.now()
      )
      notify(space, user, p.id, 'commented on', [item.author, item.assignee, ...mentioned(p.body)])
    })
  }
  function save(space, user, item, old, remove = false) {
    return transaction(() => {
      if (remove) {
        if (['task', 'doc'].includes(old.kind)) {
          check(
            run(
              'UPDATE items SET archived=?,archivedBy=?,version=version+1 WHERE id=? AND space=? AND version=?',
              Date.now(),
              user,
              old.id,
              space,
              old.version
            ).changes,
            'Item changed.',
            409
          )
          log(space, user, 'moved to Trash', old.title)
          return
        }
        check(
          run('DELETE FROM items WHERE id=? AND space=? AND version=?', old.id, space, old.version)
            .changes,
          'Item changed.',
          409
        )
        run('DELETE FROM revisions WHERE item=?', old.id)
        log(space, user, 'deleted', old.kind + ' #' + old.id)
        return
      }
      const { kind, title, body, stage, data, priority, assignee, due, channel } = item
      check(
        typeof channel === 'string' &&
          one('SELECT 1 FROM channels WHERE space=? AND name=?', space, channel),
        'Unknown channel.'
      )
      let id = old?.id
      if (assignee)
        check(
          one("SELECT 1 FROM members WHERE space=? AND name=? AND role='editor'", space, assignee),
          'Choose a workspace member.'
        )
      if (old) {
        if (kind === 'doc')
          run(
            'INSERT INTO revisions VALUES(?,?,?,?,?,?)',
            old.id,
            old.version,
            old.title,
            old.body,
            old.author,
            old.updated
          )
        check(
          run(
            'UPDATE items SET title=?,body=?,stage=?,author=?,updated=?,priority=?,assignee=?,due=?,version=version+1 WHERE id=? AND space=? AND version=?',
            title,
            body,
            stage,
            user,
            Date.now(),
            priority,
            assignee,
            due,
            old.id,
            space,
            old.version
          ).changes,
          'Item changed.',
          409
        )
      } else
        id = run(
          'INSERT INTO items(space,kind,title,body,stage,author,updated,data,priority,assignee,due,channel) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
          space,
          kind,
          title,
          body,
          stage,
          user,
          Date.now(),
          data,
          priority,
          assignee,
          due,
          channel
        ).lastInsertRowid
      if (kind === 'chat' && item.source != null) {
        check(Number.isSafeInteger(item.source), 'Choose a valid message.')
        const parent = one(
          "SELECT author FROM items WHERE id=? AND kind='chat' AND space=? AND channel=?",
          item.source,
          space,
          channel
        )
        check(parent, 'The original message is no longer in this channel.')
        run('UPDATE items SET source=? WHERE id=?', item.source, id)
        if (!mentioned(body).includes(parent.author))
          notify(space, user, id, 'replied to you in', [parent.author])
      }
      if (kind === 'task') {
        const { checklist = [], source = null, files = [] } = item
        check(
          Array.isArray(checklist) &&
            checklist.length <= 50 &&
            checklist.every(
              (c) =>
                c &&
                typeof c.title === 'string' &&
                c.title.trim() &&
                c.title.length <= 160 &&
                typeof c.done === 'boolean'
            ),
          'Use up to 50 checklist items with 1–160 characters each.'
        )
        if (source !== null)
          check(
            Number.isSafeInteger(source) &&
              one("SELECT 1 FROM items WHERE id=? AND space=? AND kind='chat'", source, space),
            'The original message is unavailable.'
          )
        run(
          'UPDATE items SET checklist=?,source=? WHERE id=?',
          JSON.stringify(checklist.map((c) => ({ title: c.title.trim(), done: c.done }))),
          source,
          id
        )
        check(Array.isArray(files) && files.length <= 50, 'Choose up to 50 files.')
        run('DELETE FROM attachments WHERE task=?', id)
        for (const file of new Set(files)) {
          check(
            Number.isSafeInteger(file) &&
              one("SELECT 1 FROM items WHERE id=? AND space=? AND kind='file'", file, space),
            'A linked file is unavailable. Reopen the task.'
          )
          run('INSERT INTO attachments VALUES(?,?)', id, file)
        }
      }
      if (assignee && assignee !== old?.assignee) notify(space, user, id, 'assigned you', [assignee])
      if (kind !== 'file' && old?.body !== body) {
        const prior = new Set(mentioned(old?.body || ''))
        notify(
          space,
          user,
          id,
          'mentioned you in',
          mentioned(body).filter((name) => !prior.has(name) && name !== assignee)
        )
      }
      if (kind !== 'chat')
        log(
          space,
          user,
          old
            ? old.stage !== stage
              ? 'moved to ' + ['To do', 'In progress', 'Done'][stage]
              : 'updated ' + kind
            : 'added ' + kind,
          title
        )
    })
  }
  return { access, state, manage, save, interact, personal }
}
