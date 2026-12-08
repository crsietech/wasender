/* eslint-disable @typescript-eslint/no-explicit-any */
import { formatCampaignMessage, mergeCampaignRecipients, normalizeCampaignPhone } from '../electron/services/campaign-recipients'
/**
 * Browser-mode mock for window.wasender
 * Activated only when window.wasender is not already set (i.e. NOT inside Electron).
 * Uses localStorage to persist data across browser refreshes.
 *
 * This lets you fully use the React UI during `npm run dev` without Electron running.
 */

function load<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback } catch { return fallback }
}
function save(key: string, value: unknown) {
  localStorage.setItem(key, JSON.stringify(value))
}

let accounts: Account[] = load('mock_accounts', [])
let contacts: Contact[] = load('mock_contacts', [])
let labels: Label[] = load('mock_labels', [])
let campaigns: Campaign[] = load('mock_campaigns', [])
let templates: Template[] = load('mock_templates', [])
let flows: Flow[] = load('mock_flows', [])
let messages: Message[] = load('mock_messages', [])

const statusListeners: Array<(p: any) => void> = []
const qrListeners: Array<(p: any) => void> = []
const newMsgListeners: Array<(p: any) => void> = []
const chatUpdateListeners: Array<(p: any) => void> = []
const bulkProgressListeners: Array<(p: any) => void> = []
const winMaxListeners: Array<(v: boolean) => void> = []

let lockEnabled = false
let locked = false
let pinHash = ''

