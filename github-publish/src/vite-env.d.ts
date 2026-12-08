/// <reference types="vite/client" />

/** Global WASender IPC API exposed via preload */
declare interface Window {
  wasender: {
    openDeveloperWebsite?: () => Promise<void>
    win: {
      minimize: () => void
      maximize: () => void
      close: () => void
      isMaximized: () => Promise<boolean>
      onMaximized: (cb: (v: boolean) => void) => () => void
    }
    lock: {
      isLockEnabled: () => Promise<boolean>
      isLocked: () => Promise<boolean>
      setup: (pin: string) => Promise<void>
      verify: (pin: string) => Promise<boolean>
      disable: (pin: string) => Promise<boolean>
      lock: () => Promise<boolean>
    }
    accounts: {
      list: () => Promise<Account[]>
      create: (data: Partial<Account>) => Promise<Account>
      update: (id: string, data: Partial<Account>) => Promise<Account>
      delete: (id: string) => Promise<boolean>
      connect: (id: string) => Promise<boolean>
      disconnect: (id: string) => Promise<boolean>
      getQR: (id: string) => Promise<string>
      openBrowser: (id: string) => Promise<boolean>
      openExternalBrowser: () => Promise<void>
      onStatusChange: (cb: (p: AccountStatusPayload) => void) => () => void
      onQR: (cb: (p: { id: string; qr: string }) => void) => () => void
    }
    messages: {
      getChats: (accountId: string) => Promise<Chat[]>
      getMessages: (accountId: string, jid: string, limit?: number) => Promise<Message[]>
      markRead: (accountId: string, jid: string) => Promise<boolean>
      send: (accountId: string, jid: string, text: string) => Promise<{ id: string; timestamp: number }>
      onNewMessage: (cb: (p: any) => void) => () => void
      onChatUpdate: (cb: (p: { accountId: string; jid?: string; previousJid?: string; history?: boolean }) => void) => () => void
    }
    bulk: {
      getCampaigns: () => Promise<Campaign[]>
      getCampaignLogs: (id: string) => Promise<CampaignLog[]>
      createCampaign: (data: any) => Promise<Campaign>
      updateCampaign: (id: string, data: any) => Promise<Campaign>
      deleteCampaign: (id: string) => Promise<boolean>
      reviewCampaign: (id: string) => Promise<CampaignReview>
      startCampaign: (id: string, token: string) => Promise<boolean>
      pauseCampaign: (id: string) => Promise<boolean>
      getTemplates: () => Promise<Template[]>
      saveTemplate: (data: any) => Promise<Template>
      deleteTemplate: (id: string) => Promise<boolean>
      onProgress: (cb: (p: any) => void) => () => void
    }
    contacts: {
      count: () => Promise<number>
      list: (filter?: any) => Promise<Contact[]>
      create: (data: any) => Promise<Contact>
      update: (id: string, data: any) => Promise<Contact>
      delete: (id: string) => Promise<boolean>
      importCSV: (filePath: string) => Promise<{ imported: number }>
      exportCSV: (filePath: string) => Promise<{ exported: number }>
      getLabels: () => Promise<Label[]>
      createLabel: (name: string, color: string) => Promise<Label>
    }
    flows: {
      list: () => Promise<Flow[]>
      get: (id: string) => Promise<Flow>
      create: (data: any) => Promise<Flow>
      update: (id: string, data: any) => Promise<Flow>
      delete: (id: string) => Promise<boolean>
      activate: (id: string, accountIds: string[]) => Promise<boolean>
      deactivate: (id: string) => Promise<boolean>
      getLogs: (flowId: string) => Promise<FlowLog[]>
    }
    showOpenDialog: (options: any) => Promise<any>
    showSaveDialog: (options: any) => Promise<any>
    scraper: {
      start: (config: { keyword: string; location: string; source: string; maxResults: number; proxy?: string; autoSave: boolean; emailOnly?: boolean }) => Promise<ScrapeRun>
      stop: () => Promise<ScrapeRun | null>
      getRun: () => Promise<ScrapeRun | null>
      onProgress: (cb: (payload: { id: string; lead: Lead }) => void) => () => void
      onComplete: (cb: (run: ScrapeRun) => void) => () => void
    }
    leads: {
      updateFollowUp: (id: string, data: { status: LeadFollowUpStatus; date: string | null; notes: string }) => Promise<Lead>
      save: (lead: Lead) => Promise<{ success: boolean; id: string }>
      saveBulk: (leads: Lead[]) => Promise<{ success: boolean; count: number; updated: number; duplicates: number }>
      getAll: () => Promise<Lead[]>
      checkPhoneFormats: () => Promise<void>
      delete: (id: string) => Promise<{ success: boolean }>
      deleteBulk: (ids: string[]) => Promise<{ success: boolean; count: number }>
      clear: () => Promise<{ success: boolean }>
    }
  }
}

