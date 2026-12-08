import { ipcMain } from 'electron'
import type Database from 'better-sqlite3'
import type { SessionManager } from '../services/session-manager.js'
import { FlowExecutor } from '../services/flow-executor.js'
import { validateFlow } from '../services/flow-rules.js'
import { v4 as uuidv4 } from 'uuid'

export function registerFlowHandlers(db: Database.Database, sessionManager: SessionManager) {
  const executor = new FlowExecutor(db, sessionManager)

  sessionManager.setFlowExecutor(executor)

  const getFlow = (id: string) => db.prepare('SELECT * FROM flows WHERE id = ?').get(id) as {
    id: string; nodes: string; edges: string; is_active: number; account_ids: string
  } | undefined
  const getAccount = db.prepare('SELECT id FROM accounts WHERE id = ?')
  const checkAccounts = (accountIds: string[]) => {
    if (!Array.isArray(accountIds) || !accountIds.length || accountIds.some(id => !getAccount.get(id))) {
      throw new Error('Select at least one WhatsApp account for this bot.')
    }
  }

  ipcMain.handle('flows:list', () => {
    return db.prepare('SELECT id, name, description, is_active, account_ids, created_at, updated_at FROM flows ORDER BY created_at DESC').all().map((f: any) => ({
      ...f,
      account_ids: JSON.parse(f.account_ids || '[]'),
    }))
  })

  ipcMain.handle('flows:get', (_e, id: string) => {
    const f = db.prepare('SELECT * FROM flows WHERE id = ?').get(id) as any
    if (!f) return null
    return {
      ...f,
      nodes: JSON.parse(f.nodes || '[]'),
      edges: JSON.parse(f.edges || '[]'),
      account_ids: JSON.parse(f.account_ids || '[]'),
    }
  })

  ipcMain.handle('flows:create', (_e, data: any) => {
    const id = uuidv4()
    db.prepare(`
      INSERT INTO flows (id, name, description, nodes, edges, account_ids)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      id, data.name, data.description || '',
      JSON.stringify(data.nodes || []),
      JSON.stringify(data.edges || []),
      JSON.stringify(data.accountIds || [])
    )
    return db.prepare('SELECT * FROM flows WHERE id = ?').get(id)
  })

  ipcMain.handle('flows:update', (_e, id: string, data: any) => {
    const existing = getFlow(id)
    if (!existing) throw new Error('Chatbot workflow not found.')
    if (existing.is_active) {
      checkAccounts(data.accountIds)
      validateFlow(data.nodes || [], data.edges || [])
    }
    const nodes = JSON.stringify(data.nodes || [])
    const edges = JSON.stringify(data.edges || [])
    const accounts = JSON.stringify(data.accountIds || [])
    db.transaction(() => {
      if (nodes !== existing.nodes || edges !== existing.edges || accounts !== existing.account_ids) {
        db.prepare('DELETE FROM flow_waiting_replies WHERE flow_id = ?').run(id)
      }
      db.prepare(`
      UPDATE flows SET name = ?, description = ?, nodes = ?, edges = ?, account_ids = ?, updated_at = unixepoch()
      WHERE id = ?
      `).run(data.name, data.description || '', nodes, edges, accounts, id)
    })()
    const f = db.prepare('SELECT * FROM flows WHERE id = ?').get(id) as any
    return { ...f, nodes: JSON.parse(f.nodes), edges: JSON.parse(f.edges), account_ids: JSON.parse(f.account_ids) }
  })

  ipcMain.handle('flows:delete', (_e, id: string) => {
    db.prepare('DELETE FROM flows WHERE id = ?').run(id)
    return true
  })

  ipcMain.handle('flows:activate', (_e, id: string, accountIds: string[]) => {
    const flow = getFlow(id)
    if (!flow) throw new Error('Chatbot workflow not found.')
    checkAccounts(accountIds)
    validateFlow(JSON.parse(flow.nodes), JSON.parse(flow.edges))
    db.prepare('UPDATE flows SET is_active = 1, account_ids = ? WHERE id = ?')
      .run(JSON.stringify(accountIds), id)
    return true
  })

  ipcMain.handle('flows:deactivate', (_e, id: string) => {
    db.transaction(() => {
      db.prepare('UPDATE flows SET is_active = 0 WHERE id = ?').run(id)
      db.prepare('DELETE FROM flow_waiting_replies WHERE flow_id = ?').run(id)
    })()
    return true
  })

  ipcMain.handle('flows:getLogs', (_e, flowId: string) => {
    return db.prepare('SELECT * FROM flow_logs WHERE flow_id = ? ORDER BY created_at DESC LIMIT 100').all(flowId)
  })
}
