import { ipcMain } from 'electron'
import type Database from 'better-sqlite3'
import type { SessionManager } from '../services/session-manager.js'
import { randomUUID } from 'node:crypto'

export function registerMessageHandlers(sessionManager: SessionManager, db: Database.Database) {
  ipcMain.handle('messages:getChats', (_e, accountId: string) => {
    return db.prepare(`
      SELECT c.*,
        COALESCE(
          (SELECT push_name FROM messages m WHERE m.jid = c.jid AND m.account_id = c.account_id AND m.from_me = 0 AND push_name != '' ORDER BY m.timestamp DESC LIMIT 1),
          c.name
        ) AS display_name
      FROM chats c
      WHERE c.account_id = ?
      ORDER BY c.last_message_ts DESC
      LIMIT 200
    `).all(accountId)
  })

  ipcMain.handle('messages:getMessages', (_e, accountId: string, jid: string, limit = 50) => {
    jid = sessionManager.resolveChatJid(accountId, jid)
    const rows: any[] = db.prepare(`
      SELECT * FROM (
        SELECT *, rowid AS message_order FROM messages
        WHERE account_id = ? AND jid = ?
        ORDER BY timestamp DESC, rowid DESC
        LIMIT ?
      ) ORDER BY timestamp ASC, message_order ASC
    `).all(accountId, jid, Number.isInteger(limit) ? Math.min(500, Math.max(1, limit)) : 50)

    // quoted_id now stores a compact JSON blob: { id, body, type, sender }
    // Parse it so the renderer gets a typed quoted object, or null.
    return rows.map(({ message_order: _order, ...row }) => {
      let quoted: { id: string; body: string; type: string; sender: string } | null = null
      if (row.quoted_id) {
        try { quoted = JSON.parse(row.quoted_id) } catch { /* old-format ID string — ignore */ }
      }
      return { ...row, quoted }
    })
  })


  /** Mark a chat as read: resets unread_count to 0 in the chats table. */
  ipcMain.handle('messages:markRead', (_e, accountId: string, jid: string) => {
    db.prepare(`
      UPDATE chats SET unread_count = 0
      WHERE account_id = ? AND jid = ?
    `).run(accountId, sessionManager.resolveChatJid(accountId, jid))
    return true
  })

  ipcMain.handle('messages:send', async (_e, accountId: string, jid: string, text: string) => {
    jid = sessionManager.resolveChatJid(accountId, jid)
    const result = await sessionManager.sendMessage(accountId, jid, text)
    // Persist the outgoing message
    const ts = Date.now()
    const msgId = result?.key?.id || `local_${randomUUID()}`
    const saved = db.prepare('SELECT timestamp FROM messages WHERE id = ? AND account_id = ? AND jid = ?')
      .get(msgId, accountId, jid) as { timestamp: number } | undefined
    if (saved) return { id: msgId, timestamp: saved.timestamp }
    db.prepare(`
      INSERT OR REPLACE INTO messages (id, account_id, jid, from_me, message_type, body, timestamp)
      VALUES (?, ?, ?, 1, 'text', ?, ?)
    `).run(msgId, accountId, jid, text, ts)

    // Upsert chat head
    db.prepare(`
      INSERT INTO chats (jid, account_id, name, last_message_id, last_message_body, last_message_ts, is_group)
      VALUES (?, ?, '', ?, ?, ?, ?)
      ON CONFLICT(jid, account_id) DO UPDATE SET
        last_message_id = excluded.last_message_id,
        last_message_body = excluded.last_message_body,
        last_message_ts = excluded.last_message_ts
    `).run(
      jid, accountId, msgId, text, ts, jid.endsWith('@g.us') ? 1 : 0
    )

    return { id: msgId, timestamp: ts }
  })
}