function uuid(): string {
  // Manual UUID v4 — compatible with ES2020 lib target (no crypto.randomUUID)
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

export function installMockWasender() {
  if ((window as any).wasender) return // Already set by Electron preload

  // Use 'any' cast to avoid strict function parameter contravariance issues
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mock: any = {
    win: {
      minimize: () => {},
      maximize: () => {},
      close: () => {},
      isMaximized: async () => false,
      onMaximized: (cb: (v: boolean) => void) => { winMaxListeners.push(cb); return () => {} },
    },

    lock: {
      isLockEnabled: async () => lockEnabled,
      isLocked: async () => locked,
      setup: async (pin: string) => { lockEnabled = true; locked = false; pinHash = pin },
      verify: async (pin: string) => { const ok = pin === pinHash; if (ok) locked = false; return ok },
      disable: async (pin: string) => { if (pin === pinHash) { lockEnabled = false; pinHash = ''; return true } return false },
      lock: async () => { if (lockEnabled) locked = true; return true },
    },

    accounts: {
      list: async () => accounts,
      create: async (data: any) => {
        const acc: Account = {
          id: uuid(), name: data.name, phone: '', status: 'disconnected',
          proxy_type: data.proxyType || null, proxy_host: data.proxyHost || null,
          proxy_port: data.proxyPort || null, avatar: null, created_at: Date.now(),
        }
        accounts = [acc, ...accounts]
        save('mock_accounts', accounts)
        return acc
      },
      update: async (id: string, data: any) => {
        accounts = accounts.map(a => a.id === id ? { ...a, ...data, proxy_type: data.proxyType ?? a.proxy_type } : a)
        save('mock_accounts', accounts)
        return accounts.find(a => a.id === id)!
      },
      delete: async (id: string) => {
        accounts = accounts.filter(a => a.id !== id)
        save('mock_accounts', accounts)
        return true
      },
      connect: async (id: string) => {
        // Simulate QR flow in browser
        accounts = accounts.map(a => a.id === id ? { ...a, status: 'connecting' } : a)
        save('mock_accounts', accounts)
        statusListeners.forEach(cb => cb({ id, status: 'connecting' }))
        setTimeout(() => {
          statusListeners.forEach(cb => cb({ id, status: 'qr' }))
          // Generate a demo QR placeholder image (no real QR in browser mode)
          const canvas = document.createElement('canvas')
          canvas.width = 280; canvas.height = 280
          const ctx = canvas.getContext('2d')!
          ctx.fillStyle = '#ffffff'
          ctx.fillRect(0, 0, 280, 280)
          ctx.fillStyle = '#000000'
          ctx.font = 'bold 14px sans-serif'
          ctx.textAlign = 'center'
          ctx.fillText('QR (browser demo)', 140, 130)
          ctx.fillText('Run in Electron for real QR', 140, 155)
          qrListeners.forEach(cb => cb({ id, qr: '', qrDataUrl: canvas.toDataURL() }))
        }, 1000)
        return true
      },
      disconnect: async (id: string) => {
        accounts = accounts.map(a => a.id === id ? { ...a, status: 'disconnected' } : a)
        save('mock_accounts', accounts)
        statusListeners.forEach(cb => cb({ id, status: 'disconnected' }))
        return true
      },
      getQR: async () => '',
      openBrowser: async () => { window.open('https://web.whatsapp.com/', '_blank', 'noopener,noreferrer'); return true },
      openExternalBrowser: async () => { window.open('https://web.whatsapp.com/', '_blank', 'noopener,noreferrer') },
      onStatusChange: (cb: (p: any) => void) => { statusListeners.push(cb); return () => {} },
      onQR: (cb: (p: any) => void) => { qrListeners.push(cb); return () => {} },
    },

    messages: {
      getChats: async (accountId: string) => {
        const seen = new Map<string, Message>()
        messages.filter(m => m.account_id === accountId).forEach(m => {
          if (!seen.has(m.jid) || m.timestamp > seen.get(m.jid)!.timestamp) seen.set(m.jid, m)
        })
        return Array.from(seen.values()).map(m => ({
          jid: m.jid, account_id: accountId, display_name: m.push_name || m.jid,
          name: m.push_name || '', unread_count: 0,
          last_message_body: m.body, last_message_ts: m.timestamp,
          is_group: m.jid.endsWith('@g.us') ? 1 : 0, pinned: 0, archived: 0,
        }))
      },
      getMessages: async (accountId: string, jid: string, limit = 50) =>
        messages.filter(m => m.account_id === accountId && m.jid === jid).slice(-limit),
      send: async (accountId: string, jid: string, text: string) => {
        const msg: Message = {
          id: uuid(), account_id: accountId, jid, from_me: 1, sender_jid: 'me',
          push_name: 'Me', message_type: 'text', body: text, timestamp: Date.now(), status: 'sent',
        }
        messages = [...messages, msg]
        save('mock_messages', messages)
        chatUpdateListeners.forEach(cb => cb({ accountId, jid }))
        return msg
      },
      markRead: async (_accountId: string, _jid: string) => true,
      onNewMessage: (cb: (p: any) => void) => { newMsgListeners.push(cb); return () => {} },
      onChatUpdate: (cb: (p: any) => void) => { chatUpdateListeners.push(cb); return () => {} },
    },

    bulk: {
      getCampaigns: async () => campaigns,
      getCampaignLogs: async () => [],
      createCampaign: async (data: any) => {
        const c: Campaign = {
          id: uuid(), name: data.name, status: 'draft',
          account_ids: JSON.stringify(data.accountIds || []),
          phone_numbers: JSON.stringify(data.phoneNumbers || []),
          recipients: JSON.stringify(data.recipients || []),
          contact_ids: JSON.stringify(data.contactIds || []),
          message_body: data.messageBody || '', delay_min: data.delayMin ?? 3,
          delay_max: data.delayMax ?? 8, daily_cap: data.dailyCap ?? 200,
          total_sent: 0, total_failed: 0, created_at: Date.now(),
        }
        campaigns = [c, ...campaigns]
        save('mock_campaigns', campaigns)
        return c
      },
      updateCampaign: async (id: string, data: any) => {
        campaigns = campaigns.map(c => c.id === id ? {
          ...c, name: data.name, account_ids: JSON.stringify(data.accountIds || []),
          phone_numbers: JSON.stringify(data.phoneNumbers || []), recipients: JSON.stringify(data.recipients || []),
          contact_ids: JSON.stringify(data.contactIds || []), message_body: data.messageBody,
          delay_min: data.delayMin, delay_max: data.delayMax, daily_cap: data.dailyCap,
        } : c)
        save('mock_campaigns', campaigns)
        return campaigns.find(c => c.id === id)!
      },
      deleteCampaign: async (id: string) => {
        campaigns = campaigns.filter(c => c.id !== id)
        save('mock_campaigns', campaigns)
        return true
      },
      reviewCampaign: async (id: string): Promise<CampaignReview> => {
        const c = campaigns.find(row => row.id === id)
        if (!c) throw new Error('Campaign unavailable.')
        const input = [...JSON.parse(c.recipients || '[]'), ...(JSON.parse(c.phone_numbers || '[]') as string[]).map(phone => ({ phone, name: '' }))]
        const recipients = mergeCampaignRecipients(input)
        const invalid = input.filter(row => !normalizeCampaignPhone(row.phone)).length
        return {
          token: JSON.stringify(c), eligible: recipients.length, optedOut: 0, unresolvedOptOuts: 0,
          invalid, duplicates: input.length - invalid - recipients.length,
          missingNames: recipients.filter(row => !row.name).length, remainingToday: c.daily_cap,
          delayMin: c.delay_min, delayMax: c.delay_max,
          samples: recipients.slice(0, 3).map(row => ({ ...row, message: formatCampaignMessage(c.message_body, row) })),
        }
      },
      startCampaign: async (id: string, token: string) => {
        if (!campaigns.some(c => c.id === id && JSON.stringify(c) === token)) throw new Error('Review the updated campaign before sending.')
        campaigns = campaigns.map(c => c.id === id ? { ...c, status: 'running' } : c)
        save('mock_campaigns', campaigns)
        // Simulate progress
        setTimeout(() => {
          bulkProgressListeners.forEach(cb => cb({ campaignId: id, event: 'done', status: 'completed' }))
          campaigns = campaigns.map(c => c.id === id ? { ...c, status: 'completed' } : c)
          save('mock_campaigns', campaigns)
        }, 2000)
        return true
      },
      pauseCampaign: async (id: string) => {
        campaigns = campaigns.map(c => c.id === id ? { ...c, status: 'paused' } : c)
        save('mock_campaigns', campaigns)
        return true
      },
      getTemplates: async () => templates,
      saveTemplate: async (data: any) => {
        const existing = templates.find(t => t.id === data.id)
        if (existing) {
          templates = templates.map(t => t.id === data.id ? { ...t, ...data } : t)
        } else {
          templates = [{ id: uuid(), name: data.name, body: data.body, variables: JSON.stringify(data.variables || []), created_at: Date.now() }, ...templates]
        }
        save('mock_templates', templates)
        return templates[0]
      },
      deleteTemplate: async (id: string) => {
        templates = templates.filter(t => t.id !== id)
        save('mock_templates', templates)
        return true
      },
      onProgress: (cb: (p: any) => void) => { bulkProgressListeners.push(cb); return () => {} },
    },

    contacts: {
      count: async () => contacts.length,
      list: async (filter?: any) => {
        let result = contacts
        if (filter?.search) {
          const s = filter.search.toLowerCase()
          result = result.filter(c => c.name.toLowerCase().includes(s) || c.phone.includes(s))
        }
        if (filter?.labelId) result = result.filter(c => c.label_id === filter.labelId)
        return result
      },
      create: async (data: any) => {
        const c: Contact = {
          id: uuid(), name: data.name, phone: data.phone, email: data.email || null,
          notes: data.notes || null, label_id: data.labelId || null,
          label_name: null, label_color: null, created_at: Date.now(),
        }
        contacts = [c, ...contacts]
        save('mock_contacts', contacts)
        return c
      },
      update: async (id: string, data: any) => {
        contacts = contacts.map(c => c.id === id ? { ...c, ...data } : c)
        save('mock_contacts', contacts)
        return contacts.find(c => c.id === id)!
      },
      delete: async (id: string) => {
        contacts = contacts.filter(c => c.id !== id)
        save('mock_contacts', contacts)
        return true
      },
      importCSV: async () => ({ imported: 0 }),
      exportCSV: async () => ({ exported: 0 }),
      getLabels: async () => labels,
      createLabel: async (name: string, color: string) => {
        const l: Label = { id: uuid(), name, color }
        labels = [...labels, l]
        save('mock_labels', labels)
        return l
      },
    },

    flows: {
      list: async () => flows,
      get: async (id: string) => flows.find(f => f.id === id)!,
      create: async (data: any) => {
        const f: Flow = {
          id: uuid(), name: data.name, description: data.description || '',
          is_active: 0, account_ids: data.accountIds || [],
          nodes: data.nodes || [], edges: data.edges || [],
          created_at: Date.now(), updated_at: Date.now(),
        }
        flows = [f, ...flows]
        save('mock_flows', flows)
        return f
      },
      update: async (id: string, data: any) => {
        flows = flows.map(f => f.id === id ? { ...f, ...data, updated_at: Date.now() } : f)
        save('mock_flows', flows)
        return flows.find(f => f.id === id)!
      },
      delete: async (id: string) => {
        flows = flows.filter(f => f.id !== id)
        save('mock_flows', flows)
        return true
      },
      activate: async (id: string, accountIds: string[]) => {
        flows = flows.map(f => f.id === id ? { ...f, is_active: 1, account_ids: accountIds } : f)
        save('mock_flows', flows)
        return true
      },
      deactivate: async (id: string) => {
        flows = flows.map(f => f.id === id ? { ...f, is_active: 0 } : f)
        save('mock_flows', flows)
        return true
      },
      getLogs: async () => [],
    },

    showOpenDialog: async () => ({ canceled: true, filePaths: [] }),
    showSaveDialog: async () => ({ canceled: true, filePath: undefined }),


  }

  ;(window as any).wasender = mock
  console.info('[WASender] Browser mock API installed — data saved to localStorage.')
}
