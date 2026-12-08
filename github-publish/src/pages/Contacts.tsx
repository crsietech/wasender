import { useConfirmAction } from '../components/Confirmation'
import { useEffect, useState } from 'react'
import { Plus, Search, Trash2, Edit2, X, Upload, Download, Tag, Phone, Filter, MessageSquare, CheckSquare, Square, Send } from 'lucide-react'

interface ContactForm { name: string; phone: string; email: string; notes: string; labelId: string }
const defaultForm: ContactForm = { name: '', phone: '', email: '', notes: '', labelId: '' }

export default function Contacts() {
  const confirmAction = useConfirmAction()
  const [contacts, setContacts] = useState<Contact[]>([])
  const [labels, setLabels] = useState<Label[]>([])
  const [search, setSearch] = useState('')
  const [filterLabel, setFilterLabel] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [editContact, setEditContact] = useState<Contact | null>(null)
  const [form, setForm] = useState<ContactForm>(defaultForm)
  const [showLabelModal, setShowLabelModal] = useState(false)
  const [newLabel, setNewLabel] = useState({ name: '', color: '#00aa47' })

  const [selectedContacts, setSelectedContacts] = useState<Set<string>>(new Set())
  const [showQuickSend, setShowQuickSend] = useState<Contact | null>(null)
  const [accounts, setAccounts] = useState<Account[]>([])
  const [quickSendAccount, setQuickSendAccount] = useState('')
  const [quickSendMessage, setQuickSendMessage] = useState('')
  const [sendingQuickMessage, setSendingQuickMessage] = useState(false)
  const [operationError, setOperationError] = useState('')
  const [notice, setNotice] = useState('')
  const [sendError, setSendError] = useState('')
  const showError = (error: unknown) => setOperationError(error instanceof Error ? error.message : String(error))

  useEffect(() => { void load().catch(showError) }, [])

  const load = async () => {
    if (!window.wasender) return
    const [cs, ls, accs] = await Promise.all([
      window.wasender.contacts.list(),
      window.wasender.contacts.getLabels(),
      window.wasender.accounts.list()
    ])
    setContacts(cs)
    setLabels(ls)
    const connectedAccs = accs.filter((a: Account) => a.status === 'connected')
    setAccounts(connectedAccs)
    if (connectedAccs.length > 0) setQuickSendAccount(connectedAccs[0].id)
  }

  const filtered = contacts.filter(c => {
    const matchSearch = !search || c.name.toLowerCase().includes(search.toLowerCase()) || c.phone.includes(search)
    const matchLabel = !filterLabel || c.label_id === filterLabel
    return matchSearch && matchLabel
  })

  const allVisibleSelected = filtered.length > 0 && filtered.every(contact => selectedContacts.has(contact.id))

  const toggleSelectAll = () => {
    setSelectedContacts(previous => {
      const next = new Set(previous)
      for (const contact of filtered) {
        if (allVisibleSelected) next.delete(contact.id)
        else next.add(contact.id)
      }
      return next
    })
  }

  const toggleSelect = (id: string) => {
    const next = new Set(selectedContacts)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSelectedContacts(next)
  }

  const handleDeleteSelected = async () => {
    if (!await confirmAction(`Delete ${selectedContacts.size} contacts?`)) return
    if (!window.wasender) return
    await Promise.all(Array.from(selectedContacts).map(id => window.wasender.contacts.delete(id)))
    setSelectedContacts(new Set())
    await load()
  }

  const handleQuickSend = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!window.wasender || !showQuickSend || !quickSendAccount || !quickSendMessage.trim()) return
    setSendError('')
    setSendingQuickMessage(true)
    const digits = showQuickSend.phone.replace(/\D/g, '')
    const jid = `${digits}@s.whatsapp.net`
    try {
      await window.wasender.messages.send(quickSendAccount, jid, quickSendMessage.trim())
      setShowQuickSend(null)
      setQuickSendMessage('')
    } catch(err) {
      setSendError('Failed to send the message. Check the sending account and number, then try again.')
    } finally {
      setSendingQuickMessage(false)
    }
  }

  const openCreate = () => { setEditContact(null); setForm(defaultForm); setShowForm(true) }
  const openEdit = (c: Contact) => { setEditContact(c); setForm({ name: c.name, phone: c.phone, email: c.email || '', notes: c.notes || '', labelId: c.label_id || '' }); setShowForm(true) }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!window.wasender) return
    if (editContact) {
      await window.wasender.contacts.update(editContact.id, form)
    } else {
      await window.wasender.contacts.create(form)
    }
    setShowForm(false)
    await load()
  }

  const handleDelete = async (id: string) => {
    if (!await confirmAction('Delete contact?')) return
    if (!window.wasender) return
    await window.wasender.contacts.delete(id)
    setContacts(prev => prev.filter(c => c.id !== id))
    setSelectedContacts(previous => new Set([...previous].filter(contactId => contactId !== id)))
  }

  const handleImport = async () => {
    if (!window.wasender) return
    const result = await window.wasender.showOpenDialog({ filters: [{ name: 'CSV', extensions: ['csv'] }], properties: ['openFile'] })
    if (!result.canceled && result.filePaths[0]) {
      const r = await window.wasender.contacts.importCSV(result.filePaths[0])
      setNotice(`Imported ${r.imported} contacts`)
      await load()
    }
  }

  const handleExport = async () => {
    if (!window.wasender) return
    const result = await window.wasender.showSaveDialog({ defaultPath: 'contacts.csv', filters: [{ name: 'CSV', extensions: ['csv'] }] })
    if (!result.canceled && result.filePath) {
      const r = await window.wasender.contacts.exportCSV(result.filePath)
      setNotice(`Exported ${r.exported} contacts`)
    }
  }

  const createLabel = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!window.wasender) return
    await window.wasender.contacts.createLabel(newLabel.name, newLabel.color)
    setNewLabel({ name: '', color: '#00aa47' })
    await load()
  }

  return (
    <div className="h-full flex overflow-hidden bg-base-950">
      {/* Main area */}
      <div className="flex-1 overflow-y-auto p-6 space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-base-100">Contacts</h1>
            <p className="text-base-400 text-sm mt-0.5">{contacts.length} contacts in CRM</p>
          </div>
          <div className="flex gap-2">
            {selectedContacts.size > 0 && (
              <button onClick={() => { setOperationError(''); void handleDeleteSelected().catch(showError) }} className="btn-secondary text-xs text-danger-500 border-red-200 bg-red-50 hover:bg-red-100 truncate max-w-[150px]">
                <Trash2 size={14} className="flex-shrink-0" /> <span className="hidden sm:inline">Delete</span> ({selectedContacts.size})
              </button>
            )}
            <button onClick={() => { setOperationError(''); void handleImport().catch(showError) }} className="btn-secondary text-xs"><Upload size={14} /> Import CSV</button>
            <button onClick={() => { setOperationError(''); void handleExport().catch(showError) }} className="btn-secondary text-xs"><Download size={14} /> Export</button>
            <button onClick={() => setShowLabelModal(true)} className="btn-secondary text-xs"><Tag size={14} /> Labels</button>
            <button onClick={openCreate} className="btn-primary text-xs"><Plus size={14} /> Add Contact</button>
          </div>
        </div>

        {/* Filters */}
        <div className="flex gap-3">
          <div className="relative flex-1 max-w-xs">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-base-400" />
            <input type="text" value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Search name or phone..." className="input pl-8 text-sm h-9" />
          </div>
          <div className="relative">
            <Filter size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-base-400" />
            <select className="input pl-8 text-sm h-9 pr-8" value={filterLabel} onChange={e => setFilterLabel(e.target.value)}>
              <option value="">All labels</option>
              {labels.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </div>
        </div>

        {notice && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-700">{notice}</p>}
        {operationError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{operationError}</p>}
        {/* Contacts table */}
        <div className="card overflow-hidden">
          <table className="w-full">
            <thead className="border-b border-base-700 bg-base-950">
              <tr className="text-left">
                <th className="px-4 py-3 text-xs w-10">
                  <button onClick={toggleSelectAll} aria-label="Select visible contacts" aria-pressed={allVisibleSelected} className="text-base-400 hover:text-brand-500 focus:outline-none">
                    {allVisibleSelected ? <CheckSquare size={16} className="text-brand-500"/> : <Square size={16}/>}
                  </button>
                </th>
                {['Name', 'Phone', 'Email', 'Label', 'Actions'].map(h => (
                  <th key={h} className="px-4 py-3 text-xs font-semibold text-base-400 uppercase tracking-wider">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-base-700">
              {filtered.map(c => (
                <tr key={c.id} className={`hover:bg-base-950 transition-colors group ${selectedContacts.has(c.id) ? 'bg-brand-50/50' : ''}`}>
                  <td className="px-4 py-3">
                    <button onClick={() => toggleSelect(c.id)} aria-label={`Select ${c.name}`} aria-pressed={selectedContacts.has(c.id)} className="text-base-400 hover:text-brand-500 focus:outline-none">
                      {selectedContacts.has(c.id) ? <CheckSquare size={16} className="text-brand-500"/> : <Square size={16}/>}
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-gradient-to-br from-brand-500 to-brand-700 flex items-center justify-center text-xs font-bold text-white flex-shrink-0">
                        {c.name[0]?.toUpperCase()}
                      </div>
                      <div>
                        <p className="text-base-100 text-sm font-semibold">{c.name}</p>
                        {c.notes && <p className="text-base-500 text-xs truncate max-w-[160px]">{c.notes}</p>}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5 text-sm text-base-300">
                      <Phone size={12} className="text-base-500" />
                      {c.phone}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-sm text-base-400">{c.email || '—'}</td>
                  <td className="px-4 py-3">
                    {c.label_name ? (
                      <span className="badge text-xs" style={{ backgroundColor: c.label_color + '20', border: `1px solid ${c.label_color}50`, color: c.label_color || '#374151' }}>
                        {c.label_name}
                      </span>
                    ) : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button onClick={() => { setSendError(''); setShowQuickSend(c) }} title="Send Message" className="w-7 h-7 flex items-center justify-center rounded-lg bg-brand-50 hover:bg-brand-100 text-brand-600 transition-colors border border-brand-200">
                        <MessageSquare size={12} />
                      </button>
                      <button onClick={() => openEdit(c)} className="w-7 h-7 flex items-center justify-center rounded-lg bg-base-950 hover:bg-base-700 text-base-400 hover:text-base-100 transition-colors border border-base-700">
                        <Edit2 size={12} />
                      </button>
                      <button onClick={() => void handleDelete(c.id).catch(showError)} className="w-7 h-7 flex items-center justify-center rounded-lg bg-red-50 hover:bg-red-100 text-danger-400 transition-colors border border-red-200">
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="text-center py-12 text-base-400">
                    <p className="font-medium">No contacts found</p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Contact form drawer */}
      {showForm && (
        <div className="w-80 flex-shrink-0 border-l border-base-700 bg-white flex flex-col shadow-xl">
          <div className="flex items-center justify-between p-4 border-b border-base-700 bg-base-950">
            <h2 className="text-base-100 font-semibold">{editContact ? 'Edit Contact' : 'New Contact'}</h2>
            <button onClick={() => setShowForm(false)} className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-base-700 text-base-400 hover:text-base-200 transition-colors">
              <X size={16} />
            </button>
          </div>
          <form onSubmit={event => { setOperationError(''); void handleSubmit(event).catch(showError) }} className="flex-1 p-4 space-y-4 overflow-y-auto">
            <div>
              <label className="text-xs text-base-400 font-medium mb-1 block">Full Name *</label>
              <input className="input" required value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="John Doe" />
            </div>
            <div>
              <label className="text-xs text-base-400 font-medium mb-1 block">Phone *</label>
              <input className="input" required value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} placeholder="+919876543210" />
            </div>
            <div>
              <label className="text-xs text-base-400 font-medium mb-1 block">Email</label>
              <input className="input" type="email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} placeholder="john@example.com" />
            </div>
            <div>
              <label className="text-xs text-base-400 font-medium mb-1 block">Label</label>
              <select className="input" value={form.labelId} onChange={e => setForm(f => ({ ...f, labelId: e.target.value }))}>
                <option value="">No label</option>
                {labels.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-base-400 font-medium mb-1 block">Notes</label>
              <textarea className="input h-20 resize-none text-sm" value={form.notes}
                onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} placeholder="Any notes..." />
            </div>
            <button type="submit" className="btn-primary w-full justify-center">{editContact ? 'Update Contact' : 'Add Contact'}</button>
          </form>
        </div>
      )}

      {/* Label modal */}
      {showLabelModal && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl border border-base-700 w-full max-w-sm p-6 animate-fade-in">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base-100 font-semibold">Contact Labels</h2>
              <button onClick={() => setShowLabelModal(false)} className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-base-950 text-base-400 hover:text-base-200 transition-colors">
                <X size={16} />
              </button>
            </div>
            <div className="space-y-2 mb-4 max-h-48 overflow-y-auto">
              {labels.map(l => (
                <div key={l.id} className="flex items-center gap-3 p-2.5 bg-base-950 rounded-xl border border-base-700">
                  <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: l.color }} />
                  <span className="text-base-200 text-sm flex-1">{l.name}</span>
                </div>
              ))}
              {labels.length === 0 && <p className="text-base-400 text-sm text-center py-3">No labels yet</p>}
            </div>
            <form onSubmit={event => { setOperationError(''); void createLabel(event).catch(showError) }} className="flex gap-2 border-t border-base-700 pt-4">
              <input type="color" value={newLabel.color} onChange={e => setNewLabel(f => ({ ...f, color: e.target.value }))} className="h-9 w-9 rounded-lg cursor-pointer bg-transparent border border-base-700" />
              <input className="input flex-1 text-sm" required placeholder="Label name" value={newLabel.name}
                onChange={e => setNewLabel(f => ({ ...f, name: e.target.value }))} />
              <button type="submit" className="btn-primary text-xs px-3"><Plus size={14} /></button>
            </form>
          </div>
        </div>
      )}
      {/* Quick Send Modal */}
      {showQuickSend && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl border border-base-700 w-full max-w-sm p-6 animate-fade-in">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base-100 font-semibold flex items-center gap-2">
                <MessageSquare size={16} className="text-brand-500" /> Message {showQuickSend.name}
              </h2>
              <button onClick={() => { setShowQuickSend(null); setQuickSendMessage('') }} className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-base-950 text-base-400 hover:text-base-200 transition-colors">
                <X size={16} />
              </button>
            </div>
            {accounts.length === 0 ? (
              <p className="text-sm text-base-400 text-center py-4">No connected WhatsApp accounts found. Please connect an account first.</p>
            ) : (
              <form onSubmit={handleQuickSend} className="space-y-4">
                {sendError && <p role="alert" className="text-sm text-red-700">{sendError}</p>}
                <div>
                  <label className="text-xs text-base-400 font-medium mb-1 block">From Account</label>
                  <select className="input text-sm" value={quickSendAccount} onChange={e => setQuickSendAccount(e.target.value)} required>
                    {accounts.map(a => <option key={a.id} value={a.id}>{a.name} ({a.phone})</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-base-400 font-medium mb-1 block">Message</label>
                  <textarea 
                    className="input h-24 resize-none text-sm" 
                    required 
                    value={quickSendMessage}
                    onChange={e => setQuickSendMessage(e.target.value)}
                    placeholder="Type your message here..."
                  />
                </div>
                <button type="submit" disabled={sendingQuickMessage || !quickSendMessage.trim()} className="btn-primary w-full justify-center">
                  {sendingQuickMessage ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Send size={14} />} Send Directly
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
