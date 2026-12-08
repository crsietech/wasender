import { ipcMain, dialog, BrowserWindow, shell } from 'electron'
import QRCode from 'qrcode'
import type Database from 'better-sqlite3'
import type { SessionManager } from '../services/session-manager.js'
import { v4 as uuidv4 } from 'uuid'

// In-memory cache of the latest QR data URL per account.
// Populated whenever a QR event arrives so getQR() can serve it as a poll fallback.
const qrCache = new Map<string, string>()

// In-memory cache of active browser windows to prevent garbage collection
const activeBrowsers = new Map<string, BrowserWindow>()

export function registerAccountHandlers(sessionManager: SessionManager, db: Database.Database) {
  ipcMain.handle('accounts:list', () => {
    return db.prepare('SELECT id, name, phone, status, proxy_type, proxy_host, proxy_port, avatar, created_at FROM accounts ORDER BY created_at DESC').all()
  })

  ipcMain.handle('accounts:create', (_e, data: any) => {
    const id = uuidv4()
    db.prepare(`
      INSERT INTO accounts (id, name, proxy_type, proxy_host, proxy_port, proxy_user, proxy_pass)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, data.name, data.proxyType || null, data.proxyHost || null, data.proxyPort || null, data.proxyUser || null, data.proxyPass || null)
    return db.prepare('SELECT id, name, phone, status, proxy_type, proxy_host, proxy_port, avatar, created_at FROM accounts WHERE id = ?').get(id)
  })

  ipcMain.handle('accounts:update', (_e, id: string, data: any) => {
    const previous = db.prepare('SELECT proxy_type, proxy_host, proxy_port, proxy_user, proxy_pass FROM accounts WHERE id = ?').get(id) as {
      proxy_type: string | null; proxy_host: string | null; proxy_port: number | null
      proxy_user: string | null; proxy_pass: string | null
    } | undefined
    if (!previous) throw new Error('Account not found.')
    const keepProxyLogin = data.proxyType && data.proxyType === previous.proxy_type &&
      data.proxyHost === previous.proxy_host && data.proxyPort === previous.proxy_port
    const proxyUser = data.proxyUser || (keepProxyLogin ? previous.proxy_user : null)
    const proxyPass = data.proxyPass || (keepProxyLogin ? previous.proxy_pass : null)
    db.prepare(`
      UPDATE accounts SET name = ?, proxy_type = ?, proxy_host = ?, proxy_port = ?,
        proxy_user = ?, proxy_pass = ?, updated_at = unixepoch()
      WHERE id = ?
    `).run(data.name, data.proxyType || null, data.proxyHost || null, data.proxyPort || null, proxyUser || null, proxyPass || null, id)
    return db.prepare('SELECT id, name, phone, status, proxy_type, proxy_host, proxy_port FROM accounts WHERE id = ?').get(id)
  })

  ipcMain.handle('accounts:delete', (_e, id: string) => {
    sessionManager.disconnect(id).catch(() => {})
    qrCache.delete(id)
    db.prepare('DELETE FROM accounts WHERE id = ?').run(id)
    return true
  })

  ipcMain.handle('accounts:connect', (_e, id: string) => {
    const win = (global as any).__mainWin
    sessionManager.connect(id, async (event: string, payload: any) => {
      // For QR events, convert raw QR string -> data URL PNG before sending to renderer
      if (event === 'account:qr' && payload.qr) {
        try {
          const dataUrl = await QRCode.toDataURL(payload.qr, {
            width: 280,
            margin: 2,
            color: { dark: '#000000', light: '#ffffff' },
          })
          // Cache the QR so getQR() can serve it as a poll fallback
          qrCache.set(id, dataUrl)
          win?.webContents.send(event, { ...payload, qrDataUrl: dataUrl })
        } catch {
          win?.webContents.send(event, payload)
        }
      } else {
        // Clear QR cache when the account connects or disconnects
        if (event === 'account:statusChange' && (payload.status === 'connected' || payload.status === 'disconnected')) {
          qrCache.delete(id)
        }
        win?.webContents.send(event, payload)
      }
    }).catch(err => {
      db.prepare("UPDATE accounts SET status = 'error' WHERE id = ?").run(id)
      win?.webContents.send('account:statusChange', { id, status: 'error', error: String(err) })
    })
    return true
  })

  ipcMain.handle('accounts:disconnect', (_e, id: string) => {
    qrCache.delete(id)
    return sessionManager.disconnect(id)
  })

  // Poll-based fallback: returns last cached QR data URL for an account.
  // In normal operation, QR is pushed live via the account:qr IPC event.
  ipcMain.handle('accounts:getQR', (_e, id: string) => {
    return qrCache.get(id) ?? ''
  })

  ipcMain.handle('accounts:openBrowser', async (_e, id: string) => {
    const account = db.prepare('SELECT * FROM accounts WHERE id = ?').get(id) as any
    if (!account) return false

    // Create a new window for WA Web with isolated partition
    if (activeBrowsers.has(id)) {
      const existing = activeBrowsers.get(id)
      if (existing && !existing.isDestroyed()) {
        existing.focus()
        return true
      }
    }

    const browserWin = new BrowserWindow({
      width: 1100,
      height: 800,
      title: `WhatsApp Web - ${account.name}`,
      webPreferences: {
        partition: `persist:wa-${id}`, // separate session storage per account
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
      },
    })

    browserWin.setMenuBarVisibility(false)
    browserWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    browserWin.webContents.on('will-navigate', (event, url) => {
      if (new URL(url).origin !== 'https://web.whatsapp.com') event.preventDefault()
    })
    activeBrowsers.set(id, browserWin)

    browserWin.on('closed', () => {
      activeBrowsers.delete(id)
    })

    // Set a modern Chrome User-Agent to prevent WA Web from complaining about "Outdated Browser"
    const userAgent = browserWin.webContents.getUserAgent().replace(/ Electron\/[^ ]+| WASender\/[^ ]+/gi, '')
    
    // Apply proxy if configured
    if (account.proxy_type && account.proxy_host && account.proxy_port) {
      let proxyRules = ''
      if (account.proxy_type === 'socks5') {
        proxyRules = `socks5://${account.proxy_host}:${account.proxy_port}`
      } else if (account.proxy_type === 'http') {
        proxyRules = `http://${account.proxy_host}:${account.proxy_port}`
      }
      if (proxyRules) {
        await browserWin.webContents.session.setProxy({ proxyRules })
      }
    }

    try {
      await browserWin.loadURL('https://web.whatsapp.com', { userAgent })
    } catch (error) {
      if (!browserWin.isDestroyed()) browserWin.close()
      throw error
    }
    return true
  })

  ipcMain.handle('accounts:openExternalBrowser', async () => {
    await shell.openExternal('https://web.whatsapp.com/')
  })

  ipcMain.handle('dialog:open', (event, options: Electron.OpenDialogOptions) => {
    const owner = BrowserWindow.fromWebContents(event.sender)
    return owner ? dialog.showOpenDialog(owner, options) : dialog.showOpenDialog(options)
  })
  ipcMain.handle('dialog:save', (event, options: Electron.SaveDialogOptions) => {
    const owner = BrowserWindow.fromWebContents(event.sender)
    return owner ? dialog.showSaveDialog(owner, options) : dialog.showSaveDialog(options)
  })
}
