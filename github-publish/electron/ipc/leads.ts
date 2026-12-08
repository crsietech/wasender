import { ipcMain } from 'electron'
import { getDb } from '../services/database.js'
import { v4 as uuidv4 } from 'uuid'

interface LeadInput {
  id?: string
  business?: string
  name?: string
  phone?: string
  email?: string
  category?: string
  source?: string
  status?: string
  city?: string
  address?: string
  website?: string
}

const normalize = (value?: string) => (value || '').trim().toLowerCase().replace(/\s+/g, ' ')

function leadKey(lead: LeadInput) {
  const name = normalize(lead.business || lead.name)
  const address = normalize(lead.address)
  const phone = (lead.phone || '').replace(/\D/g, '')
  const location = address || (phone.length >= 6 ? phone : '')
  return location && JSON.stringify([normalize(lead.source || 'Unknown'), name, normalize(lead.city), location])
}

export function saveLeads(leads: LeadInput[]) {
  const db = getDb()
  const insert = db.prepare(`
    INSERT INTO leads (id, name, phone, email, category, source, status, city, address, website)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  const updateContact = db.prepare(`
    UPDATE leads SET phone = ?, email = ?, website = ?, status = ?, updated_at = unixepoch()
    WHERE id = ?
  `)
  return db.transaction(() => {
    const existing = db.prepare('SELECT id, name, phone, email, website, status, source, city, address FROM leads').all() as (LeadInput & { id: string })[]
    const byId = new Map(existing.map(lead => [lead.id, lead]))
    const matchingIds = new Map(existing.map(lead => [leadKey(lead), lead.id]))
    const ids: string[] = []
    let added = 0
    let updated = 0
    for (const lead of leads) {
      const key = leadKey(lead)
      const fallbackId = key && matchingIds.get(key)
      const conflictingListingIds = lead.id?.includes(':') && fallbackId && fallbackId.includes(':') && lead.id !== fallbackId
      const match = (lead.id && byId.get(lead.id)) || (fallbackId && !conflictingListingIds && byId.get(fallbackId))
      if (match) {
        const phone = (match.phone || '').replace(/\D/g, '').length >= 7 ? match.phone : lead.phone || match.phone
        const email = lead.email && !match.email ? lead.email : match.email
        const website = lead.website && !match.website ? lead.website : match.website
        if (phone !== match.phone || email !== match.email || website !== match.website) {
          const status = phone !== match.phone ? 'pending' : match.status
          updateContact.run(phone || null, email || null, website || null, status || 'pending', match.id)
          Object.assign(match, { phone, email, website, status })
          const updatedKey = leadKey(match)
          if (updatedKey) matchingIds.set(updatedKey, match.id)
          updated++
        }
        ids.push(match.id)
        continue
      }
      const id = lead.id || uuidv4()
      insert.run(id, lead.business || lead.name, lead.phone || null, lead.email || null,
        lead.category || 'Uncategorized', lead.source || 'Unknown', lead.status || 'pending',
        lead.city || null, lead.address || null, lead.website || null)
      added++
      ids.push(id)
      byId.set(id, { ...lead, id })
      if (key) matchingIds.set(key, id)
    }
    return { success: true, count: added, updated, duplicates: leads.length - added - updated, ids }
  })()
}

export function registerLeadsHandlers() {
  ipcMain.handle('leads:updateFollowUp', (_, id: string, data: unknown) => {
    const { status, date, notes } = (data || {}) as { status?: unknown; date?: unknown; notes?: unknown }
    if (typeof status !== 'string' || !['New', 'Contacted', 'Replied', 'Closed'].includes(status) || typeof notes !== 'string') {
      throw new Error('Enter a valid follow-up status and notes.')
    }
    if (date !== null && (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date)) {
      throw new Error('Enter a valid follow-up date.')
    }
    const updated = getDb().prepare(`
      UPDATE leads SET follow_up_status = ?, follow_up_date = ?, notes = ?, updated_at = unixepoch()
      WHERE id = ? RETURNING *
    `).get(status, date, notes, id)
    if (!updated) throw new Error('This lead is no longer available.')
    return updated
  })
  ipcMain.handle('leads:save', (_, lead) => {
    const result = saveLeads([lead])
    return { success: true, id: result.ids[0] }
  })
  ipcMain.handle('leads:saveBulk', (_, leads) => saveLeads(leads))
  ipcMain.handle('leads:checkPhoneFormats', () => {
    const db = getDb()
    const rows = db.prepare('SELECT id, phone FROM leads').all() as { id: string; phone: string | null }[]
    const update = db.prepare('UPDATE leads SET status = ?, updated_at = unixepoch() WHERE id = ?')
    db.transaction(() => {
      for (const { id, phone } of rows) {
        const number = (phone || '').trim().replace(/[ ().-]/g, '')
        const status = !number ? 'missing'
          : /^\+[1-9]\d{6,14}$/.test(number) ? 'international_format'
          : /^\d{6,15}$/.test(number) ? 'needs_country_code'
          : 'invalid_format'
        update.run(status, id)
      }
    })()
  })

  // Get all leads
  ipcMain.handle('leads:getAll', async () => {
    const db = getDb()
    try {
      const stmt = db.prepare('SELECT * FROM leads ORDER BY created_at DESC')
      const leads = stmt.all()
      return leads
    } catch (err: any) {
      throw new Error(err.message)
    }
  })

  // Delete a lead
  ipcMain.handle('leads:delete', async (_, id) => {
    const db = getDb()
    try {
      const stmt = db.prepare('DELETE FROM leads WHERE id = ?')
      stmt.run(id)
      return { success: true }
    } catch (err: any) {
      throw new Error(err.message)
    }
  })

  // Bulk delete leads
  ipcMain.handle('leads:deleteBulk', async (_, ids: string[]) => {
    const db = getDb()
    try {
      const stmt = db.prepare('DELETE FROM leads WHERE id = ?')
      const transaction = db.transaction((leadsToDelete) => {
         for (const id of leadsToDelete) {
             stmt.run(id)
         }
      })
      transaction(ids)
      return { success: true, count: ids.length }
    } catch (err: any) {
      console.error('Failed to bulk delete leads:', err)
      throw new Error(err.message)
    }
  })

  // Clear all leads
  ipcMain.handle('leads:clear', async () => {
    const db = getDb()
    try {
      const stmt = db.prepare('DELETE FROM leads')
      stmt.run()
      return { success: true }
    } catch (err: any) {
      throw new Error(err.message)
    }
  })
}
