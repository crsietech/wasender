import { app, BrowserWindow, ipcMain, nativeTheme, shell } from 'electron'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { initDatabase } from './services/database.js'
import { SessionManager } from './services/session-manager.js'
import { AppLock } from './services/app-lock.js'
import { registerAccountHandlers } from './ipc/accounts.js'
import { registerMessageHandlers } from './ipc/messages.js'
import { registerBulkHandlers } from './ipc/bulk.js'
import { registerContactHandlers } from './ipc/contacts.js'
import { registerFlowHandlers } from './ipc/flows.js'
import { registerLockHandlers } from './ipc/lock.js'
import { registerScraperHandlers } from './ipc/scraper.js' // New Scraper handlers
import { registerLeadsHandlers } from './ipc/leads.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

process.env.APP_ROOT = path.join(__dirname, '..')
export const VITE_DEV_SERVER_URL = process.env['VITE_DEV_SERVER_URL']
export const MAIN_DIST = path.join(process.env.APP_ROOT, 'dist-electron')
export const RENDERER_DIST = path.join(process.env.APP_ROOT, 'dist')

process.env.VITE_PUBLIC = VITE_DEV_SERVER_URL
  ? path.join(process.env.APP_ROOT, 'public')
  : RENDERER_DIST

nativeTheme.themeSource = 'dark'

let win: BrowserWindow | null = null

// Global services
export let sessionManager: SessionManager
export let appLock: AppLock

function createWindow() {
  win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    frame: false,           // Custom frameless window for custom title bar
    titleBarStyle: 'hidden',
    icon: path.join(process.env.VITE_PUBLIC!, 'wasender.png'),
    backgroundColor: '#0d1117',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  })

  // Expose win to IPC modules
  ;(global as any).__mainWin = win

  if (VITE_DEV_SERVER_URL) {
    win.loadURL(VITE_DEV_SERVER_URL)
    win.webContents.openDevTools({ mode: 'detach' })
  } else {
    win.loadFile(path.join(RENDERER_DIST, 'index.html'))
  }

  win.on('maximize', () => win?.webContents.send('win:maximized', true))
  win.on('unmaximize', () => win?.webContents.send('win:maximized', false))
}

app.whenReady().then(async () => {
  if (process.platform === 'win32') app.setAppUserModelId('com.wasender.app')
  ipcMain.handle('app:openDeveloperWebsite', () => shell.openExternal('https://crsie.com/'))
  // Window control IPC handlers
  ipcMain.on('win:minimize', () => win?.minimize())
  ipcMain.on('win:maximize', () => {
    if (win?.isMaximized()) win.unmaximize()
    else win?.maximize()
  })
  ipcMain.on('win:close', () => win?.close())
  ipcMain.handle('win:isMaximized', () => win?.isMaximized())


  // Initialize core services
  const db = initDatabase()
  sessionManager = new SessionManager(db)
  appLock = new AppLock(db)

  // Register all IPC handlers
  registerLockHandlers(appLock)
  registerAccountHandlers(sessionManager, db)
  registerMessageHandlers(sessionManager, db)
  registerBulkHandlers(sessionManager, db)
  registerContactHandlers(db)
  registerFlowHandlers(db, sessionManager)
  registerScraperHandlers() // Initialize scraper listener
  registerLeadsHandlers()

  createWindow()

  // Restore previously active sessions
  await sessionManager.restoreActiveSessions((event, payload) => {
    win?.webContents.send(event, payload)
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    sessionManager?.disconnectAll()
    app.quit()
    win = null
  }
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow()
})
