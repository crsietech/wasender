import { ipcMain } from 'electron'
import { randomUUID } from 'node:crypto'
import { runScraper, type ScraperConfig } from '../services/scraper.js'
import { saveLeads } from './leads.js'

type Status = 'running' | 'stopping' | 'completed' | 'empty' | 'canceled' | 'failed'

function publicWebsite(value: string | undefined) {
  if (!value) return ''
  try {
    const website = value.trim()
    const url = new URL(/^[^\s/:]+\.[^\s/:]+(?:\/|$)/.test(website) ? `https://${website}` : website)
    if (!['http:', 'https:'].includes(url.protocol)) return ''
    if (/(^|\.)(justdial\.com|sulekha\.com)$/.test(url.hostname)) return ''
    return url.href
  } catch {
    return ''
  }
}

export function registerScraperHandlers() {
  let latest: {
    id: string
    keyword: string
    status: Status
    leads: Parameters<typeof saveLeads>[0]
    error?: string
    saved?: ReturnType<typeof saveLeads>
  } | null = null
  let active: { controller: AbortController; done: Promise<void> } | null = null

  ipcMain.handle('scraper:getRun', () => latest)

  ipcMain.handle('scraper:start', (event, config: ScraperConfig & { autoSave?: boolean }) => {
    if (active) throw new Error('A scrape is already running.')
    if (!config || !['google-maps', 'justdial', 'sulekha', 'openstreetmap'].includes(config.source)) {
      throw new Error('Choose a supported source.')
    }
    if (typeof config.keyword !== 'string' || !config.keyword.trim() ||
        typeof config.location !== 'string' || !config.location.trim() ||
        !Number.isInteger(config.maxResults) || config.maxResults < 1 || config.maxResults > 1000) {
      throw new Error('Enter a keyword, location, and a result limit from 1 to 1,000.')
    }
    const run: NonNullable<typeof latest> = {
      id: randomUUID(), keyword: config.keyword.trim(), status: 'running', leads: [],
    }
    latest = run
    const controller = new AbortController()
    const send = (channel: string, payload: unknown) => {
      if (!event.sender.isDestroyed()) event.sender.send(channel, payload)
    }
    const listingIds = new Set<string>()
    const done = runScraper({ ...config, keyword: run.keyword, location: config.location.trim() }, controller.signal, lead => {
      if (controller.signal.aborted) return
      const { listingId, ...fields } = lead
      if (listingId && listingIds.has(listingId)) return
      if (listingId) listingIds.add(listingId)
      const phone = fields.phone?.trim() || ''
      const email = fields.email?.replace(/^mailto:/i, '').split('?')[0]
        .split(/[;,]/).map((value: string) => value.trim())
        .find((value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) || ''
      const result = {
        ...fields,
        id: listingId || randomUUID(),
        phone: phone.replace(/\D/g, '').length >= 7 ? phone : '',
        email,
        website: publicWebsite(fields.website),
        category: run.keyword,
      }
      run.leads.push(result)
      send('scraper:progress', { id: run.id, lead: result })
    }).then(() => {
      run.status = controller.signal.aborted ? 'canceled' : run.leads.length ? 'completed' : 'empty'
    }).catch((error: unknown) => {
      run.status = controller.signal.aborted ? 'canceled' : 'failed'
      if (run.status === 'failed') run.error = error instanceof Error ? error.message : String(error)
    }).finally(() => {
      if (config.autoSave && run.leads.length) {
        try {
          run.saved = saveLeads(run.leads)
        } catch (error) {
          const detail = error instanceof Error ? error.message : String(error)
          run.error = [run.error, `Auto-save failed: ${detail}`].filter(Boolean).join(' ')
        }
      }
      active = null
      send('scraper:complete', run)
    })
    active = { controller, done }
    return run
  })

  ipcMain.handle('scraper:stop', async () => {
    if (active && latest) {
      const { controller, done } = active
      latest.status = 'stopping'
      controller.abort()
      await done
    }
    return latest
  })
}
