import type Database from 'better-sqlite3'
import type { SessionManager } from './session-manager.js'
import { runFlowTurn, type FlowNode, type FlowEdge, type WaitingReply } from './flow-rules.js'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'

interface FlowRow {
  id: string
  account_ids: string
  nodes: string
  edges: string
}

export class FlowExecutor {
  private conversations = new Map<string, Promise<void>>()

  constructor(private db: Database.Database, private sessionManager: Pick<SessionManager, 'sendMessage'>) {}

  async processMessage(accountId: string, jid: string, message: string, name = '', contactKey = jid, alternate?: string): Promise<void> {
    const keys = [contactKey, alternate].filter(Boolean).map(identity => JSON.stringify([accountId, identity]))
    const previous = keys.map(key => this.conversations.get(key)).filter(Boolean)
    const current = Promise.allSettled(previous).then(() => this.processTurn(accountId, jid, message, name, contactKey, alternate))
    for (const key of keys) this.conversations.set(key, current)
    try {
      await current
    } finally {
      for (const key of keys) {
        if (this.conversations.get(key) === current) this.conversations.delete(key)
      }
    }
  }

  private async processTurn(accountId: string, jid: string, message: string, name: string, contactKey: string, alternate?: string) {
    const rows = this.db.prepare('SELECT id, account_ids, nodes, edges FROM flows WHERE is_active = 1').all() as FlowRow[]
    const lookup = this.db.prepare('SELECT log_id, state FROM flow_waiting_replies WHERE flow_id = ? AND account_id = ? AND contact_key = ?')
    const applicable = rows.filter(row => (JSON.parse(row.account_ids || '[]') as string[]).includes(accountId))
    const waiting = applicable.flatMap(row => {
      const state = (lookup.get(row.id, accountId, contactKey) ??
        (alternate ? lookup.get(row.id, accountId, alternate) : undefined)) as { log_id: string; state: string } | undefined
      return state ? [{ row, state }] : []
    })
    // A reply to a waiting bot takes precedence over starting any new bot.
    const targets = waiting.length ? waiting : applicable.map(row => ({ row, state: undefined }))
    for (const { row, state } of targets) {
      try {
        await this.executeTurn(row, accountId, jid, message, name, contactKey, state)
      } catch (error) {
        console.error('Chatbot workflow failed:', row.id, error)
      }
    }
  }

  private async executeTurn(
    row: FlowRow, accountId: string, jid: string, message: string, name: string, contactKey: string,
    saved?: { log_id: string; state: string },
  ) {
    const nodes: FlowNode[] = JSON.parse(row.nodes)
    const edges: FlowEdge[] = JSON.parse(row.edges)
    const waiting: WaitingReply | undefined = saved && JSON.parse(saved.state)
    const turn = runFlowTurn(nodes, edges, { accountId, jid, message, name }, waiting)
    let step = turn.next()
    if (step.done === true || (step.value.kind === 'trigger' && !step.value.matched)) return
    const initialNodeId = step.value.nodeId
    const stillActive = () => Boolean(this.db.prepare(
      'SELECT 1 FROM flows WHERE id = ? AND is_active = 1 AND nodes = ? AND edges = ? AND account_ids = ?',
    ).get(row.id, row.nodes, row.edges, row.account_ids))
    if (!stillActive()) return
    const logId = saved?.log_id ?? randomUUID()
    this.db.transaction(() => {
      if (saved) {
        this.db.prepare('DELETE FROM flow_waiting_replies WHERE log_id = ?').run(logId)
      } else {
        this.db.prepare(`
          INSERT INTO flow_logs (id, flow_id, account_id, contact_jid, trigger_message, current_node_id)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(logId, row.id, accountId, jid, message, initialNodeId)
      }
    })()

    try {
      while (step.done !== true && stillActive()) {
        const effect = step.value
        this.db.prepare('UPDATE flow_logs SET current_node_id = ?, updated_at = unixepoch() WHERE id = ?').run(effect.nodeId, logId)
        if (effect.kind === 'reply') await this.sessionManager.sendMessage(accountId, jid, effect.text)
        if (effect.kind === 'delay') await delay(effect.seconds * 1000)
        step = turn.next()
      }
      const next = step.done === true && stillActive() ? step.value : undefined
      if (next) {
        this.db.prepare(`
          INSERT INTO flow_waiting_replies (flow_id, account_id, contact_key, log_id, state)
          VALUES (?, ?, ?, ?, ?)
        `).run(row.id, accountId, contactKey, logId, JSON.stringify(next))
      } else {
        this.db.prepare('UPDATE flow_logs SET completed = 1, updated_at = unixepoch() WHERE id = ?').run(logId)
      }
    } catch (error) {
      this.db.prepare('UPDATE flow_logs SET updated_at = unixepoch() WHERE id = ?').run(logId)
      throw error
    }
  }
}
