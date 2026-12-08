import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
} from '@whiskeysockets/baileys'
import { Boom } from '@hapi/boom'
import { SocksProxyAgent } from 'socks-proxy-agent'
import { HttpsProxyAgent } from 'https-proxy-agent'
import path from 'node:path'
import fs from 'node:fs'
import { app } from 'electron'
import type Database from 'better-sqlite3'
import { encrypt, decrypt } from './crypto.js'
import type { FlowExecutor } from './flow-executor.js'
import { isStopReply } from './flow-rules.js'
import { lidFromWhatsAppId, phoneFromWhatsAppId } from './campaign-opt-outs.js'

type EmitFn = (event: string, payload: any) => void

/**
 * WhatsApp message types that are internal protocol signals.
 * These carry no user-visible content and must be silently dropped.
 */
const SKIP_TYPES = new Set([
  'protocolMessage',           // read receipts, revocations, key refresh
  'senderKeyDistributionMessage', // encryption key exchange
  'messageContextInfo',        // context metadata only
  'appStateSyncKeyShare',      // app state sync
  'appStateFatalExceptionNotification',
  'appStateSnapshotProgressed',
])

interface AccountRow {
  id: string
  name: string
  phone: string
  status: string
  proxy_type: string | null
  proxy_host: string | null
  proxy_port: number | null
  proxy_user: string | null
  proxy_pass: string | null
  session_data: string | null
}

/**
 * Extract the quoted-message context from any Baileys message type.
 * Returns null if the message is not a reply.
 */
function extractContextInfo(msg: any) {
  return (
    msg.message?.extendedTextMessage?.contextInfo ||
    msg.message?.imageMessage?.contextInfo       ||
    msg.message?.videoMessage?.contextInfo       ||
    msg.message?.audioMessage?.contextInfo       ||
    msg.message?.documentMessage?.contextInfo    ||
    null
  )
}

/**
 * Extract the displayable text body from any Baileys message, with
 * multiple fallbacks across the common message sub-types.
 */
function extractBody(msg: any): string {
  return (
    msg.message?.conversation                       ||
    msg.message?.extendedTextMessage?.text          ||
    msg.message?.imageMessage?.caption              ||
    msg.message?.videoMessage?.caption              ||
    msg.message?.documentMessage?.caption           ||
    msg.message?.documentWithCaptionMessage?.message?.documentMessage?.caption ||
    ''
  )
}

function incomingChatName(msg: any): string {
  if (msg.key.fromMe) return ''
  const phone = lidFromWhatsAppId(msg.key.remoteJid) && phoneFromWhatsAppId(msg.key.remoteJidAlt)
  return msg.pushName?.trim() || (phone ? '+' + phone : '')
}

export class SessionManager {
  private db: Database.Database
  private sessions: Map<string, ReturnType<typeof makeWASocket>> = new Map()
  private emit: EmitFn = () => {}
  private flowExecutor?: FlowExecutor

  constructor(db: Database.Database) {
    this.db = db
  }

  setEmit(emit: EmitFn) {
    this.emit = emit
  }

  setFlowExecutor(executor: FlowExecutor) {
    this.flowExecutor = executor
  }

  private getSessionDir(accountId: string): string {
    const dir = path.join(app.getPath('userData'), 'sessions', accountId)
    fs.mkdirSync(dir, { recursive: true })
    return dir
  }

