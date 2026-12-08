import { useEffect, useState } from 'react'
import { csvCell, downloadCsv } from '../leadCsv'

const statuses: Record<string, string> = {
  sent: 'Sent',
  failed: 'Failed',
  pending: 'Pending',
  retry: 'Pending retry',
  processing: 'Sending',
  skipped: 'Skipped',
  opted_out: 'Opted out',
  uncertain: 'Unconfirmed',
}

const pageSize = 25

function timestamp(milliseconds: number | null) {
  return milliseconds == null ? '—' : new Date(milliseconds).toLocaleString()
}

function seconds(milliseconds: number | null) {
  return milliseconds == null ? '—' : `${(milliseconds / 1000).toFixed(3)} s`
}

export default function CampaignSendLog({ campaignId, refresh }: { campaignId: string; refresh: unknown }) {
  const [rows, setRows] = useState<CampaignLog[] | null>(null)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('all')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [exporting, setExporting] = useState(false)

  const exportReport = async () => {
    setExporting(true)
    try {
      const logs = await window.wasender.bulk.getCampaignLogs(campaignId)
      if (!logs.length) return
      const iso = (ms: number | null) => ms == null ? '' : new Date(ms).toISOString()
      const header = 'Phone,Recipient,Status,Failure reason or details,Started (UTC),Finished (UTC),Actual delay (ms)'
      const lines = logs.map(row => [
        row.phone, row.recipient_name || '', statuses[row.status] || row.status, row.error || '',
        iso(row.attempt_started_ms),
        iso(row.attempt_finished_ms ?? (row.sent_at == null || row.status === 'uncertain' ? null : row.sent_at * 1000)),
        String(row.observed_delay_ms ?? ''),
      ].map((value, index) => csvCell(value, index === 0)).join(','))
      downloadCsv([header, ...lines].join('\r\n'), `campaign-${campaignId}-report.csv`)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setExporting(false)
    }
  }

  useEffect(() => {
    let active = true
    const timer = setTimeout(async () => {
      try {
        const logs = await window.wasender.bulk.getCampaignLogs(campaignId)
        if (active) {
          setRows(logs)
          setError('')
        }
      } catch (failure) {
        if (active) setError(failure instanceof Error ? failure.message : String(failure))
      }
    }, refresh ? 150 : 0)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [campaignId, refresh])

  const filtered = (rows || []).filter(row => (status === 'all' || row.status === status) &&
    (!search.trim() || `${row.recipient_name || ''} ${row.phone}`.toLowerCase().includes(search.trim().toLowerCase())))
  const lastPage = Math.max(0, Math.ceil(filtered.length / pageSize) - 1)
  const currentPage = Math.min(page, lastPage)
  const start = currentPage * pageSize
  const visible = filtered.slice(start, start + pageSize)

  return (
    <section aria-label="Campaign send log" className="mt-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-base-100">Send log</h3>
          {rows && (
            <p className="mt-1 text-xs text-base-400">
              {rows.filter(row => row.status === 'sent').length} sent · {rows.filter(row => row.status === 'failed').length} failed
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary text-xs" disabled={!rows?.length || exporting} onClick={exportReport}>
            {exporting ? 'Preparing CSV…' : 'Export full CSV'}
          </button>
          <input aria-label="Find name or phone number" className="input text-xs" placeholder="Name or phone number" value={search}
            onChange={event => { setSearch(event.target.value); setPage(0) }} />
          <select aria-label="Send status" className="input text-xs" value={status}
            onChange={event => { setStatus(event.target.value); setPage(0) }}>
            <option value="all">All statuses</option>
            {Object.entries(statuses).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
          </select>
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      {!rows && !error && <p role="status" className="text-sm text-base-400">Loading send log…</p>}
      {rows && !filtered.length && (
        <p className="text-sm text-base-400">{rows.length ? 'No recipients match this filter.' : 'No logged recipients yet.'}</p>
      )}
      {!!visible.length && (
        <>
          <div className="overflow-x-auto rounded-lg border border-base-700">
            <table className="w-full min-w-[740px] bg-white text-left text-xs">
              <thead className="bg-base-950 text-base-400">
                <tr>
                  <th className="px-3 py-2">Recipient</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Started</th>
                  <th className="px-3 py-2">Finished</th>
                  <th className="px-3 py-2">Wait before send</th>
                  <th className="px-3 py-2">Details</th>
                </tr>
              </thead>
              <tbody>
                {visible.map(row => (
                  <tr key={row.id} className="border-t border-base-700 align-top">
                    <td className="px-3 py-2 text-base-100">
                      {row.recipient_name && <div className="font-medium">{row.recipient_name}</div>}
                      <div className="font-mono">{row.phone}</div>
                    </td>
                    <td className="px-3 py-2">
                      <span className={`font-semibold ${row.status === 'sent' ? 'text-emerald-700' : row.status === 'failed' ? 'text-rose-700' : 'text-base-400'}`}>
                        {statuses[row.status] || row.status}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">{timestamp(row.attempt_started_ms)}</td>
                    <td className="whitespace-nowrap px-3 py-2">{timestamp(row.attempt_finished_ms ?? (row.sent_at == null || row.status === 'uncertain' ? null : row.sent_at * 1000))}</td>
                    <td className="whitespace-nowrap px-3 py-2">
                      <div>Planned {seconds(row.planned_delay_ms)}</div>
                      <div>Actual {seconds(row.observed_delay_ms)}</div>
                    </td>
                    <td className="min-w-[10rem] break-words px-3 py-2 text-base-400">{row.error || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-base-400">Actual wait runs from the previous attempt’s finish to the next attempt’s start and includes time paused. Sent records a completed send attempt.</p>
          {lastPage > 0 && (
            <div className="flex items-center justify-between text-xs text-base-400">
              <button type="button" className="btn-secondary" disabled={!currentPage} onClick={() => setPage(currentPage - 1)}>Previous</button>
              <span>{start + 1}–{start + visible.length} of {filtered.length}</span>
              <button type="button" className="btn-secondary" disabled={currentPage === lastPage} onClick={() => setPage(currentPage + 1)}>Next</button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
