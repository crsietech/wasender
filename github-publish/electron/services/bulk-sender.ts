import type Database from 'better-sqlite3'
import type { SessionManager } from './session-manager.js'
import { setTimeout as delay } from 'node:timers/promises'
import { createHash, randomUUID } from 'node:crypto'
import { formatCampaignMessage, mergeCampaignRecipients, normalizeCampaignPhone, validateCampaignTiming, type CampaignRecipient } from './campaign-recipients.js'

interface CampaignRow {
  id: string
  status: string
  account_ids: string
  contact_ids: string | null
  phone_numbers: string | null
  recipients: string | null
  message_body: string
  delay_min: number
  delay_max: number
  daily_cap: number
}

type CampaignProgress = { campaignId: string; event: string; status?: string; reason?: string }
type QueueRow = CampaignRecipient & { id?: string; status: string }
const pending = (status: string) => status === 'pending' || status === 'retry'
const optOutReason = 'Recipient replied STOP'

export class BulkSender {
  private running = new Map<string, AbortController>()

  constructor(private db: Database.Database, private sessions: SessionManager) {
    // An interrupted send could have reached WhatsApp. Keep it out of the retry queue.
    this.db.exec(`
      UPDATE campaign_logs SET status = 'uncertain', error = 'Delivery could not be confirmed after restart'
      WHERE status = 'processing';
      UPDATE campaigns SET status = 'paused' WHERE status = 'running';
    `)
  }

  isRunning(id: string) {
    return this.running.has(id)
  }

  private countSentToday(id: string) {
    return (this.db.prepare(`
      SELECT count(*) AS count FROM campaign_logs
      WHERE campaign_id = ? AND status = 'sent' AND date(sent_at, 'unixepoch', 'localtime') = date('now', 'localtime')
    `).get(id) as { count: number }).count
  }

  private prepareReview(id: string) {
    if (this.isRunning(id)) throw new Error('Wait for the current campaign run to finish.')
    const campaign = this.db.prepare('SELECT * FROM campaigns WHERE id = ?').get(id) as CampaignRow | undefined
    if (!campaign || campaign.status === 'completed') throw new Error('Choose a draft or paused campaign.')
    const accounts: string[] = JSON.parse(campaign.account_ids)
    if (!accounts.length || accounts.some(account => !this.sessions.getSession(account))) {
      throw new Error('Connect the campaign’s WhatsApp accounts before starting.')
    }

    const contactIds: string[] = campaign.contact_ids ? JSON.parse(campaign.contact_ids) : []
    const contacts = contactIds.length
      ? this.db.prepare('SELECT phone, name FROM contacts WHERE id IN (SELECT value FROM json_each(?))')
        .all(JSON.stringify(contactIds)) as CampaignRecipient[]
      : []
    const imported: CampaignRecipient[] = JSON.parse(campaign.recipients || '[]')
    const manual: string[] = JSON.parse(campaign.phone_numbers || '[]')
    const input = [...imported, ...contacts, ...manual.map(phone => ({ phone, name: '' }))]
    if (!campaign.message_body.trim()) throw new Error('Enter a campaign message.')
    validateCampaignTiming(campaign.delay_min, campaign.delay_max, campaign.daily_cap)
    const sentToday = this.countSentToday(id)
    const optOuts = this.db.prepare('SELECT phone FROM campaign_opt_outs').all() as { phone: string | null }[]
    const blocked = new Set(optOuts.map(row => row.phone))
    const jobs = this.db.prepare('SELECT id, phone, recipient_name AS name, status FROM campaign_logs WHERE campaign_id = ? ORDER BY rowid').all(id) as QueueRow[]
    const handled = new Set(jobs.filter(job => !pending(job.status) && job.status !== 'skipped').map(job => normalizeCampaignPhone(job.phone)))
    const candidates = jobs.length ? jobs.filter(job => pending(job.status)) : mergeCampaignRecipients(input).map(row => ({ ...row, status: 'pending' }) as QueueRow)
    const invalidInput = input.filter(row => !normalizeCampaignPhone(row.phone)).length
    let invalid = invalidInput
    let duplicates = input.length - invalidInput - mergeCampaignRecipients(input).length
    const findContact = this.db.prepare('SELECT name FROM contacts WHERE phone IN (?, ?) ORDER BY id LIMIT 1')
    const queue = candidates.map(job => {
      const phone = normalizeCampaignPhone(job.phone)
      if (!phone) {
        invalid++
        return { ...job, status: 'skipped' }
      }
      if (handled.has(phone)) {
        duplicates++
        return { ...job, status: 'skipped' }
      }
      handled.add(phone)
      const contact = job.name ? undefined : findContact.get(phone, '+' + phone) as { name: string } | undefined
      return { ...job, phone, name: job.name || contact?.name?.trim() || '', status: blocked.has(phone) ? 'opted_out' : job.status }
    })
    const eligible = queue.filter(job => pending(job.status))
    const remainingToday = Math.max(0, campaign.daily_cap - sentToday)
    const review = {
      token: createHash('sha256').update(JSON.stringify({ campaign, queue, remainingToday, optOuts })).digest('hex'),
      eligible: eligible.length,
      optedOut: jobs.filter(job => job.status === 'opted_out').length + queue.filter(job => job.status === 'opted_out').length,
      unresolvedOptOuts: optOuts.filter(row => !row.phone).length,
      invalid,
      duplicates,
      missingNames: eligible.filter(job => !job.name).length,
      remainingToday,
      delayMin: campaign.delay_min,
      delayMax: campaign.delay_max,
      samples: eligible.slice(0, 3).map(({ phone, name }) => ({ phone, name, message: formatCampaignMessage(campaign.message_body, { phone, name }) })),
    }
    return { campaign, accounts, sentToday, jobs, queue, review }
  }

