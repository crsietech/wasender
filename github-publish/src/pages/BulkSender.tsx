import { useConfirmAction } from '../components/Confirmation'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Plus, Play, Pause, Trash2, FileText, X, ChevronDown, ChevronUp, BarChart2, Pencil } from 'lucide-react'
import { mapCampaignRecipients, readCampaignSheet, type RecipientColumns, type RecipientSheet } from '../campaignImport'
import { formatCampaignMessage, mergeCampaignRecipients, normalizeCampaignPhone, validateCampaignTiming, type CampaignRecipient } from '../../electron/services/campaign-recipients'
import CampaignSendLog from '../components/CampaignSendLog'

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    draft: 'badge badge-gray', 
    running: 'badge badge-green',
    paused: 'badge badge-yellow', 
    completed: 'badge badge-blue',
  }
  return <span className={map[status] || 'badge badge-gray'}>{status}</span>
}

interface CampaignForm {
  name: string; accountIds: string[]; phoneNumbers: string; messageBody: string
  delayMin: number; delayMax: number; dailyCap: number; templateId: string
  contactIds: string[]
}

const defaultForm: CampaignForm = {
  name: '', accountIds: [], phoneNumbers: '', messageBody: '',
  delayMin: 3, delayMax: 8, dailyCap: 200, templateId: '', contactIds: [],
}