  async connect(accountId: string, emitFn?: EmitFn): Promise<void> {
    const emit = emitFn ?? this.emit
    const account = this.db.prepare('SELECT * FROM accounts WHERE id = ?').get(accountId) as AccountRow | undefined
    if (!account) throw new Error('Account not found')

    // Close any existing socket for this account before creating a new one
    // (prevents duplicate connections if connect() is called while already connecting)
    const existing = this.sessions.get(accountId)
    if (existing) {
      try { existing.end(new Error('Reconnecting')) } catch { /* ignore */ }
      this.sessions.delete(accountId)
    }

    // Determine proxy agent
    let agent: any = undefined
    if (account.proxy_type === 'socks5' && account.proxy_host) {
      const auth = account.proxy_user ? `${account.proxy_user}:${account.proxy_pass}@` : ''
      agent = new SocksProxyAgent(`socks5://${auth}${account.proxy_host}:${account.proxy_port}`)
    } else if (account.proxy_type === 'http' && account.proxy_host) {
      const auth = account.proxy_user ? `${account.proxy_user}:${account.proxy_pass}@` : ''
      agent = new HttpsProxyAgent(`http://${auth}${account.proxy_host}:${account.proxy_port}`)
    }

    const sessionDir = this.getSessionDir(accountId)

    // Restore encrypted session credentials from DB if available.
    // This lets Baileys reconnect without showing a QR when creds are still valid.
    if (account.session_data) {
      try {
        const raw = decrypt(account.session_data)
        const credsPath = path.join(sessionDir, 'creds.json')
        fs.writeFileSync(credsPath, raw, 'utf8')
      } catch { /* ignore — will fall through to QR flow */ }
    }

    const { state, saveCreds } = await useMultiFileAuthState(sessionDir)
    const { version } = await fetchLatestBaileysVersion()

    this.db.prepare('UPDATE accounts SET status = ? WHERE id = ?').run('connecting', accountId)
    emit('account:statusChange', { id: accountId, status: 'connecting' })

    const sock = makeWASocket({
      version,
      auth: state,
      printQRInTerminal: false,
      agent,
      browser: ['WASender', 'Chrome', '120.0.0'],
      syncFullHistory: false,
      markOnlineOnConnect: false,
    })

    this.sessions.set(accountId, sock)

    // Persist credentials (encrypted) whenever they update
    sock.ev.on('creds.update', async () => {
      await saveCreds()
      try {
        const credsPath = path.join(sessionDir, 'creds.json')
        const raw = fs.readFileSync(credsPath, 'utf8')
        const encrypted = encrypt(raw)
        this.db.prepare('UPDATE accounts SET session_data = ? WHERE id = ?').run(encrypted, accountId)
      } catch { /* ignore */ }
    })

    // Connection state machine
    sock.ev.on('connection.update', (update: any) => {
      const { connection, lastDisconnect, qr } = update

      if (qr) {
        // New QR received — emit to renderer
        emit('account:qr', { id: accountId, qr })
        this.db.prepare('UPDATE accounts SET status = ? WHERE id = ?').run('qr', accountId)
        emit('account:statusChange', { id: accountId, status: 'qr' })
      }

      if (connection === 'open') {
        const phone = sock.user?.id?.split(':')[0] ?? ''
        this.db.prepare('UPDATE accounts SET status = ?, phone = ? WHERE id = ?')
          .run('connected', phone, accountId)
        emit('account:statusChange', { id: accountId, status: 'connected', phone })
      }

      if (connection === 'close') {
        const statusCode = (lastDisconnect?.error as Boom)?.output?.statusCode
        const isLoggedOut = statusCode === DisconnectReason.loggedOut
        // 440 = another device logged in; 401 = unauthorized
        const isBadAuth = statusCode === 401 || statusCode === 440

        if (isLoggedOut || isBadAuth) {
          // WA delinked this device — wipe credentials so next Connect shows QR
          this.db.prepare('UPDATE accounts SET status = ?, session_data = NULL WHERE id = ?')
            .run('disconnected', accountId)
          try { fs.rmSync(sessionDir, { recursive: true, force: true }) } catch { /* ignore */ }
          emit('account:statusChange', { id: accountId, status: 'disconnected' })
          this.sessions.delete(accountId)
          // Do NOT auto-reconnect — let user press Connect again for fresh QR
          return
        }

        // Transient disconnection (network drop, server bounce) — auto-reconnect
        this.db.prepare('UPDATE accounts SET status = ? WHERE id = ?').run('reconnecting', accountId)
        emit('account:statusChange', { id: accountId, status: 'reconnecting' })
        this.sessions.delete(accountId)
        setTimeout(() => this.connect(accountId, emitFn), 5000)
      }
    })

    // Incoming messages
    sock.ev.on('messages.upsert', ({ messages, type }: { messages: any[], type: string }) =>
      this.handleMessageUpsert(accountId, messages, type, emit),
    )
    sock.ev.on('messaging-history.set', ({ messages }) => this.handleMessageUpsert(accountId, messages, 'history', emit))
    sock.ev.on('lid-mapping.update', ({ lid, pn }) => {
      const alias = lidFromWhatsAppId(lid)
      const phone = phoneFromWhatsAppId(pn)
      if (!alias || !phone) return
      const jid = `${phone}@s.whatsapp.net`
      if (this.linkChatAlias(accountId, alias, jid)) emit('messages:chatUpdate', { accountId, jid, previousJid: alias })
    })
  }