  review(id: string) {
    return this.prepareReview(id).review
  }

  start(id: string, token: string, notify: (event: CampaignProgress) => void) {
    const { campaign, accounts, sentToday, jobs, queue, review } = this.prepareReview(id)
    if (token !== review.token) throw new Error('The campaign changed. Review the updated recipients before sending.')
    if (!review.eligible) throw new Error('There are no eligible recipients to send to.')
    if (!review.remainingToday) throw new Error('The campaign reached its daily send limit.')
    this.db.transaction(() => {
      if (!jobs.length) {
        const insert = this.db.prepare('INSERT INTO campaign_logs (id, campaign_id, account_id, phone, recipient_name, status, error) VALUES (?, ?, ?, ?, ?, ?, ?)')
        queue.forEach(({ phone, name, status }, index) => {
          insert.run(randomUUID(), id, accounts[index % accounts.length], phone, name || null, status, status === 'opted_out' ? optOutReason : null)
        })
      } else {
        const update = this.db.prepare('UPDATE campaign_logs SET phone = ?, recipient_name = ?, status = ?, error = ? WHERE id = ?')
        for (const job of queue) {
          update.run(job.phone, job.name || null, job.status, job.status === 'opted_out' ? optOutReason : null, job.id)
        }
      }
      this.db.prepare("UPDATE campaigns SET status = 'running', sent_today = ? WHERE id = ?").run(sentToday, id)
    })()

    const controller = new AbortController()
    this.running.set(id, controller)
    notify({ campaignId: id, event: 'started', status: 'running' })
    void this.run(campaign, controller.signal, notify)
  }

