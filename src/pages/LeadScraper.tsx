import { getCountries, getCountryCallingCode } from 'libphonenumber-js'
import { useState, useEffect } from 'react'
import { downloadLeadCsv } from '../leadCsv'
import { ScanSearch, Search, MapPin, Database, Play, Square, Download, Activity, Globe } from 'lucide-react'

const regions = new Intl.DisplayNames(['en'], { type: 'region' })
const countries = getCountries().map(code => ({
  code, label: `${regions.of(code)} (+${getCountryCallingCode(code)})`,
})).sort((a, b) => a.label.localeCompare(b.label))

export default function LeadScraper() {
  const [phoneCountry, setPhoneCountry] = useState('')
  const [keyword, setKeyword] = useState('')
  const [location, setLocation] = useState('')
  const [source, setSource] = useState('google-maps')
  const [maxResults, setMaxResults] = useState(100)
  const [proxy, setProxy] = useState('') // added proxy state
  const [autoSave, setAutoSave] = useState(false)
  const [emailOnly, setEmailOnly] = useState(false)
  
  const [run, setRun] = useState<ScrapeRun | null>(null)
  const [starting, setStarting] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [saveSummary, setSaveSummary] = useState('')
  const leads = run?.leads ?? []
  const isScraping = starting || run?.status === 'running' || run?.status === 'stopping'
  const saveMessage = (saved: { count: number; updated: number; duplicates: number }) =>
    `${saved.count} added · ${saved.updated} updated · ${saved.duplicates} already saved`

  useEffect(() => {
    const api = window.wasender?.scraper
    if (!api) return
    let mounted = true
    const unsubscribeProgress = api.onProgress(({ id, lead }) => {
      setRun(current => current?.id === id ? { ...current, leads: [...current.leads, lead] } : current)
    })
    const unsubscribeComplete = api.onComplete(setRun)
    api.getRun().then(current => {
      if (mounted) setRun(existing => existing ?? current)
    }).catch(error => {
      if (mounted) setErrorMsg(error.message)
    })
    return () => {
      mounted = false
      unsubscribeProgress()
      unsubscribeComplete()
    }
  }, [])

  const startScraping = async () => {
    setErrorMsg('')
    setSaveSummary('')
    const api = window.wasender?.scraper
    if (!api) {
      setErrorMsg('Open the desktop app to collect leads.')
      return
    }
    setStarting(true)
    try {
      const started = await api.start({ keyword, location, source, maxResults, proxy, autoSave,
        phoneCountry: source === 'google-maps' ? phoneCountry : undefined,
        emailOnly: source === 'openstreetmap' && emailOnly })
      setRun(current => current?.id === started.id ? current : started)
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : String(error))
    } finally {
      setStarting(false)
    }
  }

  const stopScraping = async () => {
    setRun(current => current ? { ...current, status: 'stopping' } : current)
    try {
      const stopped = await window.wasender?.scraper.stop()
      if (stopped) setRun(stopped)
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : String(error))
    }
  }

  const saveToManager = async () => {
    if (!leads.length || !window.wasender?.leads) return
    setIsSaving(true)
    setErrorMsg('')
    try {
      setSaveSummary(saveMessage(await window.wasender.leads.saveBulk(leads)))
    } catch (error) {
      setErrorMsg(`Save failed: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setIsSaving(false)
    }
  }

  const statusMessage = {
    running: 'Scraping in progress…',
    stopping: 'Stopping…',
    completed: 'Scrape completed.',
    empty: 'No matching leads were extracted.',
    canceled: 'Scrape stopped. Results collected so far are available.',
    failed: 'Scrape failed.',
  }


  return (
    <div className="h-full flex flex-col p-6 overflow-hidden bg-base-950">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-base-100 flex items-center gap-2">
            <ScanSearch size={24} className="text-brand-500" />
            Lead Scraper
          </h1>
          <p className="text-sm text-base-400">Extract targeted B2B leads from directories</p>
        </div>
        <div className="flex gap-3">
          {isScraping ? (
            <button onClick={stopScraping} disabled={starting || run?.status === 'stopping'} className="bg-red-50 text-red-600 hover:bg-red-100 px-4 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 border border-red-200">
              <Square size={16} fill="currentColor" /> Stop Scraping
            </button>
          ) : (
            <button onClick={startScraping} className="bg-brand-600 hover:bg-brand-500 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2">
              <Play size={16} fill="currentColor" /> Start Scraper
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-4 gap-6 h-[calc(100%-80px)]">
        {/* Config Sidebar */}
        <div className="col-span-1 bg-white rounded-xl p-5 border border-base-700 shadow-sm flex flex-col gap-5">
          <div>
            <label className="text-xs font-semibold text-base-400 mb-1.5 block">Search Keyword</label>
            <div className="relative">
              <input
                type="text"
                placeholder={source === 'openstreetmap' ? 'e.g. restaurant' : source === 'sulekha' ? 'e.g. packers and movers' : 'e.g. Web Developers'}
                value={keyword}
                onChange={e => setKeyword(e.target.value)}
                className="w-full bg-base-950 border border-base-700 rounded-lg pl-9 pr-3 py-2 text-sm text-base-100 focus:border-brand-500 focus:outline-none placeholder-base-400"
              />
              <Search size={16} className="absolute left-3 top-2.5 text-base-400" />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-base-400 mb-1.5 block">Location / City</label>
            <div className="relative">
              <input
                type="text"
                placeholder={source === 'openstreetmap' ? 'e.g. Pune or 18.5204, 73.8567' : source === 'sulekha' ? 'e.g. Pune' : 'e.g. New York, USA'}
                value={location}
                onChange={e => setLocation(e.target.value)}
                className="w-full bg-base-950 border border-base-700 rounded-lg pl-9 pr-3 py-2 text-sm text-base-100 focus:border-brand-500 focus:outline-none placeholder-base-400"
              />
              <MapPin size={16} className="absolute left-3 top-2.5 text-base-400" />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-base-400 mb-1.5 block">Data Source</label>
            <select
              value={source}
              onChange={e => setSource(e.target.value)}
              className="w-full bg-base-950 border border-base-700 rounded-lg px-3 py-2 text-sm text-base-100 focus:border-brand-500 focus:outline-none appearance-none"
            >
              <option value="google-maps">Google Maps</option>
              <option value="justdial">Justdial</option>
              <option value="sulekha">Sulekha</option>
              <option value="openstreetmap">OpenStreetMap (no login)</option>
            </select>
          </div>

          {source === 'google-maps' && (
            <div>
              <label htmlFor="phone-country" className="text-xs font-semibold text-base-400 mb-1.5 block">Phone country</label>
              <select id="phone-country" value={phoneCountry} disabled={isScraping}
                onChange={event => setPhoneCountry(event.target.value)}
                className="w-full bg-base-950 border border-base-700 rounded-lg px-3 py-2 text-sm text-base-100 focus:border-brand-500 focus:outline-none">
                <option value="">Keep Maps format</option>
                {countries.map(({ code, label }) => <option key={code} value={code}>{label}</option>)}
              </select>
              <p className="mt-1 text-xs text-base-400">Choose the listing’s country to convert local numbers to international format.</p>
            </div>
          )}

          <div>
            <label className="text-xs font-semibold text-base-400 mb-1.5 block">Max Results</label>
            <input
              type="number"
              min={1}
              max={1000}
              value={Number.isNaN(maxResults) ? '' : maxResults}
              onChange={e => setMaxResults(parseInt(e.target.value))}
              className="w-full bg-base-950 border border-base-700 rounded-lg px-3 py-2 text-sm text-base-100 focus:border-brand-500 focus:outline-none"
            />
          </div>

          {source === 'openstreetmap' ? (
            <div className="text-xs text-base-400">
              <p>Categories include restaurant, cafe, pharmacy, dentist, supermarket, salon, car repair, hotel, and gym. Major Indian cities and coordinates search within 3 km of the center.</p>
              <label className="mt-2 flex items-center gap-2">
                <input type="checkbox" checked={emailOnly} onChange={e => setEmailOnly(e.target.checked)} />
                Only listings with a published email
              </label>
              <p className="mt-2">© OpenStreetMap contributors · ODbL · openstreetmap.org/copyright</p>
            </div>
          ) : (<div>
            <label className="text-xs font-semibold text-base-400 mb-1.5 block">Proxy (Optional IP:Port)</label>
            <div className="relative">
              <input
                type="text"
                placeholder="http://127.0.0.1:8080"
                value={proxy}
                onChange={e => setProxy(e.target.value)}
                className="w-full bg-base-950 border border-base-700 rounded-lg pl-9 pr-3 py-2 text-sm text-base-100 focus:border-brand-500 focus:outline-none placeholder-base-400"
              />
              <Globe size={16} className="absolute left-3 top-2.5 text-base-400" />
            </div>
          </div>)}

          <div className="flex items-center gap-2 mt-2">
            <input 
              type="checkbox" 
              id="autoSave" 
              checked={autoSave} 
              onChange={e => setAutoSave(e.target.checked)} 
              className="rounded border-base-600 bg-base-950 cursor-pointer" 
            />
            <label htmlFor="autoSave" className="text-xs font-medium text-base-300 select-none cursor-pointer">
              Auto-save leads to Manager
            </label>
          </div>

          <div className="mt-auto bg-base-950 p-4 rounded-lg border border-base-700">
            <h3 className="text-xs font-semibold text-base-200 flex items-center gap-2 mb-2">
              <Activity size={14} className="text-brand-500" /> Status
            </h3>
            <p className="text-sm text-base-400">
              {starting ? 'Starting…' : run ? statusMessage[run.status] : 'Ready to scrape.'}
              {(errorMsg || run?.error) && <span className="block text-red-500">{errorMsg || run?.error}</span>}
              {run?.saved && <span className="block">{saveMessage(run.saved)}</span>}
            </p>
          </div>
        </div>

        {/* Results View */}
        <div className="col-span-3 bg-white rounded-xl border border-base-700 shadow-sm flex flex-col overflow-hidden">
          <div className="border-b border-base-700 p-4 flex items-center justify-between bg-base-950/50">
            <h2 className="text-sm font-semibold text-base-100 flex items-center gap-2">
              <Database size={16} /> Extracted Leads ({leads.length})
            </h2>
            <div className="flex gap-3">
              <button 
                onClick={saveToManager}
                disabled={leads.length === 0 || isSaving || isScraping}
                className={`transition-colors flex items-center gap-1.5 text-sm font-medium px-3 py-1.5 rounded-lg border ${saveSummary ? 'bg-green-50 text-green-600 border-green-200' : 'bg-white text-base-200 border-base-700 hover:bg-base-950 disabled:opacity-50'}`}
              >
                <Database size={14} /> {isSaving ? 'Saving...' : saveSummary ? saveSummary : 'Save to Lead Manager'}
              </button>
              <button 
                onClick={() => downloadLeadCsv(leads, 'scraped_leads')}
                disabled={leads.length === 0}
                className="text-brand-600 hover:text-brand-500 disabled:opacity-50 transition-colors flex items-center gap-1.5 text-sm font-medium px-3 py-1.5"
              >
                <Download size={14} /> Export CSV
              </button>
            </div>
          </div>
          
          <div className="flex-1 overflow-auto p-4">
            {leads.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-base-400">
                <Search size={48} className="opacity-20 mb-4" />
                <p>No leads scraped yet.</p>
                <p className="text-xs mt-1">Configure search options and click start.</p>
              </div>
            ) : (
              <table className="w-full text-left text-sm text-base-200">
                <thead className="text-xs text-base-400 uppercase bg-base-950">
                  <tr>
                    <th className="px-4 py-3 rounded-tl-lg rounded-bl-lg">Business Name</th>
                    <th className="px-4 py-3">Phone</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Website</th>
                    <th className="px-4 py-3">City</th>
                  </tr>
                </thead>
                <tbody>
                  {leads.map((lead) => (
                    <tr key={lead.id} className="border-b border-base-700 hover:bg-base-950 transition-colors">
                      <td className="px-4 py-3 font-medium text-base-100">{lead.business}</td>
                      <td className="px-4 py-3 font-mono text-brand-600">{lead.phone || 'Not listed'}</td>
                      <td className="px-4 py-3 text-base-300">{lead.email || 'Not listed'}</td>
                      <td className="max-w-48 truncate px-4 py-3 text-base-300" title={lead.website}>{lead.website || 'Not listed'}</td>
                      <td className="px-4 py-3 text-base-300">{lead.city}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
