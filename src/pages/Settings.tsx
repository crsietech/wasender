import { useEffect, useState } from 'react'
import { Shield, Lock, Eye, EyeOff, CheckCircle, XCircle, ShieldOff } from 'lucide-react'

export default function Settings() {
  const [lockEnabled, setLockEnabled] = useState(false)
  const [pin, setPin] = useState('')
  const [confirmPin, setConfirmPin] = useState('')
  const [disablePin, setDisablePin] = useState('')
  const [showPin, setShowPin] = useState(false)
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    window.wasender?.lock.isLockEnabled().then(setLockEnabled)
  }, [])

  const flash = (type: 'success' | 'error', text: string) => {
    setMsg({ type, text })
    setTimeout(() => setMsg(null), 3000)
  }

  const setupLock = async (e: React.FormEvent) => {
    e.preventDefault()
    if (pin.length < 4) return flash('error', 'PIN must be at least 4 digits')
    if (pin !== confirmPin) return flash('error', 'PINs do not match')
    setLoading(true)
    try {
      await window.wasender.lock.setup(pin)
      setLockEnabled(true)
      setPin(''); setConfirmPin('')
      flash('success', 'App lock enabled successfully!')
    } catch { flash('error', 'Failed to setup lock') }
    setLoading(false)
  }

  const disableLock = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    try {
      const ok = await window.wasender.lock.disable(disablePin)
      if (ok) { setLockEnabled(false); setDisablePin(''); flash('success', 'App lock disabled') }
      else flash('error', 'Incorrect PIN')
    } catch { flash('error', 'Failed to disable lock') }
    setLoading(false)
  }

  return (
    <div className="h-full overflow-y-auto p-6 max-w-2xl bg-base-950">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-base-100">Settings</h1>
        <p className="text-base-400 text-sm mt-0.5">Configure security and application preferences</p>
      </div>

      {msg && (
        <div className={`flex items-center gap-2 p-3 rounded-xl mb-4 text-sm animate-fade-in border
          ${msg.type === 'success' ? 'bg-green-50 text-brand-700 border-green-200' : 'bg-red-50 text-red-600 border-red-200'}`}>
          {msg.type === 'success' ? <CheckCircle size={16} /> : <XCircle size={16} />}
          {msg.text}
        </div>
      )}

      {/* App Lock */}
      <div className="card p-6 mb-4">
        <div className="flex items-start gap-4 mb-5">
          <div className="w-10 h-10 rounded-xl bg-brand-50 border border-brand-100 flex items-center justify-center flex-shrink-0">
            <Lock size={20} className="text-brand-600" />
          </div>
          <div>
            <h2 className="text-base-100 font-semibold">App Lock</h2>
            <p className="text-base-400 text-sm mt-0.5">
              Protect WASender with a PIN code. Uses PBKDF2-SHA256 (100,000 iterations) hashing.
            </p>
            <div className="mt-2 flex items-center gap-2">
              <div className={`w-2 h-2 rounded-full ${lockEnabled ? 'bg-brand-500' : 'bg-base-500'}`} />
              <span className="text-xs text-base-400">{lockEnabled ? 'Lock is enabled' : 'Lock is disabled'}</span>
            </div>
          </div>
        </div>

        {!lockEnabled ? (
          <form onSubmit={setupLock} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-xs text-base-400 font-medium mb-1 block">New PIN (4–8 digits)</label>
                <div className="relative">
                  <input
                    className="input font-mono tracking-widest pr-9"
                    type={showPin ? 'text' : 'password'}
                    value={pin}
                    onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                    placeholder="••••"
                    maxLength={8}
                  />
                  <button type="button" onClick={() => setShowPin(v => !v)} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-base-400 hover:text-base-200">
                    {showPin ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>
              <div>
                <label className="text-xs text-base-400 font-medium mb-1 block">Confirm PIN</label>
                <input
                  className="input font-mono tracking-widest"
                  type="password"
                  value={confirmPin}
                  onChange={e => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                  placeholder="••••"
                  maxLength={8}
                />
              </div>
            </div>
            <button type="submit" disabled={loading || pin.length < 4} className="btn-primary">
              <Shield size={16} /> Enable App Lock
            </button>
          </form>
        ) : (
          <form onSubmit={disableLock} className="space-y-4">
            <div>
              <label className="text-xs text-base-400 font-medium mb-1 block">Enter current PIN to disable</label>
              <div className="relative max-w-xs">
                <input
                  className="input font-mono tracking-widest pr-9"
                  type={showPin ? 'text' : 'password'}
                  value={disablePin}
                  onChange={e => setDisablePin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                  placeholder="••••"
                  maxLength={8}
                />
                <button type="button" onClick={() => setShowPin(v => !v)} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-base-400 hover:text-base-200">
                  {showPin ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>
            <button type="submit" disabled={loading || disablePin.length < 4} className="btn-danger">
              <ShieldOff size={16} /> Disable App Lock
            </button>
          </form>
        )}
      </div>

      {/* Security info */}
      <div className="card p-5">
        <h3 className="text-base-100 font-semibold mb-3 flex items-center gap-2">
          <Shield size={16} className="text-brand-600" /> Security Overview
        </h3>
        <ul className="space-y-3 text-sm">
          {[
            ['AES-256-GCM session encryption', 'WhatsApp session credentials are encrypted at rest on disk'],
            ['PBKDF2-SHA256 PIN hashing', '100,000 iterations — resistant to brute-force attacks'],
            
            ['Operating-system key protection', 'WASender uses Electron safe storage when operating-system encryption is available'],
            ['SQLite local-only database', 'All messages, contacts, and logs stored offline at app data path'],
          ].map(([title, desc]) => (
            <li key={title} className="flex items-start gap-2.5 p-2.5 bg-base-950 rounded-xl border border-base-700">
              <CheckCircle size={14} className="text-brand-500 mt-0.5 flex-shrink-0" />
              <div>
                <p className="text-base-100 font-semibold text-xs">{title}</p>
                <p className="text-base-400 text-xs mt-0.5">{desc}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <section className="card mt-4 p-5" aria-labelledby="about-wasender">
        <h2 id="about-wasender" className="mb-3 text-base font-semibold text-base-100">About</h2>
        <div className="flex items-center gap-3">
          <img src={import.meta.env.BASE_URL + 'wasender.png'} alt="" width={40} height={40} />
          <div>
            <p className="text-sm font-semibold text-base-100">WASender</p>
            <p className="text-sm text-base-400">Developed by Crsie</p>
            <a href="https://crsie.com/" target="_blank" rel="noopener noreferrer"
              className="text-sm font-medium text-brand-700 underline underline-offset-2"
              onClick={event => {
                const openWebsite = window.wasender?.openDeveloperWebsite
                if (!openWebsite) return
                event.preventDefault()
                void openWebsite().catch(() => flash('error', 'Could not open crsie.com in your browser.'))
              }}>
              crsie.com
            </a>
            <p className="mt-2 text-sm text-base-400">
              Contact us{' '}
              <a href="mailto:crsietech@gmail.com"
                className="font-medium text-brand-700 underline underline-offset-2"
                onClick={event => {
                  const openEmail = window.wasender?.openContactEmail
                  if (!openEmail) return
                  event.preventDefault()
                  void openEmail().catch(() => flash('error', 'Could not open your email app.'))
                }}>
                crsietech@gmail.com
              </a>
            </p>
          </div>
        </div>
      </section>
    </div>
  )
}
