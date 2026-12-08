import { ipcMain } from 'electron'
import type { AppLock } from '../services/app-lock.js'

export function registerLockHandlers(lock: AppLock) {
  ipcMain.handle('lock:isEnabled', () => lock.isEnabled())
  ipcMain.handle('lock:isLocked', () => lock.isLocked())
  ipcMain.handle('lock:lock', () => { lock.lock(); return true })
  ipcMain.handle('lock:setup', (_e, pin: string) => lock.setup(pin))
  ipcMain.handle('lock:verify', (_e, pin: string) => lock.verify(pin))
  ipcMain.handle('lock:disable', (_e, pin: string) => lock.disable(pin))
}
