import { useConfirmAction } from '../components/Confirmation'
import { useEffect, useState } from 'react'
import { Plus, X, Smartphone, Wifi, WifiOff, QrCode, Trash2, Edit2, RefreshCw, ChevronDown, ChevronUp, Globe } from 'lucide-react'

interface AccountForm {
  name: string; proxyType: '' | 'socks5' | 'http'
  proxyHost: string; proxyPort: string; proxyUser: string; proxyPass: string
}
const defaultForm: AccountForm = { name: '', proxyType: '', proxyHost: '', proxyPort: '', proxyUser: '', proxyPass: '' }

function StatusBadge({ status }: { status: Account['status'] }) {
  const map: Record<string, string> = {
    connected:    'badge badge-green',
    connecting:   'badge badge-blue',
    qr:           'badge badge-blue',
    reconnecting: 'badge badge-yellow',
    disconnected: 'badge badge-gray',
    error:        'badge badge-red',
  }
  return <span className={map[status] || 'badge badge-gray'}>{status}</span>
}

export default function Accounts() {
  const confirmAction = useConfirmAction()
  const [accounts, setAccounts] = useState<Account[]>([])
  const [showForm, setShowForm] = useState(false)
  const [editAcc, setEditAcc] = useState<Account | null>(null)
  const [form, setForm] = useState<AccountForm>(defaultForm)
  const [qrCodes, setQrCodes] = useState<Record<string, string>>({})
  const [expanded, setExpanded] = useState<string | null>(null)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [error, setError] = useState('')
  const showError = (failure: unknown) => setError(failure instanceof Error ? failure.message : String(failure))

  useEffect(() => {
    load()
    const intv = setInterval(load, 60000) // Refresh every minute
    
    if (!window.wasender) return () => clearInterval(intv)
    const unsub1 = window.wasender.accounts.onStatusChange((p: any) => {
      if (p.error) showError(p.error)
      setAccounts(prev => prev.map((a: Account) => a.id === p.id ? { ...a, status: p.status, phone: p.phone || a.phone } : a))
      if (p.status === 'connected') {
        setQrCodes(prev => { const n = { ...prev }; delete n[p.id]; return n })
        setExpanded(prev => prev === p.id ? null : prev)
      }
    })
    const unsub2 = window.wasender.accounts.onQR((p: any) => {
      const imgSrc = p.qrDataUrl || ''
      setQrCodes(prev => ({ ...prev, [p.id]: imgSrc }))
      setExpanded(p.id)
    })
    return () => { clearInterval(intv); unsub1(); unsub2() }
  }, [])

  const load = () => {
    if (!window.wasender) return Promise.resolve()
    setIsRefreshing(true)
    return window.wasender.accounts.list().then(setAccounts).catch(showError).finally(() => setIsRefreshing(false))
  }

  const openCreate = () => { setEditAcc(null); setForm(defaultForm); setShowForm(true) }
  const openEdit = (a: Account) => {
    setEditAcc(a)
    setForm({ name: a.name, proxyType: a.proxy_type || '', proxyHost: a.proxy_host || '', proxyPort: String(a.proxy_port || ''), proxyUser: '', proxyPass: '' })
    setShowForm(true)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!window.wasender) return
    const data = { ...form, proxyPort: form.proxyPort ? +form.proxyPort : null }
    setError('')
    try {
      if (editAcc) await window.wasender.accounts.update(editAcc.id, data)
      else await window.wasender.accounts.create(data)
      setShowForm(false)
      await load()
    } catch (failure) {
      showError(failure)
    }
  }

  const handleDelete = async (id: string) => {
    if (!await confirmAction('Delete this account and all its data?')) return
    if (!window.wasender) return
    await window.wasender.accounts.delete(id)
    setAccounts(prev => prev.filter((a: Account) => a.id !== id))
  }

  const handleConnect = async (id: string) => {
    if (!window.wasender) return
    setError('')
    setAccounts(prev => prev.map((a: Account) => a.id === id ? { ...a, status: 'connecting' } : a))
    try { await window.wasender.accounts.connect(id) }
    catch (failure) { showError(failure); await load() }
  }

  const handleDisconnect = async (id: string) => {
    if (!window.wasender) return
    await window.wasender.accounts.disconnect(id)
    setAccounts(prev => prev.map((a: Account) => a.id === id ? { ...a, status: 'disconnected' } : a))
    setQrCodes(prev => { const n = { ...prev }; delete n[id]; return n })
  }

  return (
    <div className="h-full flex overflow-hidden bg-base-950">
      <div className="flex-1 overflow-y-auto p-6 space-y-4">
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-base-100">WhatsApp Accounts</h1>
            <p className="text-base-400 text-sm mt-0.5">Manage sessions, proxies, and connections</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={load} disabled={isRefreshing} className="btn-secondary">
              <RefreshCw size={16} className={isRefreshing ? 'animate-spin' : ''} /> Refresh
            </button>
            <button onClick={openCreate} className="btn-primary"><Plus size={16} /> Add Account</button>
          </div>
        </div>

        {accounts.length === 0 ? (
          <div className="card p-12 flex flex-col items-center text-base-400">
            <Smartphone size={40} className="opacity-30 mb-3" />
            <p className="font-semibold">No accounts added</p>
            <p className="text-sm mt-1 text-base-400">Add your first WhatsApp account to get started</p>
            <button onClick={openCreate} className="btn-primary mt-4"><Plus size={16} /> Add Account</button>
          </div>
        ) : (
          <div className="space-y-3">
            {accounts.map((acc: Account) => {
              const qr = qrCodes[acc.id]
              const isExp = expanded === acc.id
              return (
                <div key={acc.id} className="card overflow-hidden hover:shadow-md transition-shadow">
                  <div className="p-4">
                    <div className="flex items-center gap-4">
                      {/* Avatar */}
                      <div className="w-11 h-11 rounded-full bg-gradient-to-br from-brand-500 to-brand-700 flex items-center justify-center text-white font-bold text-lg flex-shrink-0">
                        {acc.name[0]?.toUpperCase()}
                      </div>
                      {/* Info */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-base-100 font-semibold">{acc.name}</p>
                          <StatusBadge status={acc.status} />
                        </div>
                        <p className="text-base-400 text-sm">{acc.phone || 'Not linked yet'}</p>
                        {acc.proxy_type && (
                          <p className="text-xs text-base-500 mt-0.5">
                            {acc.proxy_type.toUpperCase()} proxy: {acc.proxy_host}:{acc.proxy_port}
                          </p>
                        )}
                      </div>
                      {/* Actions */}
                      <div className="flex items-center gap-1">
                        {acc.status === 'disconnected' || acc.status === 'error' ? (
                          <button onClick={() => handleConnect(acc.id)} className="btn-primary text-xs py-1.5">
                            <Wifi size={13} /> Connect
                          </button>
                        ) : (
                          <button onClick={() => handleDisconnect(acc.id)} className="btn-secondary text-xs py-1.5 text-danger-500 hover:text-danger-600 border-red-200 hover:border-red-300 hover:bg-red-50">
                            {acc.status !== 'connected' ? (
                              <RefreshCw size={13} className="animate-spin" />
                            ) : (
                              <WifiOff size={13} />
                            )}
                            Disconnect
                          </button>
                        )}
                        {qr && (
                          <button onClick={() => setExpanded(isExp ? null : acc.id)} className="btn-secondary text-xs py-1.5">
                            <QrCode size={13} /> QR Code
                          </button>
                        )}
                        <button onClick={() => window.wasender?.accounts.openBrowser(acc.id).catch(showError)} className="btn-secondary text-xs py-1.5 px-2.5" title="Open this account’s saved WhatsApp Web window">
                          <Globe size={13} /> WhatsApp Web
                        </button>
                        <button onClick={() => openEdit(acc)} className="btn-secondary text-xs py-1.5 px-2.5" title="Edit account settings">
                          <Edit2 size={13} />
                        </button>
                        <button onClick={() => handleDelete(acc.id)} className="btn-danger text-xs py-1.5 px-2.5">
                          <Trash2 size={13} />
                        </button>
                        <button onClick={() => setExpanded(isExp ? null : acc.id)} className="btn-secondary text-xs py-1.5 px-2.5 relative">
                          <span className={`${isExp ? 'bg-base-100 text-white rounded' : ''} p-0.5 inline-block`}>
                            {isExp ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                  {acc.status === 'connected' && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 pb-3 text-xs text-base-500">
                      <span>The Web window keeps its own login. Link it once with a QR code or the phone-number option.</span>
                      <button type="button" className="font-semibold text-brand-700 hover:underline"
                        onClick={() => window.wasender?.accounts.openExternalBrowser().catch(showError)}>Open in default browser</button>
                    </div>
                  )}

                  {isExp && (
                    <div className="border-t border-base-700 p-4 bg-base-950">
                      {qr ? (
                        <div className="flex flex-col items-center gap-3">
                          <p className="text-sm text-base-100 font-semibold">Scan with WhatsApp to link this device</p>
                          <p className="text-xs text-base-400 text-center">Open WhatsApp → Linked Devices → Link a Device</p>
                          <div className="p-3 bg-white rounded-2xl shadow-md border border-base-700">
                            {qr ? (
                              <img src={qr} alt="QR Code" className="w-52 h-52 block" />
                            ) : (
                              <div className="w-52 h-52 flex items-center justify-center">
                                <div className="w-8 h-8 border-2 border-base-600 border-t-brand-500 rounded-full animate-spin" />
                              </div>
                            )}
                          </div>
                          <p className="text-xs text-base-400 flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse inline-block" />
                            QR refreshes every 20 seconds
                          </p>
                        </div>
                      ) : (
                        <div className="grid grid-cols-3 gap-4 text-sm">
                          <div className="bg-white p-3 rounded-xl border border-base-700">
                            <span className="text-base-400 text-xs font-medium">Account ID</span>
                            <p className="text-base-100 font-mono text-xs mt-1 truncate">{acc.id}</p>
                          </div>
                          <div className="bg-white p-3 rounded-xl border border-base-700">
                            <span className="text-base-400 text-xs font-medium">Phone</span>
                            <p className="text-base-100 mt-1">{acc.phone || '—'}</p>
                          </div>
                          <div className="bg-white p-3 rounded-xl border border-base-700">
                            <span className="text-base-400 text-xs font-medium">Proxy</span>
                            <p className="text-base-100 mt-1">{acc.proxy_type || 'None'}</p>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Form drawer */}
      {showForm && (
        <div className="w-96 flex-shrink-0 border-l border-base-700 bg-white flex flex-col shadow-xl z-10 transition-transform duration-300">
          <div className="flex items-center justify-between p-4 border-b border-base-700 bg-base-950">
            <h2 className="text-base-100 font-semibold">{editAcc ? 'Edit Account' : 'Add Account'}</h2>
            <button onClick={() => setShowForm(false)} className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-base-700 text-base-400 hover:text-base-200 transition-colors">
              <X size={16} />
            </button>
          </div>
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-6">
            
            {/* General Section */}
            <div>
              <h3 className="text-sm font-semibold text-base-100 mb-3 flex items-center gap-2">
                <Smartphone size={16} className="text-brand-500" /> General Information
              </h3>
              <div className="space-y-4">
                <div>
                  <label htmlFor="account-name" className="text-xs text-base-400 font-medium mb-1 block">Account Name *</label>
                  <input id="account-name" className="input" autoFocus required value={form.name} onChange={e => setForm((f: AccountForm) => ({ ...f, name: e.target.value }))} placeholder="e.g. Sales Account 1" />
                  <p className="text-[10px] text-base-500 mt-1">A friendly name to identify this WhatsApp session.</p>
                </div>
              </div>
            </div>

            {/* Network Section */}
            <div className="pt-2 border-t border-base-700">
              <h3 className="text-sm font-semibold text-base-100 mb-3 flex items-center gap-2 mt-4">
                <Globe size={16} className="text-blue-500" /> Network & Proxy
              </h3>
              <div className="space-y-4">
                <div>
                  <label className="text-xs text-base-400 font-medium mb-1 block">Connection Type</label>
                  <select className="input" value={form.proxyType} onChange={e => setForm((f: AccountForm) => ({ ...f, proxyType: e.target.value as any }))}>
                    <option value="">Direct Connection (No Proxy)</option>
                    <option value="socks5">SOCKS5 Proxy</option>
                    <option value="http">HTTP Proxy</option>
                  </select>
                </div>
                {form.proxyType && (
                  <div className="p-3 bg-base-950 rounded-xl border border-base-700 space-y-3">
                    <div className="grid grid-cols-3 gap-3">
                      <div className="col-span-2">
                        <label className="text-xs text-base-400 font-medium mb-1 block">Host / IP *</label>
                        <input className="input" required value={form.proxyHost} onChange={e => setForm((f: AccountForm) => ({ ...f, proxyHost: e.target.value }))} placeholder="127.0.0.1" />
                      </div>
                      <div>
                        <label className="text-xs text-base-400 font-medium mb-1 block">Port *</label>
                        <input className="input" required type="number" value={form.proxyPort} onChange={e => setForm((f: AccountForm) => ({ ...f, proxyPort: e.target.value }))} placeholder="1080" />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3 pt-1 border-t border-base-700/50 mt-2">
                      <div>
                        <label className="text-xs text-base-400 font-medium mb-1 block mt-2">Username</label>
                        <input className="input" value={form.proxyUser} onChange={e => setForm((f: AccountForm) => ({ ...f, proxyUser: e.target.value }))} placeholder="optional" />
                      </div>
                      <div>
                        <label className="text-xs text-base-400 font-medium mb-1 block mt-2">Password</label>
                        <input className="input" type="password" value={form.proxyPass} onChange={e => setForm((f: AccountForm) => ({ ...f, proxyPass: e.target.value }))} placeholder="optional" />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="pt-4 border-t border-base-700">
              <div className="text-xs text-base-400 mb-4 bg-blue-50 text-blue-700 border border-blue-200 p-3 rounded-lg flex gap-2 items-start">
                <Smartphone size={16} className="flex-shrink-0 mt-0.5" />
                <p>After {editAcc ? 'updating' : 'creating'} this account, select <strong>Connect</strong> to link your mobile device by scanning a WhatsApp QR code.</p>
              </div>
              <button type="submit" className="btn-primary w-full justify-center">{editAcc ? 'Save Changes' : 'Create Account'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
