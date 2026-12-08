import { normalizeCampaignPhone } from './campaign-recipients.js'

export function phoneFromWhatsAppId(value: string | undefined): string {
  const number = value?.match(/^(\d+)(?::\d+)?@(?:s\.whatsapp\.net|c\.us|hosted)$/)?.[1]
  return normalizeCampaignPhone(number)
}

export function lidFromWhatsAppId(value: string | undefined): string | undefined {
  const number = value?.match(/^(\d+)(?::\d+)?@(?:lid|hosted\.lid)$/)?.[1]
  return number ? `${number}@lid` : undefined
}
