import { WebSocketServer, WebSocket } from 'ws'
import * as Y from 'yjs'

// One in-memory merge engine per open document. SQLite keeps the readable text.
// New sessions start from that text, so a disconnected editor must reopen.
export function liveDocuments(server, db, store, sessions, announce) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 })
  const rooms = new Map()
  const fetchDoc = db.prepare(
    "SELECT id,space,version,title,body FROM active_items WHERE kind='doc' AND id=? AND space=?"
  )
  const write = db.prepare(
    'UPDATE items SET body=?,updated=?,author=?,version=version+1 WHERE id=? AND version=?'
  )
  const snapshot = db.prepare(
    'INSERT INTO revisions SELECT id,version,title,body,author,updated FROM items WHERE id=?'
  )
  const activity = db.prepare(
    "INSERT INTO activity(space,actor,action,subject,created) VALUES(?,?,'co-edited document',?,?)"
  )
  const send = (socket, value) => {
    if (socket.readyState === WebSocket.OPEN) socket.send(value)
  }
  function presence(room) {
    const users = [...new Set([...room.clients].map((client) => client.name))]
    const value = JSON.stringify({ users })
    for (const client of room.clients) send(client, value)
  }
  function leave(client, room) {
    if (!room.clients.delete(client)) return
    if (room.clients.size) presence(room)
    else {
      clearTimeout(room.refresh)
      room.doc.destroy()
      rooms.delete(room.id)
      announce(room.space)
    }
  }
  function flush(room, client, update) {
    if (!room.clients.has(client)) return
    try {
      if (sessions.get(client.key)?.name !== client.name) throw Error('Expired')
      if (store.access(room.space, client.name).role === 'viewer') throw Error('Read-only')
      Y.applyUpdate(room.doc, update)
      const body = room.text.toString()
      if (body.length > 50000) throw Error('Limit')
      const now = Date.now()
      const checkpoint = now - room.lastSnapshot > 60000
      db.exec('BEGIN IMMEDIATE')
      try {
        if (checkpoint) {
          snapshot.run(room.id)
          activity.run(room.space, client.name, room.title, now)
        }
        if (!write.run(body, now, client.name, room.id, room.version).changes) throw Error('Stale')
        db.exec('COMMIT')
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
      room.version++
      if (checkpoint) room.lastSnapshot = now
      for (const peer of room.clients) if (peer !== client) send(peer, update)
      send(client, '{"saved":true}')
      if (!room.refresh)
        room.refresh = setTimeout(() => {
          room.refresh = null
          announce(room.space)
        }, 750)
    } catch {
      // A rejected change may already have reached the in-memory document.
      // End this room so the next connection always starts from committed text.
      for (const peer of [...room.clients]) {
        leave(peer, room)
        peer.close(4002, 'Change rejected. Copy your draft before reopening.')
      }
    }
  }
  server.on('upgrade', (req, socket, head) => {
    const deny = () => socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
    try {
      const host = '127.0.0.1:' + server.address().port
      if (req.headers.host !== host || req.headers.origin !== 'http://' + host) return deny()
      const url = new URL(req.url, 'http://' + host)
      if (url.pathname !== '/live') return deny()
      const key = req.headers.cookie?.match(/(?:^|; *)nexus=([a-f0-9]+)/)?.[1]
      const name = sessions.get(key)?.name
      if (!name) return deny()
      const space = Number(url.searchParams.get('space'))
      if (store.access(space, name).role === 'viewer') return deny()
      const id = Number(url.searchParams.get('id'))
      const item = fetchDoc.get(id, space)
      if (!item) return deny()
      sockets.handleUpgrade(req, socket, head, (client) => {
        client.on('error', () => client.terminate())
        client.name = name
        client.key = key
        let room = rooms.get(id)
        if (!room) {
          const doc = new Y.Doc(),
            text = doc.getText('body')
          text.insert(0, item.body)
          room = {
            id,
            space,
            title: item.title,
            doc,
            text,
            clients: new Set(),
            version: item.version,
            lastSnapshot: 0
          }
          rooms.set(id, room)
        }
        room.clients.add(client)
        client.on('close', () => leave(client, room))
        client.on('message', (message, binary) => {
          if (binary) flush(room, client, message)
        })
        send(client, Y.encodeStateAsUpdate(room.doc))
        presence(room)
      })
    } catch {
      deny()
    }
  })
  function revoke(matches) {
    for (const room of rooms.values()) {
      for (const client of [...room.clients])
        if (matches(client, room)) {
          leave(client, room)
          client.close(4001, 'Access ended')
        }
    }
  }
  return { revoke, busy: (id) => rooms.has(id) }
}
