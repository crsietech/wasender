import { useEffect, useState } from 'react'
import { Minus, Square, X, Lock } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

interface Props {
  onLock: () => void
}

export default function TitleBar({ onLock }: Props) {
  const [maximized, setMaximized] = useState(false)
  const navigate = useNavigate()

  useEffect(() => {
    const api = window.wasender?.win
    if (!api) return
    api.isMaximized().then(setMaximized)
    const unsub = api.onMaximized(setMaximized)
    return unsub
  }, [])

  const handleLock = async () => {
    const lock = window.wasender?.lock
    if (!lock || !await lock.isLockEnabled()) {
      navigate('/settings')
      return
    }
    await lock.lock()
    onLock()
  }

  return (
    <div className="drag-region flex items-center justify-between h-10 bg-white border-b border-base-700 px-4 flex-shrink-0 z-50 shadow-sm">
      {/* App identity */}
      <div className="flex items-center gap-2.5 no-drag">
        <img src={import.meta.env.BASE_URL + 'wasender.png'} alt="" width={24} height={24} className="shrink-0" />
        <span className="text-sm font-semibold text-base-200 tracking-wide">WASender</span>
      </div>

      {/* Center: draggable area spacer */}
      <div className="flex-1" />

      {/* Lock + Window controls */}
      <div className="flex items-center no-drag">
        <button
          onClick={handleLock}
          className="flex items-center justify-center w-8 h-8 rounded-lg hover:bg-base-950 text-base-400 hover:text-base-200 transition-colors mr-2"
          title="Lock App"
        >
          <Lock size={13} />
        </button>

        <button
          onClick={() => window.wasender?.win.minimize()}
          aria-label="Minimize WASender"
          className="flex items-center justify-center w-10 h-10 hover:bg-base-950 text-base-400 hover:text-base-200 transition-colors"
        >
          <Minus size={14} />
        </button>
        <button
          onClick={() => window.wasender?.win.maximize()}
          aria-label={maximized ? 'Restore WASender window' : 'Maximize WASender'}
          className="flex items-center justify-center w-10 h-10 hover:bg-base-950 text-base-400 hover:text-base-200 transition-colors"
        >
          <Square size={13} className={maximized ? 'text-brand-600' : ''} />
        </button>
        <button
          onClick={() => window.wasender?.win.close()}
          aria-label="Close WASender"
          className="flex items-center justify-center w-10 h-10 hover:bg-red-500 text-base-400 hover:text-white transition-colors rounded-tr-none"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  )
}
