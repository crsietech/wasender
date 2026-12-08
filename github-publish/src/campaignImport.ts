import { normalizeCampaignPhone, type CampaignRecipient } from '../electron/services/campaign-recipients'

const phoneHeadings = ['phonenumber', 'phone', 'mobile', 'mobilenumber', 'whatsapp', 'whatsappnumber', 'contactnumber', 'telephone', 'tel']
const nameHeadings = ['fullname', 'contactname', 'customername', 'recipientname', 'name', 'businessname', 'companyname', 'organisationname', 'organizationname', 'company']
const firstNameHeadings = ['firstname', 'givenname', 'forename', 'first']
const lastNameHeadings = ['lastname', 'surname', 'familyname', 'last']

export interface RecipientColumns {
  phone: number
  name: number
  lastName: number
}

export interface RecipientSheet {
  headings: string[]
  rows: unknown[][]
  columns: RecipientColumns
}

const headerKey = (value: unknown) => String(value ?? '').toLowerCase().replace(/[^a-z]/g, '')

export async function readCampaignSheet(file: File): Promise<RecipientSheet> {
  const xlsx = await import('xlsx')
  const workbook = /\.csv$/i.test(file.name)
    ? xlsx.read(await file.text(), { type: 'string', raw: true })
    : xlsx.read(await file.arrayBuffer(), { type: 'array' })
  const sheet = workbook.Sheets[workbook.SheetNames[0]]
  if (!sheet) throw new Error('The spreadsheet is empty.')
  const rows = xlsx.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, blankrows: false, defval: '' })
  if (!rows.length) throw new Error('The spreadsheet is empty.')
  const matchedHeader = rows.slice(0, 10).findIndex(row => row.some(cell => phoneHeadings.includes(headerKey(cell))))
  const headerRow = Math.max(0, matchedHeader)
  const keys = rows[headerRow].map(headerKey)
  const headings = rows[headerRow].map((cell, index) => String(cell || '').trim() || `Column ${index + 1}`)
  const find = (aliases: string[]) => {
    for (const alias of aliases) {
      const index = keys.indexOf(alias)
      if (index >= 0) return index
    }
    return -1
  }
  const fullName = find(nameHeadings)
  return {
    headings,
    rows: rows.slice(headerRow + 1),
    columns: {
      phone: find(phoneHeadings),
      name: fullName >= 0 ? fullName : find(firstNameHeadings),
      lastName: fullName >= 0 ? -1 : find(lastNameHeadings),
    },
  }
}

export function mapCampaignRecipients(rows: unknown[][], columns: RecipientColumns) {
  const recipients = new Map<string, CampaignRecipient>()
  const validRows: CampaignRecipient[] = []
  let invalid = 0
  let duplicates = 0
  if (columns.phone >= 0) {
    for (const row of rows) {
      const phone = normalizeCampaignPhone(row[columns.phone])
      if (!phone) {
        invalid++
        continue
      }
      const name = [columns.name, columns.lastName]
        .filter((column, index, all) => column >= 0 && column !== columns.phone && all.indexOf(column) === index)
        .map(column => String(row[column] ?? '').trim()).filter(Boolean).join(' ')
      validRows.push({ phone, name })
      const existing = recipients.get(phone)
      if (existing) {
        duplicates++
        if (!existing.name && name) existing.name = name
      } else {
        recipients.set(phone, { phone, name })
      }
    }
  }
  return { recipients: [...recipients.values()], validRows, invalid, duplicates }
}
