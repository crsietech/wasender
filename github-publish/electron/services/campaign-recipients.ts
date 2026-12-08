export interface CampaignRecipient {
  phone: string
  name: string
}

export function normalizeCampaignPhone(value: unknown): string {
  if (typeof value !== 'string' && !(typeof value === 'number' && Number.isSafeInteger(value))) return ''
  const text = String(value).trim().replace(/^'(?=\+)/, '')
  if (!/^\+?[\d() .-]+$/.test(text)) return ''
  const digits = text.replace(/\D/g, '')
  return /^[1-9]\d{6,14}$/.test(digits) ? digits : ''
}

export function mergeCampaignRecipients(rows: CampaignRecipient[]): CampaignRecipient[] {
  const unique = new Map<string, CampaignRecipient>()
  for (const row of rows) {
    const phone = normalizeCampaignPhone(row.phone)
    if (!phone || unique.get(phone)?.name) continue
    unique.set(phone, { phone, name: typeof row.name === 'string' ? row.name.trim() : '' })
  }
  return [...unique.values()]
}

export function formatCampaignMessage(message: string, recipient: CampaignRecipient) {
  return message.replace(/\{\{\s*(name|phone)\s*\}\}/gi, (_, field: string) =>
    field.toLowerCase() === 'name' ? recipient.name || 'there' : recipient.phone,
  )
}

export function validateCampaignTiming(min: number, max: number, dailyCap: number) {
  if (!Number.isFinite(min) || !Number.isFinite(max) || min < 0 || max < min || max > 2147483) {
    throw new Error('Enter a valid delay in seconds. Maximum delay must be at least the minimum.')
  }
  if (!Number.isInteger(dailyCap) || dailyCap < 1) {
    throw new Error('Enter a positive whole number for the daily campaign limit.')
  }
}