// Domain models
interface Account {
  id: string
  name: string
  phone: string
  status: 'disconnected' | 'connecting' | 'qr' | 'connected' | 'reconnecting' | 'error'
  proxy_type: 'socks5' | 'http' | null
  proxy_host: string | null
  proxy_port: number | null
  avatar: string | null
  created_at: number
}

interface AccountStatusPayload {
  id: string
  status: Account['status']
  phone?: string
  error?: string
}

interface Chat {
  jid: string
  account_id: string
  display_name: string
  name: string
  unread_count: number
  last_message_body: string
  last_message_ts: number
  is_group: number
  pinned: number
  archived: number
}

interface Message {
  id: string
  account_id: string
  jid: string
  from_me: number
  sender_jid: string
  push_name: string
  message_type: string
  body: string
  timestamp: number
  status: string
  /** Populated when this message is a reply to another message */
  quoted?: {
    id: string
    body: string
    type: string
    sender: string
  } | null
}

interface Contact {
  id: string
  name: string
  phone: string
  email: string | null
  notes: string | null
  label_id: string | null
  label_name: string | null
  label_color: string | null
  created_at: number
}

interface Label {
  id: string
  name: string
  color: string
}

interface Campaign {
  id: string
  name: string
  status: 'draft' | 'running' | 'paused' | 'completed'
  account_ids: string
  contact_ids?: string | null
  phone_numbers?: string | null
  recipients?: string | null
  template_id?: string | null
  message_body: string
  delay_min: number
  delay_max: number
  daily_cap: number
  sent_today?: number
  total_sent: number
  total_failed: number
  created_at: number
}

interface CampaignReview {
  token: string
  eligible: number
  optedOut: number
  unresolvedOptOuts: number
  invalid: number
  duplicates: number
  missingNames: number
  remainingToday: number
  delayMin: number
  delayMax: number
  samples: { phone: string; name: string; message: string }[]
}

interface CampaignLog {
  id: string
  phone: string
  recipient_name: string | null
  status: string
  error: string | null
  sent_at: number | null
  attempt_started_ms: number | null
  attempt_finished_ms: number | null
  planned_delay_ms: number | null
  observed_delay_ms: number | null
}

interface Template {
  id: string
  name: string
  body: string
  variables: string
  created_at: number
}

interface Flow {
  id: string
  name: string
  description: string
  is_active: number
  account_ids: string[]
  nodes: FlowNode[]
  edges: FlowEdge[]
  created_at: number
  updated_at: number
}

interface FlowNode {
  id: string
  type: 'trigger' | 'condition' | 'response' | 'delay' | 'wait_reply' | 'end' | 'api' | 'ai'
  position: { x: number; y: number }
  data: Record<string, any>
  nextNodeId?: string
  branches?: Array<{ condition: string; value: string; nodeId: string }>
}

interface FlowEdge {
  id: string
  source: string
  target: string
  sourceHandle?: string | null
  label?: string
}

interface FlowLog {
  id: string
  flow_id: string
  account_id: string
  contact_jid: string
  completed: number
  created_at: number
}

type LeadFollowUpStatus = 'New' | 'Contacted' | 'Replied' | 'Closed'

interface Lead {
  id?: string
  name: string
  business?: string
  phone?: string
  email?: string
  category?: string
  source?: string
  status?: string
  city?: string
  address?: string
  website?: string
  follow_up_status?: LeadFollowUpStatus
  follow_up_date?: string | null
  notes?: string
  created_at?: number
  updated_at?: number
}

interface ScrapeRun {
  id: string
  status: 'running' | 'stopping' | 'completed' | 'empty' | 'canceled' | 'failed'
  leads: Lead[]
  error?: string
  saved?: { count: number; updated: number; duplicates: number }
}
