import { contextBridge, ipcRenderer } from 'electron'

/**
 * Secure IPC bridge between renderer and main process.
 * Only explicitly whitelisted channels are exposed to the renderer.
 */
const api = {
  openDeveloperWebsite: () => ipcRenderer.invoke('app:openDeveloperWebsite'),
  // Window controls
  win: {
    minimize: () => ipcRenderer.send('win:minimize'),
    maximize: () => ipcRenderer.send('win:maximize'),
    close: () => ipcRenderer.send('win:close'),
    isMaximized: () => ipcRenderer.invoke('win:isMaximized'),
    onMaximized: (cb: (v: boolean) => void) => {
      ipcRenderer.on('win:maximized', (_e, v) => cb(v))
      return () => ipcRenderer.removeAllListeners('win:maximized')
    },
  },

  // App lock
  lock: {
    isLockEnabled: () => ipcRenderer.invoke('lock:isEnabled'),
    isLocked: () => ipcRenderer.invoke('lock:isLocked'),
    setup: (pin: string) => ipcRenderer.invoke('lock:setup', pin),
    verify: (pin: string) => ipcRenderer.invoke('lock:verify', pin),
    disable: (pin: string) => ipcRenderer.invoke('lock:disable', pin),
    lock: () => ipcRenderer.invoke('lock:lock'),
  },

  // Accounts / WhatsApp sessions
  accounts: {
    list: () => ipcRenderer.invoke('accounts:list'),
    create: (data: any) => ipcRenderer.invoke('accounts:create', data),
    update: (id: string, data: any) => ipcRenderer.invoke('accounts:update', id, data),
    delete: (id: string) => ipcRenderer.invoke('accounts:delete', id),
    connect: (id: string) => ipcRenderer.invoke('accounts:connect', id),
    disconnect: (id: string) => ipcRenderer.invoke('accounts:disconnect', id),
    getQR: (id: string) => ipcRenderer.invoke('accounts:getQR', id),
    openBrowser: (id: string) => ipcRenderer.invoke('accounts:openBrowser', id),
    openExternalBrowser: () => ipcRenderer.invoke('accounts:openExternalBrowser'),
    onStatusChange: (cb: (payload: any) => void) => {
      ipcRenderer.on('account:statusChange', (_e, p) => cb(p))
      return () => ipcRenderer.removeAllListeners('account:statusChange')
    },
    onQR: (cb: (payload: any) => void) => {
      ipcRenderer.on('account:qr', (_e, p) => cb(p))
      return () => ipcRenderer.removeAllListeners('account:qr')
    },
  },

  // Messages / Chat
  messages: {
    getChats: (accountId: string) => ipcRenderer.invoke('messages:getChats', accountId),
    getMessages: (accountId: string, jid: string, limit?: number) =>
      ipcRenderer.invoke('messages:getMessages', accountId, jid, limit),
    markRead: (accountId: string, jid: string) =>
      ipcRenderer.invoke('messages:markRead', accountId, jid),
    send: (accountId: string, jid: string, text: string) =>
      ipcRenderer.invoke('messages:send', accountId, jid, text),
    onNewMessage: (cb: (payload: any) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, payload: any) => cb(payload)
      ipcRenderer.on('messages:new', listener)
      return () => ipcRenderer.removeListener('messages:new', listener)
    },
    onChatUpdate: (cb: (payload: any) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, payload: any) => cb(payload)
      ipcRenderer.on('messages:chatUpdate', listener)
      return () => ipcRenderer.removeListener('messages:chatUpdate', listener)
    },
  },

  // Bulk messaging
  bulk: {
    getCampaigns: () => ipcRenderer.invoke('bulk:getCampaigns'),
    getCampaignLogs: (id: string) => ipcRenderer.invoke('bulk:getCampaignLogs', id),
    createCampaign: (data: any) => ipcRenderer.invoke('bulk:createCampaign', data),
    updateCampaign: (id: string, data: any) => ipcRenderer.invoke('bulk:updateCampaign', id, data),
    deleteCampaign: (id: string) => ipcRenderer.invoke('bulk:deleteCampaign', id),
    reviewCampaign: (id: string) => ipcRenderer.invoke('bulk:reviewCampaign', id),
    startCampaign: (id: string, token: string) => ipcRenderer.invoke('bulk:startCampaign', id, token),
    pauseCampaign: (id: string) => ipcRenderer.invoke('bulk:pauseCampaign', id),
    getTemplates: () => ipcRenderer.invoke('bulk:getTemplates'),
    saveTemplate: (data: any) => ipcRenderer.invoke('bulk:saveTemplate', data),
    deleteTemplate: (id: string) => ipcRenderer.invoke('bulk:deleteTemplate', id),
    onProgress: (cb: (payload: any) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: any) => cb(payload)
      ipcRenderer.on('bulk:progress', listener)
      return () => ipcRenderer.removeListener('bulk:progress', listener)
    },
  },

  // Contacts / CRM
  contacts: {
    count: () => ipcRenderer.invoke('contacts:count'),
    list: (filter?: any) => ipcRenderer.invoke('contacts:list', filter),
    create: (data: any) => ipcRenderer.invoke('contacts:create', data),
    update: (id: string, data: any) => ipcRenderer.invoke('contacts:update', id, data),
    delete: (id: string) => ipcRenderer.invoke('contacts:delete', id),
    importCSV: (filePath: string) => ipcRenderer.invoke('contacts:importCSV', filePath),
    exportCSV: (filePath: string) => ipcRenderer.invoke('contacts:exportCSV', filePath),
    getLabels: () => ipcRenderer.invoke('contacts:getLabels'),
    createLabel: (name: string, color: string) => ipcRenderer.invoke('contacts:createLabel', name, color),
  },

  // Flow-based chatbot
  flows: {
    list: () => ipcRenderer.invoke('flows:list'),
    get: (id: string) => ipcRenderer.invoke('flows:get', id),
    create: (data: any) => ipcRenderer.invoke('flows:create', data),
    update: (id: string, data: any) => ipcRenderer.invoke('flows:update', id, data),
    delete: (id: string) => ipcRenderer.invoke('flows:delete', id),
    activate: (id: string, accountIds: string[]) => ipcRenderer.invoke('flows:activate', id, accountIds),
    deactivate: (id: string) => ipcRenderer.invoke('flows:deactivate', id),
    getLogs: (flowId: string) => ipcRenderer.invoke('flows:getLogs', flowId),
  },

  // File picker helper
  showOpenDialog: (options: any) => ipcRenderer.invoke('dialog:open', options),
  showSaveDialog: (options: any) => ipcRenderer.invoke('dialog:save', options),

  // Web Scraper logic bridging
  scraper: {
    start: (config: any) => ipcRenderer.invoke('scraper:start', config),
    stop: () => ipcRenderer.invoke('scraper:stop'),
    getRun: () => ipcRenderer.invoke('scraper:getRun'),
    onProgress: (cb: (payload: any) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: any) => cb(payload)
      ipcRenderer.on('scraper:progress', listener)
      return () => ipcRenderer.removeListener('scraper:progress', listener)
    },
    onComplete: (cb: (payload: any) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: any) => cb(payload)
      ipcRenderer.on('scraper:complete', listener)
      return () => ipcRenderer.removeListener('scraper:complete', listener)
    },
  },

  // Leads Manager
  leads: {
    updateFollowUp: (id: string, data: unknown) => ipcRenderer.invoke('leads:updateFollowUp', id, data),
    save: (lead: any) => ipcRenderer.invoke('leads:save', lead),
    saveBulk: (leads: any[]) => ipcRenderer.invoke('leads:saveBulk', leads),
    getAll: () => ipcRenderer.invoke('leads:getAll'),
    checkPhoneFormats: () => ipcRenderer.invoke('leads:checkPhoneFormats'),
    delete: (id: string) => ipcRenderer.invoke('leads:delete', id),
    deleteBulk: (ids: string[]) => ipcRenderer.invoke('leads:deleteBulk', ids),
    clear: () => ipcRenderer.invoke('leads:clear'),
  }
}

contextBridge.exposeInMainWorld('wasender', api)