  private async run(campaign: CampaignRow, signal: AbortSignal, notify: (event: CampaignProgress) => void) {
    const id = campaign.id
    let status = 'paused'
    let reason: string | undefined
    try {
      const nextJob = this.db.prepare("SELECT id, phone, recipient_name, account_id FROM campaign_logs WHERE campaign_id = ? AND status IN ('pending', 'retry') ORDER BY rowid LIMIT 1")
      const lastAttempt = this.db.prepare(`
        SELECT attempt_finished_ms, next_delay_ms FROM campaign_logs
        WHERE campaign_id = ? AND attempt_finished_ms IS NOT NULL
        ORDER BY rowid DESC LIMIT 1
      `)
      const beginJob = this.db.prepare("UPDATE campaign_logs SET status = 'processing', error = NULL, attempt_started_ms = ? WHERE id = ?")
      const isBlocked = this.db.prepare('SELECT 1 FROM campaign_opt_outs WHERE phone = ?')
      const skipOptOut = this.db.prepare("UPDATE campaign_logs SET status = 'opted_out', error = ? WHERE id = ?")
      const finishJob = this.db.prepare(`
        UPDATE campaign_logs SET status = ?, error = ?, sent_at = ?, attempt_finished_ms = ?, next_delay_ms = ? WHERE id = ?
      `)
      while (!signal.aborted) {
        const job = nextJob.get(id) as { id: string; phone: string; recipient_name: string | null; account_id: string } | undefined
        if (!job) { status = 'completed'; break }
        if (this.countSentToday(id) >= campaign.daily_cap) {
          reason = 'Daily campaign limit reached. Resume on another day.'
          break
        }
        const previous = lastAttempt.get(id) as { attempt_finished_ms: number; next_delay_ms: number | null } | undefined
        if (previous?.next_delay_ms) {
          let remaining = previous.attempt_finished_ms + previous.next_delay_ms - Date.now()
          while (remaining > 0) {
            await delay(Math.min(remaining, previous.next_delay_ms), undefined, { signal })
            remaining = previous.attempt_finished_ms + previous.next_delay_ms - Date.now()
          }
        }
        if (signal.aborted) break
        await this.sessions.resolveCampaignOptOuts()
        if (signal.aborted) break
        if (isBlocked.get(job.phone)) {
          skipOptOut.run(optOutReason, job.id)
          notify({ campaignId: id, event: 'opted_out' })
          continue
        }
        if (!this.sessions.getSession(job.account_id)) {
          reason = 'A sending account disconnected. Reconnect it before resuming.'
          break
        }
        const { phone, account_id: account } = job
        const body = formatCampaignMessage(campaign.message_body, { phone, name: job.recipient_name || '' })
        beginJob.run(Date.now(), job.id)
        notify({ campaignId: id, event: 'processing' })
        let failed: string | null = null
        try {
          await this.sessions.sendMessage(account, `${phone.replace(/\D/g, '')}@s.whatsapp.net`, body)
        } catch (error) {
          failed = (error instanceof Error ? error.message : String(error)) || 'The send attempt failed without an error message.'
        }
        const finishedAt = Date.now()
        const plannedDelay = Math.round((campaign.delay_min + Math.random() * (campaign.delay_max - campaign.delay_min)) * 1000)
        this.db.transaction(() => {
          finishJob.run(failed === null ? 'sent' : 'failed', failed, Math.floor(finishedAt / 1000), finishedAt, plannedDelay, job.id)
          if (failed !== null) this.db.prepare('UPDATE campaigns SET total_failed = total_failed + 1 WHERE id = ?').run(id)
          else this.db.prepare('UPDATE campaigns SET total_sent = total_sent + 1, sent_today = ? WHERE id = ?').run(this.countSentToday(id), id)
        })()
        notify({ campaignId: id, event: failed === null ? 'sent' : 'failed' })
        if (!nextJob.get(id)) { status = 'completed'; break }
        if (this.countSentToday(id) >= campaign.daily_cap) {
          reason = 'Daily campaign limit reached. Resume on another day.'
          break
        }
      }
    } catch (error) {
      if (!signal.aborted) console.error('Campaign operation failed:', error)
    } finally {
      this.running.delete(id)
      this.db.prepare('UPDATE campaigns SET status = ? WHERE id = ?').run(status, id)
      notify({ campaignId: id, event: 'done', status, reason })
    }
  }

  pause(id: string) {
    this.running.get(id)?.abort()
  }
}
