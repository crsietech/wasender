import { NavLink } from 'react-router-dom'
import {
  LayoutDashboard,
  MessageSquare,
  Bot,
  Users,
  MessageCircleMore,
  Settings,
  Server,
  ScanSearch,
  Database,
  Rocket
} from 'lucide-react'

const navItems = [
  { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
  { to: '/chat',      icon: MessageSquare,   label: 'Chats' },
  { to: '/chatbot',   icon: Bot,             label: 'Chatbot' },
  { to: '/contacts',  icon: Users,           label: 'Contacts' },
  { to: '/accounts',  icon: MessageCircleMore, label: 'Accounts' },
  { to: '/scraper',   icon: ScanSearch,      label: 'Scraper' },
  { to: '/leads',     icon: Database,        label: 'Leads' },
  { to: '/campaigns', icon: Rocket,          label: 'Campaigns' },
  { to: '/mcp',       icon: Server,          label: 'MCP Client' },
]

export default function Sidebar() {
  return (
    <nav className="flex flex-col w-16 bg-white border-r border-base-700 items-center py-3 gap-1 flex-shrink-0 shadow-sm">
      {navItems.map(({ to, icon: Icon, label }) => (
        <NavLink
          key={to}
          to={to}
          title={label}
          className={({ isActive }) =>
            `group relative flex flex-col items-center justify-center w-10 h-10 rounded-xl transition-all
              ${isActive
                ? 'bg-brand-50 text-brand-600 shadow-sm'
                : 'text-base-400 hover:text-base-200 hover:bg-base-950'
              }`
          }
        >
          {({ isActive }) => (
            <>
              {isActive && (
                <span className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-5 bg-brand-500 rounded-r-full" />
              )}
              <Icon size={18} strokeWidth={isActive ? 2.5 : 1.8} />
              {/* Tooltip */}
              <span className="absolute left-14 bg-base-200 text-white text-xs px-2 py-1 rounded-md whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none border border-base-700 z-50 shadow-lg">
                {label}
              </span>
            </>
          )}
        </NavLink>
      ))}

      {/* Settings pinned to bottom */}
      <div className="flex-1" />
      <NavLink
        to="/settings"
        title="Settings"
        className={({ isActive }) =>
          `group relative flex items-center justify-center w-10 h-10 rounded-xl transition-all
            ${isActive ? 'bg-brand-50 text-brand-600 shadow-sm' : 'text-base-400 hover:text-base-200 hover:bg-base-950'}`
        }
      >
        <Settings size={18} strokeWidth={1.8} />
        <span className="absolute left-14 bg-base-200 text-white text-xs px-2 py-1 rounded-md whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none border border-base-700 z-50 shadow-lg">
          Settings
        </span>
      </NavLink>
    </nav>
  )
}
