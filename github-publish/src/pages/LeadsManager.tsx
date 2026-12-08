import { useConfirmAction } from '../components/Confirmation'
import { useState, useEffect, useRef } from 'react'
import { downloadLeadCsv } from '../leadCsv'
import { Users, Filter, Download, Search, Tag, Trash2, CheckSquare } from 'lucide-react'

const followUpStatuses: LeadFollowUpStatus[] = ['New', 'Contacted', 'Replied', 'Closed']

export default function LeadsManager() {
  const confirmAction = useConfirmAction()
  const [searchTerm, setSearchTerm] = useState('')
  const [leads, setLeads] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  
  const [selectedLeads, setSelectedLeads] = useState<string[]>([])
  const [statusFilter, setStatusFilter] = useState('all')
  const [sourceFilter, setSourceFilter] = useState('all')
  const [showFilters, setShowFilters] = useState(false)
  const [exportScope, setExportScope] = useState('filtered')
  const [error, setError] = useState('')
  const [followUpFilter, setFollowUpFilter] = useState('all')
  const [dueOnly, setDueOnly] = useState(false)
  const [followUp, setFollowUp] = useState<{ id: string; name: string; status: LeadFollowUpStatus; date: string; notes: string } | null>(null)
  const [followUpError, setFollowUpError] = useState('')
  const [savingFollowUp, setSavingFollowUp] = useState(false)
  const followUpDialog = useRef<HTMLDialogElement>(null)
  const now = new Date()
  const today = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)

  useEffect(() => {
    if (followUp && !followUpDialog.current?.open) followUpDialog.current?.showModal()
  }, [followUp])

  const editFollowUp = (lead: Lead & { id: string }) => {
    setFollowUpError('')
    setFollowUp({
      id: lead.id, name: lead.name, status: lead.follow_up_status || 'New',
      date: lead.follow_up_date || '', notes: lead.notes || '',
    })
  }

  const saveFollowUp = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!followUp || savingFollowUp) return
    setSavingFollowUp(true)
    setFollowUpError('')
    try {
      const updated = await window.wasender.leads.updateFollowUp(followUp.id, {
        status: followUp.status, date: followUp.date || null, notes: followUp.notes,
      })
      setLeads(previous => previous.map(lead => lead.id === updated.id ? updated : lead))
      setFollowUp(null)
    } catch (error) {
      setFollowUpError(error instanceof Error ? error.message : String(error))
    } finally {
      setSavingFollowUp(false)
    }
  }

  const loadLeads = async () => {
    try {
      if (!window.wasender?.leads) throw new Error('Open the desktop app to view saved leads.')
      setLeads(await window.wasender.leads.getAll())
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadLeads()
  }, [])

  const deleteLead = async (id: string) => {
    try {
      if (await window.wasender?.leads?.delete(id)) {
        setLeads(prev => prev.filter(l => l.id !== id))
        setSelectedLeads(prev => prev.filter(selectedId => selectedId !== id))
      }
    } catch (e) {
      console.error('Failed to delete lead:', e)
    }
  }

  const clearAll = async () => {
    if (!await confirmAction('Are you sure you want to delete ALL scraped leads?')) return
    try {
      await window.wasender?.leads?.clear()
      setLeads([])
      setSelectedLeads([])
    } catch (e) {
      console.error('Failed to clear leads:', e)
    }
  }

  const [isValidating, setIsValidating] = useState(false)
  const validateNumbers = async () => {
    if (leads.length === 0) return
    if (!window.wasender?.leads) return
    setIsValidating(true)
    setError('')
    try {
      await window.wasender.leads.checkPhoneFormats()
      await loadLeads()
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error))
    } finally {
      setIsValidating(false)
    }
  }


  const deleteSelected = async () => {
    if (selectedLeads.length === 0) return
    if (!await confirmAction(`Are you sure you want to delete ${selectedLeads.length} leads?`)) return
    try {
      await window.wasender?.leads?.deleteBulk(selectedLeads)
      setLeads(prev => prev.filter(l => !selectedLeads.includes(l.id)))
      setSelectedLeads([])
    } catch (e) {
      console.error('Failed to delete leads:', e)
    }
  }

  const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
    const visibleIds = new Set(filteredLeads.map(lead => lead.id))
    setSelectedLeads(previous => e.target.checked
      ? [...new Set([...previous, ...visibleIds])]
      : previous.filter(id => !visibleIds.has(id)))
  }

  const handleSelectOne = (id: string) => {
    setSelectedLeads(prev => 
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    )
  }

  const filteredLeads = leads.filter(l => {
    const matchesSearch = l.name?.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          l.phone?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          l.category?.toLowerCase().includes(searchTerm.toLowerCase())
    const matchesStatus = statusFilter === 'all' || (statusFilter === 'pending' ? ['pending', 'valid', 'invalid'].includes(l.status) : l.status === statusFilter)
    const matchesSource = sourceFilter === 'all' || l.source === sourceFilter || (!l.source && sourceFilter === 'Unknown')
    const followUpStatus = l.follow_up_status || 'New'
    const matchesFollowUp = followUpFilter === 'all' || followUpStatus === followUpFilter
    const due = l.follow_up_date && l.follow_up_date <= today && followUpStatus !== 'Closed'
    return matchesSearch && matchesStatus && matchesSource && matchesFollowUp && (!dueOnly || due)
  })

  const exportLeads = exportScope === 'all' ? leads
    : exportScope === 'selected' ? leads.filter(lead => selectedLeads.includes(lead.id))
    : filteredLeads
  const statusLabels: Record<string, string> = {
    international_format: 'International format',
    needs_country_code: 'Needs country code',
    invalid_format: 'Invalid format',
    missing: 'Missing number',
    pending: 'Unchecked',
    valid: 'Unchecked',
    invalid: 'Unchecked',
  }

  return (
    <div className="h-full flex flex-col p-6 overflow-hidden bg-base-950">
      {followUp && (
        <dialog ref={followUpDialog} aria-labelledby="follow-up-title"
          onCancel={event => { event.preventDefault(); if (!savingFollowUp) setFollowUp(null) }}
          className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-xl bg-white p-6 shadow-xl backdrop:bg-black/50">
          <form onSubmit={saveFollowUp} className="space-y-4">
            <div>
              <h2 id="follow-up-title" className="text-lg font-bold">Lead follow-up</h2>
              <p className="text-sm text-slate-600">{followUp.name}</p>
            </div>
            <label className="block text-sm">Follow-up status
              <select className="input mt-1 w-full" value={followUp.status}
                onChange={event => setFollowUp({ ...followUp, status: event.target.value as LeadFollowUpStatus })}>
                {followUpStatuses.map(status => <option key={status}>{status}</option>)}
              </select>
            </label>
            <label className="block text-sm">Follow-up date
              <input className="input mt-1 w-full" type="date" value={followUp.date}
                onChange={event => setFollowUp({ ...followUp, date: event.target.value })} />
            </label>
            <label className="block text-sm">Notes
              <textarea className="input mt-1 w-full" rows={4} value={followUp.notes}
                onChange={event => setFollowUp({ ...followUp, notes: event.target.value })} />
            </label>
            {followUpError && <p role="alert" className="text-sm text-red-700">{followUpError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setFollowUp(null)} disabled={savingFollowUp}>Cancel</button>
              <button type="submit" className="btn-primary" disabled={savingFollowUp}>{savingFollowUp ? 'Saving…' : 'Save follow-up'}</button>
            </div>
          </form>
        </dialog>
      )}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-base-100 flex items-center gap-2">
            <Users size={24} className="text-brand-500" />
            Leads Manager
          </h1>
          <p className="text-sm text-base-400">Manage, validate and group your scraped leads</p>
        </div>
        <div className="flex items-center gap-3">
          <select aria-label="Rows to export" value={exportScope} onChange={e => setExportScope(e.target.value)} className="rounded-lg border border-base-700 bg-white px-2 py-2 text-sm">
            <option value="filtered">Filtered leads</option>
            <option value="selected">Selected leads</option>
            <option value="all">All leads</option>
          </select>
          <button onClick={() => downloadLeadCsv(exportLeads, 'leads_manager')} disabled={exportLeads.length === 0} className="bg-white hover:bg-base-950 disabled:opacity-50 text-base-100 px-4 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 border border-base-700 shadow-sm">
            <Download size={16} /> Export CSV
          </button>

          {selectedLeads.length > 0 && (
            <button onClick={deleteSelected} className="bg-red-50 text-red-600 border border-red-200 hover:bg-red-100 px-4 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 shadow-sm">
              <Trash2 size={16} /> Delete ({selectedLeads.length})
            </button>
          )}

          <button onClick={clearAll} disabled={leads.length === 0} className="bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 shadow-sm">
            <Trash2 size={16} /> Clear All
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-base-700 shadow-sm flex flex-col h-[calc(100%-80px)] overflow-hidden">
        {/* Toolbar */}
        <div className="p-4 border-b border-base-700 flex items-center justify-between gap-4 bg-base-950/50">
          <div className="flex-1 max-w-md relative">
            <Search size={16} className="absolute left-3 top-2.5 text-base-400" />
            <input
              type="text"
              placeholder="Search leads by name, phone or category..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full bg-white border border-base-700 rounded-lg pl-9 pr-3 py-2 text-sm text-base-100 focus:border-brand-500 focus:outline-none placeholder-base-400 shadow-sm"
            />
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => setShowFilters(!showFilters)} className={`p-2 rounded-lg transition-colors border border-transparent ${showFilters ? 'bg-base-950 text-brand-500' : 'text-base-400 hover:text-base-100 hover:bg-base-950'}`} title="Filter Leads">
              <Filter size={18} />
            </button>
            <button onClick={validateNumbers} disabled={isValidating || leads.length === 0} className="p-2 text-base-400 disabled:opacity-50 hover:text-brand-600 hover:bg-brand-50 rounded-lg transition-colors border-l border-base-700 pl-4 ml-2 flex items-center justify-center gap-2" title="Check phone number format">
              <CheckSquare size={16} className={isValidating ? 'animate-pulse text-brand-500' : 'text-brand-600'} /> 
              <span className="text-xs font-semibold uppercase tracking-wider text-brand-600">{isValidating ? 'Checking…' : 'Check phone format'}</span>
            </button>
          </div>
        </div>

        {error && <p role="alert" className="px-4 py-2 text-sm text-red-600">{error}</p>}

        {/* Extended Filters */}
        {showFilters && (
          <div className="px-4 py-3 border-b border-base-700 bg-base-950 flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <label className="text-xs font-medium text-base-400" htmlFor="lead-phone-filter">Phone format</label>
              <select id="lead-phone-filter" value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="bg-white border border-base-700 rounded text-xs px-2 py-1 focus:outline-none focus:border-brand-500 text-base-100">
                <option value="all">All Statuses</option>
                <option value="international_format">International format</option>
                <option value="needs_country_code">Needs country code</option>
                <option value="invalid_format">Invalid format</option>
                <option value="missing">Missing number</option>
                <option value="pending">Unchecked</option>
              </select>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs font-medium text-base-400">Source:</label>
              <select value={sourceFilter} onChange={e => setSourceFilter(e.target.value)} className="bg-white border border-base-700 rounded text-xs px-2 py-1 focus:outline-none focus:border-brand-500 text-base-100">
                <option value="all">All Sources</option>
                <option value="Google Maps">Google Maps</option>
                <option value="Justdial">Justdial</option>
                <option value="IndiaMart">IndiaMart</option>
                <option value="Sulekha">Sulekha</option>
                <option value="OpenStreetMap">OpenStreetMap</option>
                <option value="Unknown">Unknown</option>
              </select>
            </div>
            <label className="flex items-center gap-2 text-xs text-base-400">
              Follow-up status
              <select className="input text-xs" value={followUpFilter} onChange={event => setFollowUpFilter(event.target.value)}>
                <option value="all">All stages</option>
                {followUpStatuses.map(status => <option key={status}>{status}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2 text-xs text-base-400">
              <input type="checkbox" checked={dueOnly} onChange={event => setDueOnly(event.target.checked)} /> Due or overdue
            </label>
            {(statusFilter !== 'all' || sourceFilter !== 'all' || followUpFilter !== 'all' || dueOnly) && (
               <button onClick={() => { setStatusFilter('all'); setSourceFilter('all'); setFollowUpFilter('all'); setDueOnly(false) }} className="text-xs text-brand-600 hover:text-brand-500 font-medium ml-2">
                 Clear Filters
               </button>
            )}
          </div>
        )}

        {/* Table View */}
        <div className="flex-1 overflow-auto">
          <table className="w-full text-left text-sm text-base-200">
            <thead className="text-xs text-base-400 uppercase bg-base-800 sticky top-0 z-10 shadow-sm border-b border-base-700">
              <tr>
                <th className="px-4 py-3 w-12 text-center">
                  <input 
                    type="checkbox" 
                    className="rounded border-base-600 bg-white" 
                    checked={filteredLeads.length > 0 && filteredLeads.every(lead => selectedLeads.includes(lead.id))}
                    onChange={handleSelectAll}
                  />
                </th>
                <th className="px-4 py-3">Business Name</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Website</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">Phone format</th>
                <th className="px-4 py-3">Follow-up</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-base-700">
              {loading ? (
                 <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-base-400">Loading leads...</td>
                 </tr>
              ) : filteredLeads.length === 0 ? (
                 <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-base-400">No leads found.</td>
                 </tr>
              ) : filteredLeads.map((lead) => (
                <tr key={lead.id} className="hover:bg-base-950 transition-colors group">
                  <td className="px-4 py-3 text-center">
                    <input 
                      type="checkbox" 
                      className="rounded border-base-600 bg-white" 
                      checked={selectedLeads.includes(lead.id)}
                      onChange={() => handleSelectOne(lead.id)}
                    />
                  </td>
                  <td className="px-4 py-3 font-medium text-base-100">{lead.name}</td>
                  <td className="px-4 py-3 font-mono text-brand-600">{lead.phone?.replace(/\D/g, '').length >= 7 ? lead.phone : 'Not listed'}</td>
                  <td className="px-4 py-3 text-base-300">{lead.email || 'Not listed'}</td>
                  <td className="max-w-48 truncate px-4 py-3 text-base-300" title={lead.website}>{lead.website || 'Not listed'}</td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-base-950 text-base-300 text-xs font-medium border border-base-700">
                      <Tag size={10} /> {lead.category || 'N/A'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-base-300">{lead.source}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex px-2 py-1 rounded-full text-xs font-semibold ${
                      lead.status === 'international_format' ? 'bg-green-50 text-green-700 border border-green-200' : 
                      lead.status === 'invalid_format' ? 'bg-red-50 text-red-700 border border-red-200' : 
                      'bg-yellow-50 text-yellow-700 border border-yellow-200'
                    }`}>
                      {statusLabels[lead.status || 'pending'] || lead.status}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs">
                    <button type="button" className="font-semibold text-brand-700 underline-offset-2 hover:underline" onClick={() => editFollowUp(lead)}
                      aria-label={`Edit follow-up for ${lead.name}`}>{lead.follow_up_status || 'New'}</button>
                    {lead.follow_up_date && <div className={lead.follow_up_date <= today && lead.follow_up_status !== 'Closed' ? 'text-amber-700' : 'text-base-400'}>{lead.follow_up_date}</div>}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button onClick={() => deleteLead(lead.id)} className="p-1.5 text-base-400 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-all">
                      <Trash2 size={16} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        
        {/* Pagination Details */}
        <div className="p-4 border-t border-base-700 flex items-center justify-between text-xs text-base-400 bg-base-950/50 mt-auto">
          <span>Showing {filteredLeads.length > 0 ? 1 : 0} to {filteredLeads.length} of {filteredLeads.length} entries</span>
          <div className="flex gap-1">
            <button className="px-3 py-1 bg-white border border-base-700 rounded text-base-400 hover:bg-base-950">Previous</button>
            <button className="px-3 py-1 bg-brand-600 border border-brand-600 rounded text-white font-medium shadow-sm">1</button>
            <button className="px-3 py-1 bg-white border border-base-700 rounded text-base-400 hover:bg-base-950">Next</button>
          </div>
        </div>
      </div>
    </div>
  )
}
