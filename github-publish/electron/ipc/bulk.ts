import { ipcMain } from 'electron'
import type Database from 'better-sqlite3'
import type { SessionManager } from '../services/session-manager.js'
import { BulkSender } from '../services/bulk-sender.js'
import { validateCampaignTiming } from '../services/campaign-recipients.js'
import { v4 as uuidv4 } from 'uuid'

let bulkSender: BulkSender

export function registerBulkHandlers(sessionManager: SessionManager, db: Database.Database) {
  bulkSender = new BulkSender(db, sessionManager)

  ipcMain.handle('bulk:getCampaigns', () => {
    return db.prepare('SELECT * FROM campaigns ORDER BY created_at DESC').all()
  })

  ipcMain.handle('bulk:getCampaignLogs', (_event, campaignId: string) => {
    return db.prepare(`
      WITH attempts AS (
        SELECT id, LAG(attempt_finished_ms) OVER send_order AS previous_finish,
          LAG(next_delay_ms) OVER send_order AS planned_delay_ms
        FROM campaign_logs
        WHERE campaign_id = ? AND attempt_started_ms IS NOT NULL
        WINDOW send_order AS (ORDER BY rowid)
      )
      SELECT log.id, log.phone, log.recipient_name, log.status, log.error, log.sent_at,
        log.attempt_started_ms, log.attempt_finished_ms, attempts.planned_delay_ms,
        MAX(0, log.attempt_started_ms - attempts.previous_finish) AS observed_delay_ms
      FROM campaign_logs AS log
      LEFT JOIN attempts ON attempts.id = log.id
      WHERE log.campaign_id = ?
      ORDER BY log.rowid
    `).all(campaignId, campaignId)
  })

  ipcMain.handle('bulk:createCampaign', (_e, data: any) => {
    validateCampaignTiming(data.delayMin ?? 3, data.delayMax ?? 8, data.dailyCap ?? 200)
    const id = uuidv4()
    db.prepare(`
      INSERT INTO campaigns (id, name, account_ids, contact_ids, phone_numbers, recipients, message_body, delay_min, delay_max, daily_cap, template_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, data.name,
      JSON.stringify(data.accountIds || []),
      data.contactIds ? JSON.stringify(data.contactIds) : null,
      data.phoneNumbers ? JSON.stringify(data.phoneNumbers) : null,
      data.recipients ? JSON.stringify(data.recipients) : null,
      data.messageBody, data.delayMin ?? 3, data.delayMax ?? 8, data.dailyCap ?? 200,
      data.templateId || null
    )
    return db.prepare('SELECT * FROM campaigns WHERE id = ?').get(id)
  })

  ipcMain.handle('bulk:updateCampaign', (_e, id: string, data: any) => {
    if (bulkSender.isRunning(id) || db.prepare('SELECT 1 FROM campaign_logs WHERE campaign_id = ?').get(id)) {
      throw new Error('Create a new draft to edit a campaign that has already started.')
    }
    validateCampaignTiming(data.delayMin ?? 3, data.delayMax ?? 8, data.dailyCap ?? 200)
    db.prepare(`
      UPDATE campaigns SET name = ?, account_ids = ?, contact_ids = ?, phone_numbers = ?, recipients = COALESCE(?, recipients),
        message_body = ?, delay_min = ?, delay_max = ?, daily_cap = ?, template_id = ?, updated_at = unixepoch()
      WHERE id = ?
    `).run(
      data.name, JSON.stringify(data.accountIds || []),
      data.contactIds ? JSON.stringify(data.contactIds) : null,
      data.phoneNumbers ? JSON.stringify(data.phoneNumbers) : null,
      data.recipients ? JSON.stringify(data.recipients) : null,
      data.messageBody, data.delayMin ?? 3, data.delayMax ?? 8, data.dailyCap ?? 200, data.templateId || null, id
    )
    return db.prepare('SELECT * FROM campaigns WHERE id = ?').get(id)
  })

  ipcMain.handle('bulk:deleteCampaign', (_e, id: string) => {
    if (bulkSender.isRunning(id)) throw new Error('Pause the campaign and wait for it to finish before deleting it.')
    db.prepare('DELETE FROM campaigns WHERE id = ?').run(id)
    return true
  })

  ipcMain.handle('bulk:reviewCampaign', async (_e, id: string) => {
    await sessionManager.resolveCampaignOptOuts()
    return bulkSender.review(id)
  })

  ipcMain.handle('bulk:startCampaign', async (_e, id: string, token: string) => {
    await sessionManager.resolveCampaignOptOuts()
    const win = (global as any).__mainWin
    bulkSender.start(id, token, (payload: any) => {
      if (win && !win.isDestroyed()) win.webContents.send('bulk:progress', payload)
    })
    return true
  })

  ipcMain.handle('bulk:pauseCampaign', (_e, id: string) => {
    bulkSender.pause(id)
    return true
  })

  // Templates
  ipcMain.handle('bulk:getTemplates', () => {
    return db.prepare('SELECT * FROM templates ORDER BY created_at DESC').all()
  })

  ipcMain.handle('bulk:saveTemplate', (_e, data: any) => {
    const id = data.id || uuidv4()
    if (data.id) {
      db.prepare('UPDATE templates SET name = ?, body = ?, variables = ? WHERE id = ?')
        .run(data.name, data.body, JSON.stringify(data.variables || []), id)
    } else {
      db.prepare('INSERT INTO templates (id, name, body, variables) VALUES (?, ?, ?, ?)')
        .run(id, data.name, data.body, JSON.stringify(data.variables || []))
    }
    return db.prepare('SELECT * FROM templates WHERE id = ?').get(id)
  })

  ipcMain.handle('bulk:deleteTemplate', (_e, id: string) => {
    db.prepare('DELETE FROM templates WHERE id = ?').run(id)
    return true
  })
}
