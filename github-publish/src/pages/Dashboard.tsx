import { useEffect, useState } from 'react'
import { Smartphone, MessageSquare, Users, Megaphone, Bot, Wifi, WifiOff, TrendingUp } from 'lucide-react'
import { Link } from 'react-router-dom'

interface Stats {
  totalContacts: number
  activeCampaigns: number
  activeFlows: number
}

export default function Dashboard() {
  const [accounts, setAccounts] = useState<Account[]>([])
  const [error, setError] = useState('')
  const [stats, setStats] = useState<Stats>({
    totalContacts: 0, activeCampaigns: 0, activeFlows: 0
  })

  useEffect(() => {
    const api = window.wasender
    if (!api) return

    Promise.all([
      api.accounts.list(),
      api.contacts.count(),
      api.bulk.getCampaigns(),
      api.flows.list(),
    ]).then(([accs, contacts, campaigns, flows]) => {
      setAccounts(accs)
      setStats({
        totalContacts: contacts,
        activeCampaigns: campaigns.filter((c: Campaign) => c.status === 'running').length,
        activeFlows: flows.filter((f: Flow) => f.is_active).length,
      })
    }).catch(failure => setError(failure.message))

    const unsub = api.accounts.onStatusChange((payload) => {
      setAccounts(prev => prev.map(a => a.id === payload.id ? { ...a, status: payload.status } : a))

    })
    return unsub
  }, [])

  const statCards = [
    { label: 'Accounts',     value: accounts.length, sub: `${accounts.filter(account => account.status === 'connected').length} connected`, icon: Smartphone, color: 'text-brand-600',  bg: 'bg-brand-50  border-brand-100',  link: '/accounts' },
    { label: 'Contacts',     value: stats.totalContacts,    sub: 'in CRM',        icon: Users,     color: 'text-blue-600',  bg: 'bg-blue-50   border-blue-100',  link: '/contacts' },
    { label: 'Campaigns',    value: stats.activeCampaigns,  sub: 'running now',   icon: Megaphone, color: 'text-amber-600', bg: 'bg-amber-50  border-amber-100', link: '/campaigns' },
    { label: 'Active Flows', value: stats.activeFlows,      sub: 'chatbot flows', icon: Bot,       color: 'text-purple-600',bg: 'bg-purple-50 border-purple-100',link: '/chatbot' },
  ]

  return (
    <div className="h-full overflow-y-auto p-6 space-y-5 bg-base-950">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-base-100">Dashboard</h1>
        <p className="text-base-400 text-sm mt-0.5">Overview of your WASender workspace</p>
      </div>

      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {/* Stats grid */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        {statCards.map(s => (
          <Link key={s.label} to={s.link}
            className={`bg-white border ${s.bg} rounded-xl p-4 hover:shadow-md transition-all group`}>
            <div className="flex items-start justify-between">
              <div>
                <p className="text-base-400 text-xs font-semibold uppercase tracking-wider">{s.label}</p>
                <p className={`text-3xl font-bold mt-1 ${s.color}`}>{s.value}</p>
                <p className="text-base-500 text-xs mt-0.5">{s.sub}</p>
              </div>
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center border ${s.bg}`}>
                <s.icon size={20} className={s.color} />
              </div>
            </div>
          </Link>
        ))}
      </div>

      {/* Accounts status */}
      <div className="card p-4">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <TrendingUp size={16} className="text-brand-500" />
            <h2 className="text-base font-semibold text-base-100">WhatsApp Accounts</h2>
          </div>
          <Link to="/accounts" className="text-brand-600 text-sm hover:text-brand-500 transition-colors font-medium">Manage →</Link>
        </div>
        {accounts.length === 0 ? (
          <div className="flex flex-col items-center py-8 text-base-500 bg-base-950 rounded-lg">
            <Smartphone size={32} className="mb-2 opacity-40" />
            <p className="text-sm font-medium">No accounts added yet.</p>
            <Link to="/accounts" className="btn-primary mt-3 text-xs">Add Account</Link>
          </div>
        ) : (
          <div className="space-y-2">
            {accounts.map(acc => (
              <div key={acc.id} className="flex items-center gap-3 p-3 rounded-xl bg-base-950 border border-base-700 hover:border-base-600 transition-colors">
                <div className="w-9 h-9 rounded-full bg-gradient-to-br from-brand-500 to-brand-700 flex items-center justify-center text-sm font-bold text-white flex-shrink-0">
                  {acc.name[0]?.toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-base-100 text-sm font-semibold truncate">{acc.name}</p>
                  <p className="text-base-400 text-xs">{acc.phone || 'Not linked'}</p>
                </div>
                <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold
                  ${acc.status === 'connected' ? 'bg-green-50 text-brand-700 border border-green-200'
                  : acc.status === 'qr' || acc.status === 'connecting' ? 'bg-blue-50 text-blue-700 border border-blue-200'
                  : 'bg-base-950 text-base-400 border border-base-700'}`}
                >
                  {acc.status === 'connected' ? <Wifi size={11} /> : <WifiOff size={11} />}
                  {acc.status}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Quick actions */}
      <div className="card p-4">
        <h2 className="text-base font-semibold text-base-100 mb-3">Quick Actions</h2>
        <div className="flex flex-wrap gap-3">
          <Link to="/chat"     className="btn-secondary text-xs"><MessageSquare size={14} />Open Chats</Link>
          <Link to="/campaigns" className="btn-secondary text-xs"><Megaphone size={14} />New Campaign</Link>
          <Link to="/chatbot"  className="btn-secondary text-xs"><Bot size={14} />Build Flow</Link>
          <Link to="/contacts" className="btn-secondary text-xs"><Users size={14} />Manage Contacts</Link>
        </div>
      </div>
    </div>
  )
}
