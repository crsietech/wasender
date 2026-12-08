import { ipcMain } from 'electron'
import type Database from 'better-sqlite3'
import fs from 'node:fs'
import * as XLSX from 'xlsx'
import { v4 as uuidv4 } from 'uuid'

export function registerContactHandlers(db: Database.Database) {
  ipcMain.handle('contacts:count', () => (db.prepare('SELECT count(*) AS count FROM contacts').get() as { count: number }).count)

  ipcMain.handle('contacts:list', (_e, filter?: any) => {
    let query = 'SELECT c.*, l.name as label_name, l.color as label_color FROM contacts c LEFT JOIN labels l ON c.label_id = l.id'
    const params: any[] = []
    const where: string[] = []
    if (filter?.search) {
      where.push("(c.name LIKE ? OR c.phone LIKE ?)")
      params.push(`%${filter.search}%`, `%${filter.search}%`)
    }
    if (filter?.labelId) {
      where.push('c.label_id = ?')
      params.push(filter.labelId)
    }
    if (where.length) query += ' WHERE ' + where.join(' AND ')
    query += ' ORDER BY c.name ASC'
    return db.prepare(query).all(...params)
  })

  ipcMain.handle('contacts:create', (_e, data: any) => {
    const id = uuidv4()
    db.prepare('INSERT INTO contacts (id, name, phone, email, notes, label_id) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, data.name, data.phone, data.email || null, data.notes || null, data.labelId || null)
    return db.prepare('SELECT * FROM contacts WHERE id = ?').get(id)
  })

  ipcMain.handle('contacts:update', (_e, id: string, data: any) => {
    db.prepare('UPDATE contacts SET name = ?, phone = ?, email = ?, notes = ?, label_id = ?, updated_at = unixepoch() WHERE id = ?')
      .run(data.name, data.phone, data.email || null, data.notes || null, data.labelId || null, id)
    return db.prepare('SELECT * FROM contacts WHERE id = ?').get(id)
  })

  ipcMain.handle('contacts:delete', (_e, id: string) => {
    db.prepare('DELETE FROM contacts WHERE id = ?').run(id)
    return true
  })

  ipcMain.handle('contacts:importCSV', (_e, filePath: string) => {
    const content = fs.readFileSync(filePath, 'utf8')
    if (!content.trim()) return { imported: 0 }
    const workbook = XLSX.read(content.replace(/^\uFEFF/, ''), { type: 'string', raw: true })
    const sheet = workbook.Sheets[workbook.SheetNames[0]]
    if (!sheet) return { imported: 0 }
    const [header = [], ...rows] = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, defval: '', raw: true, blankrows: false })
    const columns = header.map(value => String(value).trim().toLowerCase())
    const index = (names: string[]) => columns.findIndex(name => names.includes(name))
    const phoneIndex = index(['phone', 'mobile', 'number'])
    if (phoneIndex < 0) throw new Error('CSV needs a Phone, Mobile, or Number column.')
    const nameIndex = index(['name', 'full name', 'contact name'])
    const emailIndex = index(['email'])
    const notesIndex = index(['notes'])
    const insert = db.prepare('INSERT OR IGNORE INTO contacts (id, name, phone, email, notes) VALUES (?, ?, ?, ?, ?)')
    const imported = db.transaction(() => {
      const phoneKey = (phone: string) => phone.replace(/\D/g, '') || phone
      const existing = db.prepare('SELECT phone FROM contacts').all() as { phone: string }[]
      const phones = new Set(existing.map(contact => phoneKey(contact.phone)))
      let count = 0
      for (const row of rows) {
        const phone = String(row[phoneIndex] ?? '').trim().replace(/^'(?=\+|0)/, '')
        if (!phone || phones.has(phoneKey(phone))) continue
        const name = String(row[nameIndex] || '').trim() || 'Unknown'
        count += insert.run(uuidv4(), name, phone, row[emailIndex] || null, row[notesIndex] || null).changes
        phones.add(phoneKey(phone))
      }
      return count
    })()
    return { imported }
  })

  ipcMain.handle('contacts:exportCSV', (_e, filePath: string) => {
    const contacts = db.prepare('SELECT name, phone, email, notes FROM contacts ORDER BY name').all() as Record<string, string | null>[]
    const csvCell = (value: string | null, phone = false) => {
      const field = value ?? ''
      const needsText = /^\s*[=+@-]|^[\t\r\n]/.test(field) || (phone && /^0\d/.test(field))
      return `"${(needsText ? "'" + field : field).replace(/"/g, '""')}"`
    }
    const rows = contacts.map(contact => [
      csvCell(contact.name), csvCell(contact.phone, true), csvCell(contact.email), csvCell(contact.notes),
    ].join(','))
    fs.writeFileSync(filePath, '\uFEFF' + ['Name,Phone,Email,Notes', ...rows].join('\r\n'), 'utf8')
    return { exported: contacts.length }
  })

  ipcMain.handle('contacts:getLabels', () => {
    return db.prepare('SELECT * FROM labels ORDER BY name').all()
  })

  ipcMain.handle('contacts:createLabel', (_e, name: string, color: string) => {
    const id = uuidv4()
    db.prepare('INSERT INTO labels (id, name, color) VALUES (?, ?, ?)').run(id, name, color)
    return db.prepare('SELECT * FROM labels WHERE id = ?').get(id)
  })
}