  resolveChatJid(accountId: string, jid: string): string {
    const lid = lidFromWhatsAppId(jid)
    if (lid) {
      const alias = this.db.prepare('SELECT phone_jid FROM chat_aliases WHERE account_id = ? AND alias_jid = ?')
        .get(accountId, lid) as { phone_jid: string } | undefined
      return alias?.phone_jid ?? lid
    }
    const phone = phoneFromWhatsAppId(jid)
    return phone ? `${phone}@s.whatsapp.net` : jid
  }

  private linkChatAlias(accountId: string, alias: string, jid: string) {
    if (this.resolveChatJid(accountId, alias) !== alias) return false
    this.db.transaction(() => {
      this.db.prepare('INSERT INTO chat_aliases (account_id, alias_jid, phone_jid) VALUES (?, ?, ?)').run(accountId, alias, jid)
      this.db.prepare('UPDATE messages SET jid = ? WHERE account_id = ? AND jid = ?').run(jid, accountId, alias)
      this.db.prepare(`
        INSERT INTO chats (jid, account_id, name, unread_count, last_message_id, last_message_body, last_message_ts, is_group, pinned, archived)
        SELECT ?, account_id, name, unread_count, last_message_id, last_message_body, last_message_ts, is_group, pinned, archived
        FROM chats WHERE account_id = ? AND jid = ?
        ON CONFLICT(jid, account_id) DO UPDATE SET
          name = COALESCE(NULLIF(chats.name, ''), excluded.name),
          unread_count = COALESCE(chats.unread_count, 0) + COALESCE(excluded.unread_count, 0),
          last_message_id = CASE WHEN excluded.last_message_ts > COALESCE(chats.last_message_ts, 0) THEN excluded.last_message_id ELSE chats.last_message_id END,
          last_message_body = CASE WHEN excluded.last_message_ts > COALESCE(chats.last_message_ts, 0) THEN excluded.last_message_body ELSE chats.last_message_body END,
          last_message_ts = MAX(COALESCE(chats.last_message_ts, 0), COALESCE(excluded.last_message_ts, 0)),
          pinned = MAX(chats.pinned, excluded.pinned), archived = MIN(chats.archived, excluded.archived)
      `).run(jid, accountId, alias)
      this.db.prepare('DELETE FROM chats WHERE account_id = ? AND jid = ?').run(accountId, alias)
    })()
    return true
  }

