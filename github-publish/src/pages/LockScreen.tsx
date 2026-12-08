import { useState, useRef } from 'react'
import { Lock, Eye, EyeOff, ShieldCheck } from 'lucide-react'

interface Props {
  onUnlock: () => void
}

export default function LockScreen({ onUnlock }: Props) {
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [showPin, setShowPin] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!pin || loading) return
    setLoading(true)
    setError('')
    try {
      const ok = await window.wasender.lock.verify(pin)
      if (ok) {
        onUnlock()
      } else {
        setError('Incorrect PIN. Please try again.')
        setPin('')
        inputRef.current?.focus()
      }
    } catch {
      setError('An error occurred. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex h-full items-center justify-center bg-base-950 relative overflow-hidden">
      {/* Subtle background decoration */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <div className="w-96 h-96 rounded-full bg-brand-500/8 blur-3xl" />
      </div>
      <div className="absolute top-0 right-0 w-64 h-64 rounded-full bg-blue-500/5 blur-3xl pointer-events-none" />

      <div className="relative z-10 w-full max-w-sm px-6">
        {/* Logo */}
        <div className="flex flex-col items-center mb-8">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-brand-500 to-brand-700 flex items-center justify-center mb-4 shadow-lg glow-brand">
            <Lock size={28} className="text-white" />
          </div>
          <h1 className="text-2xl font-bold text-base-100">WASender</h1>
          <p className="text-base-400 text-sm mt-1">Enter your PIN to unlock</p>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-base-700 p-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="relative">
              <input
                ref={inputRef}
                type={showPin ? 'text' : 'password'}
                value={pin}
                onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                placeholder="Enter PIN"
                autoFocus
                className="input text-center text-2xl tracking-[0.5em] pr-10 h-14 font-mono"
                maxLength={8}
              />
              <button
                type="button"
                onClick={() => setShowPin(v => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-base-400 hover:text-base-200 transition-colors"
              >
                {showPin ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>

            {error && (
              <p className="text-danger-400 text-sm text-center animate-fade-in">{error}</p>
            )}

            {/* PIN dots indicator */}
            <div className="flex justify-center gap-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className={`w-2.5 h-2.5 rounded-full transition-all ${
                    i < pin.length ? 'bg-brand-500 scale-110' : 'bg-base-700'
                  }`}
                />
              ))}
            </div>

            <button
              type="submit"
              disabled={pin.length < 4 || loading}
              className="btn-primary w-full justify-center h-12 text-base"
            >
              {loading ? (
                <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  <ShieldCheck size={18} />
                  Unlock
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
