import { useEffect, useState } from 'react'
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom'
import TitleBar from './components/TitleBar'
import Sidebar from './components/Sidebar'
import LockScreen from './pages/LockScreen'
import Dashboard from './pages/Dashboard'
import ChatWindow from './pages/ChatWindow'
import Chatbot from './pages/Chatbot'
import Contacts from './pages/Contacts'
import Accounts from './pages/Accounts'
import Settings from './pages/Settings'

// New Modules
import McpClient from './pages/McpClient'
import LeadScraper from './pages/LeadScraper'
import LeadsManager from './pages/LeadsManager'
import CampaignBuilder from './pages/CampaignBuilder'

export default function App() {
  const [locked, setLocked] = useState(false)
  const [lockChecked, setLockChecked] = useState(false)
  const [startupError, setStartupError] = useState('')

  useEffect(() => {
    const api = window.wasender
    if (!api) { setLockChecked(true); return }
    Promise.all([api.lock.isLockEnabled(), api.lock.isLocked()]).then(([enabled, isLocked]) => {
      setLocked(enabled && isLocked)
      setLockChecked(true)
    }).catch(() => setStartupError('WASender could not check the app lock.'))
  }, [])

  if (!lockChecked) {
    return (
      <div className="flex h-full items-center justify-center bg-base-950">
        {startupError ? (
          <div role="alert" className="space-y-3 text-center">
            <p>{startupError}</p>
            <button type="button" className="btn-primary" onClick={() => window.location.reload()}>Retry</button>
          </div>
        ) : <div className="w-8 h-8 rounded-full border-2 border-brand-600 border-t-transparent animate-spin" />}
      </div>
    )
  }

  if (locked) {
    return <LockScreen onUnlock={() => setLocked(false)} />
  }

  return (
    <HashRouter>
      <div className="flex flex-col h-full bg-base-950 overflow-hidden">
        <TitleBar onLock={() => setLocked(true)} />
        <div className="flex flex-1 overflow-hidden">
          <Sidebar />
          <main className="flex-1 overflow-hidden">
            <Routes>
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/chat" element={<ChatWindow />} />
              <Route path="/bulk" element={<Navigate to="/campaigns" replace />} />
              <Route path="/chatbot" element={<Chatbot />} />
              <Route path="/contacts" element={<Contacts />} />
              <Route path="/accounts" element={<Accounts />} />
              <Route path="/settings" element={<Settings />} />
              
              <Route path="/mcp" element={<McpClient />} />
              <Route path="/scraper" element={<LeadScraper />} />
              <Route path="/leads" element={<LeadsManager />} />
              <Route path="/campaigns" element={<CampaignBuilder />} />
            </Routes>
          </main>
        </div>
      </div>
    </HashRouter>
  )
}