  private handleMessageUpsert(accountId: string, messages: any[], type: string, emit: EmitFn) {
    if (!['notify', 'append', 'history'].includes(type)) return
    const live = type === 'notify'
    const existingMessage = this.db.prepare('SELECT 1 FROM messages WHERE id = ? AND account_id = ?')
    const sync = () => {
      for (const msg of messages) {
        const msgType = msg.message ? Object.keys(msg.message)[0] : ''
        const jid = msg.key?.remoteJid
        if (!jid || jid.endsWith('@broadcast') || !msgType || SKIP_TYPES.has(msgType) || !msg.key.id) continue
        const canonical = this.resolveChatJid(accountId, jid)
        const phone = phoneFromWhatsAppId(canonical) || phoneFromWhatsAppId(msg.key.remoteJidAlt)
        const lid = lidFromWhatsAppId(jid) || lidFromWhatsAppId(msg.key.remoteJidAlt)
        const phoneJid = phone ? `${phone}@s.whatsapp.net` : undefined
        const linked = Boolean(lid && phoneJid && this.linkChatAlias(accountId, lid, phoneJid))
        const thread = linked && canonical === lid ? phoneJid! : canonical
        if (linked) emit('messages:chatUpdate', { accountId, jid: phoneJid, previousJid: lid })
        if (existingMessage.get(msg.key.id, accountId)) continue
        const synchronized = { ...msg, key: { ...msg.key, remoteJid: thread } }
        const eligible = live && !msg.key.fromMe && Boolean(phone || lid)
        const persisted = this.persistMessage(accountId, synchronized, live)
        if (persisted && type !== 'history') {
          emit('messages:new', { accountId, message: this.formatMessage(synchronized) })
        }
        const body = eligible && persisted ? extractBody(msg).trim() : ''
        if (body && phone && lid) {
          this.db.prepare('UPDATE campaign_opt_outs SET phone = ? WHERE identity = ? AND phone IS NULL').run(phone, lid)
        }
        if (isStopReply(body)) {
          const identity = lid || `${phone}@s.whatsapp.net`
          this.db.prepare(`
            INSERT INTO campaign_opt_outs (identity, phone) VALUES (?, ?)
            ON CONFLICT(identity) DO UPDATE SET phone = COALESCE(excluded.phone, phone)
          `).run(identity, phone || null)
          if (lid && !phone) void this.resolveCampaignOptOuts().catch(console.error)
          continue
        }
        if (body) {
          void this.flowExecutor?.processMessage(accountId, jid, body, msg.pushName || '', phoneJid || lid || jid, phoneJid && lid ? lid : undefined).catch(error => {
            console.error('Failed to process incoming message for chatbot:', error)
          })
        }
      }
    }
    if (type === 'history') {
      this.db.transaction(sync)()
      if (messages.length) emit('messages:chatUpdate', { accountId, history: true })
    } else {
      sync()
    }
  }

  async resolveCampaignOptOuts() {
    const unresolved = this.db.prepare('SELECT identity FROM campaign_opt_outs WHERE phone IS NULL').all() as { identity: string }[]
    const update = this.db.prepare('UPDATE campaign_opt_outs SET phone = ? WHERE identity = ? AND phone IS NULL')
    for (const { identity } of unresolved) {
      for (const session of this.sessions.values()) {
        const known = await session.signalRepository.lidMapping.getPNForLID(identity)
        const phone = phoneFromWhatsAppId(known ?? undefined)
        if (phone) {
          update.run(phone, identity)
          break
        }
      }
    }
  }

  async disconnect(accountId: string): Promise<void> {
    const sock = this.sessions.get(accountId)
    if (sock) {
      // Use end() NOT logout():
      // - logout() tells WA servers to delink the device, making saved creds invalid.
      // - end() just closes the WebSocket; the WA session stays alive on the server.
      // This means pressing Connect again will reconnect instantly without a new QR.
      sock.end(new Error('User disconnected'))
    }
    this.sessions.delete(accountId)
    this.db.prepare('UPDATE accounts SET status = ? WHERE id = ?').run('disconnected', accountId)
    this.emit('account:statusChange', { id: accountId, status: 'disconnected' })
  }

  disconnectAll(): void {
    for (const [id, sock] of this.sessions) {
      sock.end(new Error('App closing'))
      this.sessions.delete(id)
    }
  }

  getSession(accountId: string) {
    return this.sessions.get(accountId)
  }

  async restoreActiveSessions(emitFn: EmitFn): Promise<void> {
    this.emit = emitFn
    const accounts = this.db.prepare(
      "SELECT * FROM accounts WHERE status IN ('connected','connecting','reconnecting')"
    ).all() as AccountRow[]
    for (const acc of accounts) {
      await this.connect(acc.id, emitFn).catch(console.error)
    }
  }

  async sendMessage(accountId: string, jid: string, text: string): Promise<any> {
    const sock = this.sessions.get(accountId)
    if (!sock) throw new Error('Account not connected')
    const result = await sock.sendMessage(jid, { text })
    if (result?.key.id) {
      try {
        this.handleMessageUpsert(accountId, [{
          ...result,
          key: { ...result.key, remoteJid: jid, fromMe: true },
          messageTimestamp: result.messageTimestamp || Math.floor(Date.now() / 1000),
          message: result.message ?? { conversation: text },
        }], 'notify', this.emit)
      } catch (error) {
        console.error('Could not update the inbox after sending:', error)
      }
    }
    return result
  }

