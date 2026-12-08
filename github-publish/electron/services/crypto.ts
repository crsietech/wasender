import { safeStorage, app } from 'electron'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const ALGORITHM = 'aes-256-gcm'
const IV_LENGTH = 12
const TAG_LENGTH = 16
const KEY_LENGTH = 32

let cachedKey: Buffer | null = null

/**
 * Retrieves or generates a 256-bit encryption key stored securely in the OS keychain.
 */
function getDerivedKey(): Buffer {
  if (cachedKey) return cachedKey

  const keyPath = path.join(app.getPath('userData'), '.secure_key')
  
  if (fs.existsSync(keyPath)) {
    const encryptedKey = fs.readFileSync(keyPath)
    if (encryptedKey.length === KEY_LENGTH) return (cachedKey = encryptedKey)
    if (!safeStorage.isEncryptionAvailable()) throw new Error('The operating system could not unlock the saved session key.')
    const decoded = Buffer.from(safeStorage.decryptString(encryptedKey), 'base64')
    if (decoded.length !== KEY_LENGTH) throw new Error('The saved session key is invalid.')
    return (cachedKey = decoded)
  }

  // Generate new key
  const newKey = crypto.randomBytes(KEY_LENGTH)
  if (safeStorage.isEncryptionAvailable()) {
    fs.writeFileSync(keyPath, safeStorage.encryptString(newKey.toString('base64')))
  } else {
    fs.writeFileSync(keyPath, newKey) // Fallback for OS without keychain
  }
  
  return (cachedKey = newKey)
}

/**
 * Encrypts plaintext using AES-256-GCM.
 * Returns a base64 string: iv(12) + ciphertext + authTag(16)
 */
export function encrypt(plaintext: string): string {
  const key = getDerivedKey()
  const iv = crypto.randomBytes(IV_LENGTH)
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv)
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return Buffer.concat([iv, encrypted, tag]).toString('base64')
}

/**
 * Decrypts a base64 string produced by encrypt().
 */
export function decrypt(ciphertext: string): string {
  const key = getDerivedKey()
  const buf = Buffer.from(ciphertext, 'base64')
  const iv = buf.subarray(0, IV_LENGTH)
  const tag = buf.subarray(buf.length - TAG_LENGTH)
  const encrypted = buf.subarray(IV_LENGTH, buf.length - TAG_LENGTH)
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8')
}
