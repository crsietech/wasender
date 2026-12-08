import crypto from 'node:crypto'
import type Database from 'better-sqlite3'

const ITERATIONS = 100_000
const KEY_LENGTH = 32
const DIGEST = 'sha256'

/**
 * App PIN lock using PBKDF2-SHA256 (100k iterations).
 * Provides an extra layer of protection if the device is unattended.
 */
export class AppLock {
  private db: Database.Database
  private _locked = false

  constructor(db: Database.Database) {
    this.db = db
    this._locked = this.isEnabled()
  }

  isEnabled(): boolean {
    const row = this.db.prepare('SELECT enabled FROM app_lock WHERE id = 1').get() as any
    return row?.enabled === 1
  }

  isLocked(): boolean {
    return this.isEnabled() && this._locked
  }

  lock(): void {
    if (this.isEnabled()) this._locked = true
  }

  async setup(pin: string): Promise<void> {
    if (!/^\d{4,8}$/.test(pin)) throw new Error('Enter a PIN with four to eight digits.')
    if (this.isEnabled()) throw new Error('Disable the current PIN before setting a new one.')
    const { hash, salt } = await this.hashPin(pin)
    this.db.prepare(
      'UPDATE app_lock SET enabled = 1, pin_hash = ?, pin_salt = ? WHERE id = 1'
    ).run(hash, salt)
    this._locked = false
  }

  async verify(pin: string): Promise<boolean> {
    const row = this.db.prepare('SELECT pin_hash, pin_salt FROM app_lock WHERE id = 1').get() as any
    if (!row?.pin_hash) return false
    const { hash } = await this.hashPin(pin, row.pin_salt)
    const match = crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(row.pin_hash, 'hex'))
    if (match) this._locked = false
    return match
  }

  async disable(pin: string): Promise<boolean> {
    const ok = await this.verify(pin)
    if (ok) {
      this.db.prepare('UPDATE app_lock SET enabled = 0, pin_hash = NULL, pin_salt = NULL WHERE id = 1').run()
    }
    return ok
  }

  private hashPin(pin: string, salt?: string): Promise<{ hash: string; salt: string }> {
    return new Promise((resolve, reject) => {
      const s = salt ?? crypto.randomBytes(16).toString('hex')
      crypto.pbkdf2(pin, s, ITERATIONS, KEY_LENGTH, DIGEST, (err, key) => {
        if (err) reject(err)
        else resolve({ hash: key.toString('hex'), salt: s })
      })
    })
  }
}