  private persistMessage(accountId: string, msg: any, live = true): boolean {
    try {
      const body    = extractBody(msg)
      const msgType = msg.message ? Object.keys(msg.message)[0] : 'text'
      const ts      = (Number(msg.messageTimestamp) || Math.floor(Date.now() / 1000)) * 1000

      // Extract quoted/reply context and store as a compact JSON blob.
      // We intentionally do NOT serialize the full Baileys message object
      // (raw_json) because it can contain BigInt values, circular proto
      // refs, or deeply-nested encrypted buffers that crash JSON.stringify.
      const contextInfo = extractContextInfo(msg)
      let quotedJson: string | null = null
      if (contextInfo?.stanzaId && contextInfo?.quotedMessage) {
        const qm    = contextInfo.quotedMessage
        const qType = Object.keys(qm)[0] || 'text'
        const qBody =
          qm.conversation ||
          qm.extendedTextMessage?.text ||
          qm.imageMessage?.caption     ||
          qm.videoMessage?.caption     ||
          ''
        quotedJson = JSON.stringify({
          id:     contextInfo.stanzaId,
          body:   qBody,
          type:   qType,
          sender: contextInfo.participant || msg.key.remoteJid || '',
        })
      }

      this.db.prepare(`
        INSERT OR REPLACE INTO messages
        (id, account_id, jid, from_me, sender_jid, push_name, message_type, body, quoted_id, timestamp)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        msg.key.id,
        accountId,
        msg.key.remoteJid,
        msg.key.fromMe ? 1 : 0,
        msg.key.participant || msg.key.remoteJid,
        msg.key.fromMe ? '' : msg.pushName || '',
        msgType,
        body,
        quotedJson,   // compact JSON blob: { id, body, type, sender } | null
        ts
      )

      // Upsert chat head
      this.db.prepare(`
        INSERT INTO chats (jid, account_id, name, last_message_id, last_message_body, last_message_ts, is_group, unread_count)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(jid, account_id) DO UPDATE SET
          name = COALESCE(NULLIF(excluded.name, ''), name),
          last_message_id   = CASE WHEN excluded.last_message_ts >= COALESCE(last_message_ts, 0) THEN excluded.last_message_id ELSE last_message_id END,
          last_message_body = CASE WHEN excluded.last_message_ts >= COALESCE(last_message_ts, 0) THEN excluded.last_message_body ELSE last_message_body END,
          last_message_ts   = MAX(COALESCE(last_message_ts, 0), excluded.last_message_ts),
          unread_count = COALESCE(unread_count, 0) + excluded.unread_count
      `).run(
        msg.key.remoteJid,
        accountId,
        incomingChatName(msg),
        msg.key.id,
        body,
        ts,
        msg.key.remoteJid?.endsWith('@g.us') ? 1 : 0,
        live && !msg.key.fromMe ? 1 : 0
      )
      return true
    } catch (e) {
      console.error('[persistMessage] failed:', e)
      return false
    }
  }

  private formatMessage(msg: any) {
    const body        = extractBody(msg)
    const contextInfo = extractContextInfo(msg)

    let quoted: { id: string; body: string; type: string; sender: string } | null = null
    if (contextInfo?.stanzaId && contextInfo?.quotedMessage) {
      const qm    = contextInfo.quotedMessage
      const qType = Object.keys(qm)[0] || 'text'
      const qBody =
        qm.conversation              ||
        qm.extendedTextMessage?.text ||
        qm.imageMessage?.caption     ||
        qm.videoMessage?.caption     ||
        ''
      quoted = {
        id:     contextInfo.stanzaId,
        body:   qBody,
        type:   qType,
        sender: contextInfo.participant || msg.key.remoteJid || '',
      }
    }

    return {
      id:           msg.key.id,
      jid:          msg.key.remoteJid,
      from_me:      msg.key.fromMe ? 1 : 0,
      sender_jid:   msg.key.participant || msg.key.remoteJid,
      push_name:    incomingChatName(msg),
      body,
      timestamp:    Number(msg.messageTimestamp) * 1000,
      message_type: msg.message ? Object.keys(msg.message)[0] : 'text',
      quoted,
    }
  }
}
