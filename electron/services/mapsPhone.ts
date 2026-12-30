import { isSupportedCountry, parsePhoneNumberFromString } from 'libphonenumber-js/max'

export function formatMapsPhone(raw: string, country?: string): string {
  if (!country || !isSupportedCountry(country)) return raw
  const parsed = parsePhoneNumberFromString(raw, { defaultCountry: country, extract: false })
  return parsed?.isValid() && !parsed.ext ? parsed.number : raw
}