export default function BulkSender({ title = 'Broadcast Campaigns', useSavedLeads = false }: { title?: string; useSavedLeads?: boolean }) {
  const confirmAction = useConfirmAction()
  const [campaigns, setCampaigns] = useState<Campaign[]>([])
  const [templates, setTemplates] = useState<Template[]>([])
  const [accounts, setAccounts] = useState<Account[]>([])
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState<CampaignForm>(defaultForm)
  const [editing, setEditing] = useState<string | null>(null)
  const [delayMode, setDelayMode] = useState<'fixed' | 'range'>('range')
  const [leads, setLeads] = useState<Lead[]>([])
  const [audience, setAudience] = useState('')
  const [uploaded, setUploaded] = useState<(RecipientSheet & { filename: string }) | null>(null)
  const [savedRecipients, setSavedRecipients] = useState<CampaignRecipient[]>([])
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [review, setReview] = useState<{ campaign: Campaign; summary: CampaignReview } | null>(null)
  const [reviewError, setReviewError] = useState('')
  const reviewDialog = useRef<HTMLDialogElement>(null)
  const [progress, setProgress] = useState<Record<string, any>>({})
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [showTemplateModal, setShowTemplateModal] = useState(false)
  const [tplForm, setTplForm] = useState({ name: '', body: '' })
  const imported = useMemo(() => uploaded ? mapCampaignRecipients(uploaded.rows, uploaded.columns) : null, [uploaded])
  const phones = form.phoneNumbers.split('\n').map(phone => phone.trim()).filter(Boolean)
  const namedRecipients = mergeCampaignRecipients([...(imported?.recipients || []), ...savedRecipients])
  const previewRecipients = mergeCampaignRecipients([...namedRecipients, ...phones.map(phone => ({ phone, name: '' }))])
  const delayMax = delayMode === 'fixed' ? form.delayMin : form.delayMax

  useEffect(() => {
    if (review && !reviewDialog.current?.open) reviewDialog.current?.showModal()
  }, [review])

  const openCampaign = (campaign?: Campaign) => {
    setError('')
    setAudience('')
    setUploaded(null)
    setEditing(campaign?.id ?? null)
    setSavedRecipients(campaign ? JSON.parse(campaign.recipients || '[]') : [])
    setDelayMode(campaign && campaign.delay_min === campaign.delay_max ? 'fixed' : 'range')
    setForm(campaign ? {
      name: campaign.name,
      accountIds: JSON.parse(campaign.account_ids),
      contactIds: JSON.parse(campaign.contact_ids || '[]'),
      phoneNumbers: (JSON.parse(campaign.phone_numbers || '[]') as string[]).join('\n'),
      messageBody: campaign.message_body,
      delayMin: campaign.delay_min,
      delayMax: campaign.delay_max,
      dailyCap: campaign.daily_cap,
      templateId: campaign.template_id || '',
    } : defaultForm)
    setShowForm(true)
  }

  useEffect(() => {
    load()
    if (!window.wasender) return
    const unsub = window.wasender.bulk.onProgress((event: any) => {
      setProgress(previous => ({ ...previous, [event.campaignId]: event }))
      void load()
    })
    return unsub
  }, [useSavedLeads])

  const load = async () => {
    if (!window.wasender) return
    try {
      const [campaignRows, templateRows, accountRows, savedLeads] = await Promise.all([
        window.wasender.bulk.getCampaigns(),
        window.wasender.bulk.getTemplates(),
        window.wasender.accounts.list(),
        useSavedLeads ? window.wasender.leads?.getAll() : [],
      ])
      setCampaigns(campaignRows)
      setTemplates(templateRows)
      setAccounts(accountRows)
      setLeads(savedLeads || [])
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure))
    }
  }

  const perform = async (action: () => Promise<void>) => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await action()
      await load()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setBusy(false)
    }
  }

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!window.wasender || importing) return
    await perform(async () => {
      if (uploaded && uploaded.columns.phone < 0) throw new Error('Choose the phone column in your spreadsheet.')
      if (uploaded && !imported?.recipients.length) throw new Error('The spreadsheet has no usable numbers. Check the phone column or remove the upload.')
      if (!form.name.trim() || !form.accountIds.length || (!previewRecipients.length && !form.contactIds.length) || !form.messageBody.trim()) {
        throw new Error('Enter a campaign name, choose a sender, and add recipients and a message.')
      }
      if (phones.some(phone => !normalizeCampaignPhone(phone))) {
        throw new Error('Check the pasted phone numbers. Use a country code followed by the number.')
      }
      validateCampaignTiming(form.delayMin, delayMax, form.dailyCap)
      const invalidRows = Array.from({ length: imported?.invalid || 0 }, () => ({ phone: '', name: '' }))
      const recipients = [...(imported?.validRows || []), ...invalidRows, ...savedRecipients]
      const payload = { ...form, name: form.name.trim(), delayMax, phoneNumbers: phones, recipients }
      if (editing) await window.wasender.bulk.updateCampaign(editing, payload)
      else await window.wasender.bulk.createCampaign(payload)
      setShowForm(false)
      setForm(defaultForm)
      setAudience('')
      setUploaded(null)
      setSavedRecipients([])
      setEditing(null)
    })
  }

  const importRecipients = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError('')
    setUploaded(null)
    setImporting(true)
    try {
      const data = await readCampaignSheet(file)
      setUploaded({ ...data, filename: file.name })
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setImporting(false)
    }
  }

  const handleReview = (campaign: Campaign) => perform(async () => {
    const summary = await window.wasender.bulk.reviewCampaign(campaign.id)
    setReviewError('')
    setReview({ campaign, summary })
  })

  const closeReview = () => {
    if (!busy) setReview(null)
  }

  const confirmStart = async () => {
    if (!review || busy) return
    const { campaign, summary } = review
    setBusy(true)
    setReviewError('')
    try {
      await window.wasender.bulk.startCampaign(campaign.id, summary.token)
      setReview(null)
      await load()
    } catch (failure) {
      setReviewError(failure instanceof Error ? failure.message : String(failure))
      try {
        setReview({ campaign, summary: await window.wasender.bulk.reviewCampaign(campaign.id) })
      } catch {
        setReview(null)
        setError(failure instanceof Error ? failure.message : String(failure))
      }
    } finally {
      setBusy(false)
    }
  }
  const handlePause = (id: string) => perform(async () => { await window.wasender.bulk.pauseCampaign(id) })
  const handleDelete = async (id: string) => {
    if (await confirmAction('Delete this campaign?')) void perform(async () => { await window.wasender.bulk.deleteCampaign(id) })
  }

  const saveTemplate = async (event: React.FormEvent) => {
    event.preventDefault()
    await perform(async () => {
      await window.wasender.bulk.saveTemplate(tplForm)
      setShowTemplateModal(false)
      setTplForm({ name: '', body: '' })
    })
  }

  const addAudience = () => {
    const selected = leads.filter(lead => (lead.category || 'Uncategorized') === audience)
      .map(lead => ({ phone: lead.phone ?? '', name: lead.name || lead.business || '' }))
    setSavedRecipients(previous => mergeCampaignRecipients([...previous, ...selected]))
  }

  const loadDemoTemplate = (type: string) => {
    if (type === 'promo') setTplForm({ name: 'Summer Promo', body: 'Hi {{name}},\n\nGet 20% off this summer on our entirely new collection! Valid until the end of the month.\n\nCheers,\nYour Company' })
    if (type === 'reminder') setTplForm({ name: 'Appointment Reminder', body: 'Hi {{name}},\n\nThis is a quick reminder about your appointment tomorrow. Please let us know if you need to reschedule.' })
    if (type === 'welcome') setTplForm({ name: 'Welcome Message', body: 'Welcome {{name}}! We are thrilled to have you connected with us.\n\nReply STOP at any time to opt out.' })
    if (type === 'event') setTplForm({ name: 'Event Invitation', body: 'Hello {{name}}!\n\nYou are invited to our exclusive upcoming event. RSVP by replying to this message!\n\nLocation: [Location]\nTime: [Time]' })
    if (type === 'update') setTplForm({ name: 'Product Update', body: 'Hi {{name}},\n\nWe have just released an exciting new update! Check it out and let us know what you think.\n\nRead more: [Link]' })
    if (type === 'followup') setTplForm({ name: 'Follow Up', body: 'Hi {{name}},\n\nJust checking in! Did you have any questions about [Topic] or need further assistance? We are here to help.' })
    if (type === 'webinar') setTplForm({ name: 'Webinar Invite', body: 'Hi {{name}},\n\nJoin our free webinar on [Date] to learn about [Topic]. Secure your spot today: [Link]' })
    if (type === 'feedback') setTplForm({ name: 'Feedback Request', body: 'Hi {{name}},\n\nWe hope you enjoyed [Product/Service]. Could you take 1 minute to share your feedback? [Link]\n\nThank you!' })
    if (type === 'holiday') setTplForm({ name: 'Holiday Greetings', body: 'Happy Holidays, {{name}}!\n\nWishing you joy and prosperity this season. Thank you for being a valued customer!\n\nBest,\nYour Team' })
    if (type === 'news') setTplForm({ name: 'Newsletter', body: 'Hi {{name}},\n\nHere is our latest newsletter! Read about our new insights and tips here: [Link]' })
  }

  const connectedAccounts = accounts.filter(a => a.status === 'connected')

  return (
    <div className="h-full flex overflow-hidden bg-base-950">
      {review && (
        <dialog ref={reviewDialog} onCancel={event => { event.preventDefault(); closeReview() }} aria-labelledby="send-review-title" className="m-auto w-[calc(100%-2rem)] max-w-xl max-h-[85vh] overflow-y-auto rounded-xl bg-white p-6 text-slate-900 shadow-xl backdrop:bg-black/50">
          <h2 id="send-review-title" className="text-xl font-bold">Review campaign</h2>
          <p className="mt-1 text-sm text-slate-600">{review.campaign.name}</p>
          <dl className="my-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
            {[
              ['Eligible', review.summary.eligible],
              ['Can send today', Math.min(review.summary.eligible, review.summary.remainingToday)],
              ['Opted out', review.summary.optedOut],
              ['Duplicates', review.summary.duplicates],
              ['Invalid numbers', review.summary.invalid],
              ['Missing names', review.summary.missingNames],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg bg-slate-100 p-3">
                <dt className="text-slate-600">{label}</dt><dd className="mt-1 text-lg font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-sm text-slate-600">Delay between attempts: {review.summary.delayMin === review.summary.delayMax ? review.summary.delayMin : `${review.summary.delayMin}–${review.summary.delayMax}`} seconds</p>
          {review.summary.unresolvedOptOuts > 0 && <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{review.summary.unresolvedOptOuts} STOP {review.summary.unresolvedOptOuts === 1 ? 'request is' : 'requests are'} waiting for WhatsApp to provide a phone number.</p>}
          {review.summary.samples.length > 0 && (
            <section className="mt-4 space-y-2" aria-label="Message previews">
              <h3 className="text-sm font-semibold">Message previews</h3>
              {review.summary.samples.map(sample => (
                <div key={sample.phone} className="rounded-lg border border-slate-200 p-3 text-sm">
                  <p className="font-medium">{sample.name ? `${sample.name} · ` : ''}+{sample.phone}</p>
                  <p className="mt-1 whitespace-pre-wrap break-words">{sample.message}</p>
                </div>
              ))}
            </section>
          )}
          {reviewError && <p role="alert" className="mt-3 text-sm text-red-700">{reviewError}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={closeReview} disabled={busy}>Cancel</button>
            <button type="button" className="btn-primary" onClick={confirmStart} disabled={busy || !review.summary.eligible || !review.summary.remainingToday}>
              {review.campaign.status === 'paused' ? 'Resume sending' : 'Start sending'}
            </button>
          </div>
        </dialog>
      )}
      {/* Campaign list */}
      <div className="flex-1 overflow-y-auto p-6 space-y-4">
        {!showForm && error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-base-100">{title}</h1>
            <p className="text-base-400 text-sm mt-0.5">Send personalized messages at scale</p>
          </div>
          <div className="flex gap-2">
            <button onClick={() => setShowTemplateModal(true)} className="btn-secondary text-xs">
              <FileText size={14} /> Templates
            </button>
            <button onClick={() => openCampaign()} className="btn-primary text-xs">
              <Plus size={14} /> New Campaign
            </button>
          </div>
        </div>

        {campaigns.length === 0 ? (
          <div className="card p-12 flex flex-col items-center text-base-400">
            <BarChart2 size={40} className="opacity-30 mb-3" />
            <p className="font-semibold text-base-200">No campaigns yet</p>
            <p className="text-sm mt-1 text-base-400">Create your first broadcast campaign</p>
          </div>
        ) : (
          <div className="space-y-3">
            {campaigns.map(c => {
              const prog = progress[c.id]
              const isExpanded = expandedId === c.id
              return (
                <div key={c.id} className="card overflow-hidden hover:shadow-md transition-all">
                  <div className="p-4">
                    <div className="flex items-center gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-base-100 font-semibold truncate">{c.name}</p>
                          <StatusBadge status={c.status} />
                        </div>
                        <p className="text-base-400 text-xs mt-1 truncate">{c.message_body}</p>
                        <div className="flex items-center gap-4 mt-2 text-xs text-base-500 font-medium">
                          <span>Sent: <span className="text-brand-600">{c.total_sent}</span></span>
                          <span>Failed: <span className="text-danger-500">{c.total_failed}</span></span>
                          <span className="text-base-400">Cap: {c.daily_cap}/day</span>
                          <span className="text-base-400">Delay: {c.delay_min === c.delay_max ? c.delay_min : `${c.delay_min}–${c.delay_max}`}s</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        {c.status === 'draft' && (
                          <button type="button" onClick={() => openCampaign(c)} disabled={busy} title="Edit draft" aria-label="Edit draft" className="btn-secondary py-1.5 px-3 text-xs"><Pencil size={12} /></button>
                        )}
                        {(c.status === 'draft' || c.status === 'paused') && (
                          <button onClick={() => handleReview(c)} disabled={busy} className="btn-primary py-1.5 px-3 text-xs"><Play size={12} /> Review {c.status === 'paused' ? 'resume' : 'campaign'}</button>
                        )}
                        {c.status === 'running' && (
                          <button onClick={() => handlePause(c.id)} disabled={busy} aria-label="Pause campaign" className="btn-secondary py-1.5 px-3 text-xs"><Pause size={12} /></button>
                        )}
                        <button onClick={() => setExpandedId(isExpanded ? null : c.id)} aria-label={`Send log for ${c.name}`} aria-expanded={isExpanded} className="btn-secondary py-1.5 px-3 text-xs">
                          Send log
                          {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                        </button>
                        <button onClick={() => handleDelete(c.id)} disabled={busy} aria-label="Delete campaign" className="btn-danger py-1.5 px-3 text-xs border border-red-200"><Trash2 size={12} /></button>
                      </div>
                    </div>
                    {c.status === 'paused' && prog?.reason && <p className="mt-2 text-xs text-amber-700">{prog.reason}</p>}

                    {/* Progress bar */}
                    {c.status === 'running' && prog && (
                      <div className="mt-3">
                        <div className="h-2 bg-base-700 rounded-full overflow-hidden shadow-inner flex">
                          <div className="h-full bg-brand-500 rounded-full transition-all" style={{ width: `${Math.min(100, ((c.sent_today ?? 0) / c.daily_cap) * 100)}%` }} />
                        </div>
                        <p className="text-xs text-base-400 mt-1 font-medium">
                          {prog.event === 'sent' ? 'Message sent' : prog.event === 'failed' ? 'Send failed' : 'Sending campaign'}
                        </p>
                      </div>
                    )}
                  </div>

                  {isExpanded && (
                    <div className="border-t border-base-700 px-4 py-3 bg-base-950">
                      <p className="text-xs text-base-400 font-semibold mb-1 uppercase tracking-wider">Message preview</p>
                      <p className="text-sm text-base-200 whitespace-pre-wrap mt-1">{c.message_body}</p>
                      <CampaignSendLog campaignId={c.id} refresh={prog} />
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Create Campaign Drawer */}
      {showForm && (
        <div className="w-[min(34rem,100%)] flex-shrink-0 border-l border-base-700 bg-white flex flex-col shadow-xl">
          <div className="flex items-center justify-between p-4 border-b border-base-700 bg-base-950">
            <h2 className="text-base-100 font-semibold">{editing ? 'Edit Campaign Draft' : 'New Campaign'}</h2>
            <button onClick={() => setShowForm(false)} aria-label="Close campaign editor" disabled={importing || busy} className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-base-700 text-base-400 hover:text-base-200 transition-colors">
              <X size={16} />
            </button>
          </div>
          <form onSubmit={handleCreate} className="flex-1 overflow-y-auto p-5 space-y-5">
            {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
            <div>
              <label htmlFor="campaign-name" className="text-sm font-semibold mb-1 block">Campaign name</label>
              <input id="campaign-name" className="input" required value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Summer Promo" />
            </div>
            <div>
              <h3 className="text-sm font-semibold mb-1">Sending accounts</h3>
              <div className="space-y-1.5 max-h-32 overflow-y-auto mt-1">
                {connectedAccounts.map(acc => (
                  <label key={acc.id} className="flex items-center gap-2.5 p-2 rounded-xl border border-base-700 bg-base-950 cursor-pointer hover:bg-base-700 transition-colors">
                    <input type="checkbox" className="accent-brand-500 w-3 h-3 ml-1"
                      checked={form.accountIds.includes(acc.id)}
                      onChange={e => setForm(f => ({ ...f, accountIds: e.target.checked ? [...f.accountIds, acc.id] : f.accountIds.filter(id => id !== acc.id) }))}
                    />
                    <div className="flex flex-col flex-1 pl-1">
                      <span className="text-sm text-base-200 font-medium">{acc.name}</span>
                      <span className="text-[10px] text-base-400">{acc.phone}</span>
                    </div>
                  </label>
                ))}
                {connectedAccounts.length === 0 && <p className="text-xs text-amber-600 bg-amber-50 p-2 rounded border border-amber-200">No connected accounts</p>}
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-base-400">
                Upload Excel or CSV
                <input type="file" accept=".xlsx,.xls,.csv" disabled={importing || busy} onChange={importRecipients} className="mt-1 block w-full text-xs" />
              </label>
              <p className="mt-1 text-xs text-base-400">Use the first sheet. Include the country code and format phone numbers as text.</p>
              {importing && <p role="status" className="mt-1 text-xs">Reading spreadsheet…</p>}
              {uploaded && imported && (
                <div className="mt-2 space-y-3 rounded-lg border border-base-700 bg-base-950 p-3">
                  <div className="flex items-start justify-between gap-2 text-xs">
                    <span className="min-w-0 break-all font-medium">{uploaded.filename}</span>
                    <button type="button" className="font-semibold text-rose-700" onClick={() => setUploaded(null)}>Remove file</button>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {([
                      ['phone', 'Phone column'], ['name', 'Name column'], ['lastName', 'Last name column'],
                    ] as [keyof RecipientColumns, string][]).map(([field, label]) => (
                      <label key={field} className="text-xs font-semibold">
                        {label}
                        <select className="input mt-1 w-full min-w-0" value={uploaded.columns[field]}
                          onChange={event => {
                            const column = Number(event.target.value)
                            setUploaded(current => current ? { ...current, columns: { ...current.columns, [field]: column } } : null)
                          }}>
                          <option value={-1}>{field === 'phone' ? 'Choose column' : 'None'}</option>
                          {uploaded.headings.map((heading, index) => <option key={index} value={index}>{heading}</option>)}
                        </select>
                      </label>
                    ))}
                  </div>
                  <div role="status" className="space-y-1 text-xs">
                    {uploaded.columns.phone < 0 ? <p>Choose the column that contains the phone numbers.</p> : (
                      <>
                        <p>{imported.recipients.length} ready · {imported.invalid} invalid · {imported.duplicates} duplicates</p>
                        {imported.recipients.some(recipient => !recipient.name) && <p className="text-amber-700">Some names are blank. Check the name mapping before creating the campaign.</p>}
                        {imported.recipients.slice(0, 3).map(recipient => (
                          <p key={recipient.phone}>{recipient.name || 'No name'} · +{recipient.phone}</p>
                        ))}
                      </>
                    )}
                  </div>
                </div>
              )}
              {!!savedRecipients.length && (
                <div className="mt-2 flex justify-between gap-2 rounded-lg bg-base-950 p-2 text-xs">
                  <span>{savedRecipients.length} saved recipients</span>
                  <button type="button" className="text-rose-700" onClick={() => setSavedRecipients([])}>Clear list</button>
                </div>
              )}
              {!!form.contactIds.length && <p className="mt-2 text-xs text-base-400">{form.contactIds.length} linked contacts from this draft</p>}
              <label htmlFor="campaign-phones" className="mt-3 mb-1 block text-xs font-medium text-base-400">Or paste phone numbers, one per line</label>
              {useSavedLeads && (
                <div className="mb-2 flex gap-2">
                  <select aria-label="Saved lead category" className="input min-w-0 flex-1" value={audience} onChange={event => setAudience(event.target.value)}>
                    <option value="">Select a saved lead category</option>
                    {[...new Set(leads.map(lead => lead.category || 'Uncategorized'))].sort().map(category => (
                      <option key={category}>{category}</option>
                    ))}
                  </select>
                  <button type="button" className="btn-secondary" disabled={!audience} onClick={addAudience}>Add numbers</button>
                </div>
              )}
              <textarea id="campaign-phones" className="input h-20 resize-y font-mono text-xs"
                value={form.phoneNumbers}
                onChange={e => setForm(f => ({ ...f, phoneNumbers: e.target.value }))}
                placeholder="+919876543210&#10;+1234567890"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="campaign-message" className="text-sm font-semibold">Message</label>
                {templates.length > 0 && (
                  <select className="text-xs bg-base-950 text-base-400 rounded px-1 min-h-[22px] border border-base-700 focus:outline-none focus:border-brand-500"
                    aria-label="Message template" value={form.templateId}
                    onChange={event => {
                      const selected = templates.find(template => template.id === event.target.value)
                      setForm(previous => ({ ...previous, templateId: selected?.id ?? '', messageBody: selected?.body ?? previous.messageBody }))
                    }}>
                    <option value="">Use template...</option>
                    {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                )}
              </div>
              <textarea id="campaign-message" className="input h-24 resize-y text-sm" required
                value={form.messageBody}
                onChange={e => setForm(f => ({ ...f, messageBody: e.target.value }))}
                placeholder="Hello {{name}}, ...&#10;Use {{name}}, {{phone}} as variables"
              />
            </div>
            {!!previewRecipients.length && form.messageBody.trim() && (
              <section className="rounded-lg border border-base-700 bg-base-950 p-3">
                <h3 className="text-sm font-semibold">Message preview</h3>
                <p className="my-1 text-xs text-base-400">First recipient · {previewRecipients.length} unique numbers</p>
                <p className="whitespace-pre-wrap break-words text-sm">{formatCampaignMessage(form.messageBody, previewRecipients[0])}</p>
              </section>
            )}
            <fieldset className="space-y-3 rounded-lg border border-base-700 p-3">
              <legend className="px-1 text-sm font-semibold">Sending pace</legend>
              <label className="block text-xs font-semibold">
                Delay type
                <select className="input mt-1 w-full" value={delayMode} onChange={event => setDelayMode(event.target.value as typeof delayMode)}>
                  <option value="fixed">Fixed delay</option>
                  <option value="range">Delay range</option>
                </select>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs font-semibold">
                  {delayMode === 'fixed' ? 'Delay in seconds' : 'Minimum seconds'}
                  <input type="number" className="input mt-1 w-full" required min={0} step={1}
                    value={Number.isNaN(form.delayMin) ? '' : form.delayMin}
                    onChange={event => setForm(previous => ({ ...previous, delayMin: event.target.valueAsNumber }))} />
                </label>
                {delayMode === 'range' && (
                  <label className="text-xs font-semibold">
                    Maximum seconds
                    <input type="number" className="input mt-1 w-full" required min={Math.max(0, form.delayMin || 0)} step={1}
                      value={Number.isNaN(form.delayMax) ? '' : form.delayMax}
                      onChange={event => setForm(previous => ({ ...previous, delayMax: event.target.valueAsNumber }))} />
                  </label>
                )}
              </div>
              <label className="block text-xs font-semibold">
                Daily campaign limit
                <input type="number" className="input mt-1 w-full" required min={1} step={1}
                  value={Number.isNaN(form.dailyCap) ? '' : form.dailyCap}
                  onChange={event => setForm(previous => ({ ...previous, dailyCap: event.target.valueAsNumber }))} />
              </label>
              <p className="text-xs text-base-400">The first send can start immediately. The delay applies between sends. At the daily limit, the campaign pauses.</p>
            </fieldset>
            <div className="sticky bottom-0 border-t border-base-700 bg-white pt-3">
              <button type="submit" disabled={busy || importing} className="btn-primary w-full justify-center py-2.5">{editing ? 'Save draft' : 'Create Campaign'}</button>
            </div>
          </form>
        </div>
      )}

      {/* Template Modal */}
      {showTemplateModal && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl border border-base-700 w-full max-w-lg p-6 animate-fade-in">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base-100 font-semibold text-lg">Message Templates</h2>
              <button onClick={() => setShowTemplateModal(false)} className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-base-950 text-base-400 hover:text-base-200 transition-colors">
                <X size={16} />
              </button>
            </div>
            <div className="max-h-64 overflow-y-auto mb-4 space-y-2">
              {templates.map(t => (
                <div key={t.id} className="p-3.5 bg-base-950 rounded-xl border border-base-700 flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-base-100 text-sm font-semibold truncate">{t.name}</p>
                    <p className="text-base-400 text-xs mt-1 line-clamp-2">{t.body}</p>
                  </div>
                  <button onClick={() => perform(async () => { await window.wasender.bulk.deleteTemplate(t.id) })} className="text-base-400 hover:text-danger-500 transition-colors flex-shrink-0 w-7 h-7 flex items-center justify-center rounded hover:bg-red-50">
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
              {templates.length === 0 && <p className="text-base-400 text-sm text-center py-6 bg-base-950 rounded-xl border border-dashed border-base-700">No templates saved yet</p>}
            </div>
            <form onSubmit={saveTemplate} className="space-y-3 border-t border-base-700 pt-5 mt-2">
              <div className="flex items-center justify-between mb-1 pb-1">
                <span className="text-xs font-semibold text-base-100 uppercase tracking-widest opacity-80">Add New Template</span>
                <div className="flex gap-1.5 items-center flex-wrap justify-end">
                  <span className="text-[10px] text-base-400 font-medium">Demos:</span>
                  <button type="button" onClick={() => loadDemoTemplate('promo')} className="px-2 py-1 bg-brand-50 hover:bg-brand-100 text-brand-600 font-semibold rounded text-[10px] border border-brand-200 transition-colors shadow-sm">Promo</button>
                  <button type="button" onClick={() => loadDemoTemplate('reminder')} className="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-600 font-semibold rounded text-[10px] border border-amber-200 transition-colors shadow-sm">Reminder</button>
                  <button type="button" onClick={() => loadDemoTemplate('welcome')} className="px-2 py-1 bg-purple-50 hover:bg-purple-100 text-purple-600 font-semibold rounded text-[10px] border border-purple-200 transition-colors shadow-sm">Welcome</button>
                  <button type="button" onClick={() => loadDemoTemplate('event')} className="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-600 font-semibold rounded text-[10px] border border-blue-200 transition-colors shadow-sm">Event</button>
                  <button type="button" onClick={() => loadDemoTemplate('update')} className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-600 font-semibold rounded text-[10px] border border-emerald-200 transition-colors shadow-sm">Update</button>
                  <button type="button" onClick={() => loadDemoTemplate('followup')} className="px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-600 font-semibold rounded text-[10px] border border-rose-200 transition-colors shadow-sm">Follow-up</button>
                  <button type="button" onClick={() => loadDemoTemplate('webinar')} className="px-2 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-600 font-semibold rounded text-[10px] border border-indigo-200 transition-colors shadow-sm">Webinar</button>
                  <button type="button" onClick={() => loadDemoTemplate('feedback')} className="px-2 py-1 bg-orange-50 hover:bg-orange-100 text-orange-600 font-semibold rounded text-[10px] border border-orange-200 transition-colors shadow-sm">Feedback</button>
                  <button type="button" onClick={() => loadDemoTemplate('holiday')} className="px-2 py-1 bg-teal-50 hover:bg-teal-100 text-teal-600 font-semibold rounded text-[10px] border border-teal-200 transition-colors shadow-sm">Holiday</button>
                  <button type="button" onClick={() => loadDemoTemplate('news')} className="px-2 py-1 bg-cyan-50 hover:bg-cyan-100 text-cyan-600 font-semibold rounded text-[10px] border border-cyan-200 transition-colors shadow-sm">News</button>
                </div>
              </div>
              <input className="input h-10" required placeholder="Template name" value={tplForm.name} onChange={e => setTplForm(f => ({ ...f, name: e.target.value }))} />
              <textarea className="input h-24 resize-none text-sm leading-relaxed" required placeholder="Template body&#10;Use {{name}}, {{phone}} as variables"
                value={tplForm.body} onChange={e => setTplForm(f => ({ ...f, body: e.target.value }))} />
              <button type="submit" className="btn-primary text-xs w-full justify-center shadow-sm"><Plus size={14} /> Save Template</button>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
