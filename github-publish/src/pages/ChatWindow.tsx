import { useEffect, useLayoutEffect, useState, useRef, useCallback } from 'react'
import { normalizeCampaignPhone } from '../../electron/services/campaign-recipients'
import {
  Send, Search, MessageSquare, Plus, X, Phone,
  Image, Video, Mic, FileText, Smile, MapPin, User, Music, PhoneCall,
  ChevronDown, Trash2, RefreshCw,
} from 'lucide-react'

// ─── Helpers ────────────────────────────────────────────────────────────────

function formatTime(ts: number) {
  if (!ts) return ''
  const d = new Date(ts)
  const now = new Date()
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  }
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' })
}

function getInitials(name: string): string {
  return name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)
}

function formatJid(jid: string): string {
  if (!jid) return ''
  const id = jid.split('@')[0]
  if (jid.includes('@lid')) return 'WhatsApp User'
  if (jid.includes('@g.us')) return 'WhatsApp Group'
  if (/^\d+$/.test(id)) return '+' + id
  return id
}

function phoneToJid(raw: string): string {
  const digits = raw.replace(/\D/g, '')
  return `${digits}@s.whatsapp.net`
}

// ─── Local Storage: manually-added chats per account ────────────────────────

const STORAGE_KEY = 'wasender:manual_chats_v2'

const HIDDEN_CHATS_KEY = 'wasender:hidden_chats'

function hiddenChats(account: string) {
  try {
    const stored = JSON.parse(localStorage.getItem(HIDDEN_CHATS_KEY) || '{}')
    return new Set<string>(Array.isArray(stored[account]) ? stored[account] : [])
  } catch {
    return new Set<string>()
  }
}

function setChatHidden(account: string, jid: string, hidden: boolean) {
  const ids = hiddenChats(account)
  if (hidden) ids.add(jid)
  else ids.delete(jid)
  try {
    const stored = JSON.parse(localStorage.getItem(HIDDEN_CHATS_KEY) || '{}')
    localStorage.setItem(HIDDEN_CHATS_KEY, JSON.stringify({ ...stored, [account]: [...ids] }))
  } catch {
    localStorage.setItem(HIDDEN_CHATS_KEY, JSON.stringify({ [account]: [...ids] }))
  }
}

function readStore(): Record<string, Chat[]> {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') } catch { return {} }
}
function writeStore(data: Record<string, Chat[]>) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
}

// ─── Sub-components ──────────────────────────────────────────────────────────

function AvatarCircle({ name, size = 9 }: { name: string; size?: number }) {
  const colors = [
    'from-brand-500 to-brand-700', 'from-blue-500 to-blue-700',
    'from-purple-500 to-purple-700', 'from-pink-500 to-pink-700',
    'from-orange-500 to-orange-700',
  ]
  const color = colors[name.charCodeAt(0) % colors.length]
  return (
    <div className={`w-${size} h-${size} rounded-full bg-gradient-to-br ${color} flex items-center justify-center text-white font-bold text-xs flex-shrink-0`}>
      {getInitials(name || '?')}
    </div>
  )
}

function MediaBadge({ type, fromMe }: { type: string; fromMe: boolean }) {
  const dim = fromMe ? 'text-white/70' : 'text-base-400'
  const items: Record<string, { label: string; Icon: React.ElementType }> = {
    imageMessage:               { label: 'Image',        Icon: Image },
    videoMessage:               { label: 'Video',        Icon: Video },
    audioMessage:               { label: 'Voice Note',   Icon: Mic },
    pttMessage:                 { label: 'Voice Note',   Icon: Mic },
    documentMessage:            { label: 'Document',     Icon: FileText },
    documentWithCaptionMessage: { label: 'Document',     Icon: FileText },
    stickerMessage:             { label: 'Sticker',      Icon: Smile },
    locationMessage:            { label: 'Location',     Icon: MapPin },
    liveLocationMessage:        { label: 'Live Location',Icon: MapPin },
    contactMessage:             { label: 'Contact',      Icon: User },
    contactsArrayMessage:       { label: 'Contacts',     Icon: User },
    audioMessageCadence:        { label: 'Audio',        Icon: Music },
    call:                       { label: 'Call',         Icon: PhoneCall },
    reactionMessage:            { label: 'Reaction',     Icon: Smile },
    pollCreationMessage:        { label: 'Poll',         Icon: FileText },
    viewOnceMessage:            { label: 'View Once',    Icon: Image },
    viewOnceMessageV2:          { label: 'View Once',    Icon: Image },
  }
  const found = items[type]
  if (!found) return <span className={`italic ${dim}`}>[{type || 'media'}]</span>
  const { label, Icon } = found
  return (
    <span className={`inline-flex items-center gap-1 ${dim}`}>
      <Icon size={13} />
      <span className="italic text-sm">{label}</span>
    </span>
  )
}

/**
 * Renders the "replied to" context block shown above the message body.
 * Matches WhatsApp's native reply bubble style.
 */
function QuotedBubble({ quoted, fromMe }: {
  quoted: { id: string; body: string; type: string; sender: string };
  fromMe: boolean
}) {
  const senderDigits = quoted.sender?.split('@')[0] ?? ''
  const senderLabel  = /^\d+$/.test(senderDigits) ? '+' + senderDigits : senderDigits || 'Unknown'
  const isMedia      = !quoted.body && quoted.type !== 'text' && quoted.type !== 'conversation' && quoted.type !== 'extendedTextMessage'
  const previewText  = quoted.body || (isMedia ? `📎 ${quoted.type.replace('Message', '')}` : 'Message')

  const base = fromMe
    ? 'bg-white/20 border-l-white/70 text-white'
    : 'bg-base-950 border-l-brand-500 text-base-300'

  return (
    <div className={`rounded-lg border-l-4 px-3 py-1.5 mb-2 ${base} text-xs max-w-full overflow-hidden`}>
      <p className={`font-semibold text-[11px] mb-0.5 truncate ${fromMe ? 'text-white/80' : 'text-brand-600'}`}>
        {senderLabel}
      </p>
      <p className="truncate opacity-80">{previewText}</p>
    </div>
  )
}

const SKIP_DISPLAY_TYPES = new Set([
  'protocolMessage', 'senderKeyDistributionMessage', 'messageContextInfo',
  'appStateSyncKeyShare', 'appStateFatalExceptionNotification', 'appStateSnapshotProgressed',
])

// ─── Main Component ───────────────────────────────────────────────────────────

export default function ChatWindow() {
  const [accounts, setAccounts]               = useState<Account[]>([])
  const [selectedAccount, setSelectedAccount] = useState<string | null>(null)
  const [chats, setChats]                     = useState<Chat[]>([])
  const [contacts, setContacts] = useState<Contact[]>([])
  const [listMode, setListMode] = useState<'chats' | 'contacts'>('chats')
  const [selectedChat, setSelectedChat]       = useState<Chat | null>(null)
  const [messages, setMessages]               = useState<Message[]>([])
  const [search, setSearch]                   = useState('')
  const [input, setInput]                     = useState('')
  const [sending, setSending]                 = useState(false)
  const [showAccountPicker, setShowAccountPicker] = useState(false)
  const [showAttachments, setShowAttachments]     = useState(false)
  const [showNewChat, setShowNewChat]             = useState(false)
  const [newNumber, setNewNumber]                 = useState('')
  const [sendError, setSendError] = useState('')
  const [newNumberError, setNewNumberError]       = useState('')

  // "New reply" banner shown when a customer replies
  const [newReplyBanner, setNewReplyBanner]     = useState(false)
  const [refreshing, setRefreshing]             = useState(false)

  const selectedAccountRef = useRef(selectedAccount)
  const selectedChatRef    = useRef(selectedChat)
  const messagesRef        = useRef(messages)
  const messageListRef    = useRef<HTMLDivElement>(null)
  const followLatest     = useRef(true)
  const newNumberRef       = useRef<HTMLInputElement>(null)
  const pollTimer          = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => { selectedAccountRef.current = selectedAccount }, [selectedAccount])
  useEffect(() => { selectedChatRef.current = selectedChat },       [selectedChat])
  useEffect(() => { messagesRef.current = messages },               [messages])
  useLayoutEffect(() => {
    if (followLatest.current && messageListRef.current) {
      messageListRef.current.scrollTop = messageListRef.current.scrollHeight
    }
  }, [messages])
  useEffect(() => { if (showNewChat) setTimeout(() => newNumberRef.current?.focus(), 50) }, [showNewChat])

  // ── Auto-poll: re-fetch messages every 3s for the open chat ─────────────────
  // Uses a MERGE strategy: DB messages + any real-time messages from state that
  // haven't been persisted yet. This prevents incoming messages from disappearing
  // if they arrive between two poll cycles or the DB write is slightly delayed.
  const pollMessages = useCallback(async (force = false) => {
    const account = selectedAccountRef.current
    const chat    = selectedChatRef.current
    if (!account || !chat) return
    try {
      const fresh: Message[] = await window.wasender.messages.getMessages(account, chat.jid, 100)
      if (account !== selectedAccountRef.current || chat.jid !== selectedChatRef.current?.jid) return
      const filtered = fresh.filter(m => !SKIP_DISPLAY_TYPES.has(m.message_type))
      const prev = messagesRef.current
      const dbIds = new Set(filtered.map(m => m.id))
      const existingIds = new Set(prev.map(m => m.id))
      const newRows = filtered.filter(m => !existingIds.has(m.id))
      if (!force && !newRows.length) return
      const realtimeOnly = prev.filter(m => !dbIds.has(m.id))
      const merged = [...filtered, ...realtimeOnly].sort((a, b) => a.timestamp - b.timestamp)
      if (!force && !followLatest.current && newRows.some(m => !m.from_me)) setNewReplyBanner(true)
      messagesRef.current = merged
      setMessages(merged)
    } catch (e) {
      console.error('[poll] getMessages failed:', e)
    }
  }, [])

  // Start/stop polling when the selected chat changes (3-second interval)
  useEffect(() => {
    if (pollTimer.current) clearInterval(pollTimer.current)
    if (selectedChat && selectedAccount) {
      pollTimer.current = setInterval(pollMessages, 3000)
    }
    return () => { if (pollTimer.current) clearInterval(pollTimer.current) }
  }, [selectedChat, selectedAccount, pollMessages])


  // Dismiss banner when user scrolls to bottom manually
  const handleScrollMessages = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 60
    followLatest.current = atBottom
    if (atBottom) setNewReplyBanner(false)
  }

  // ── Boot: load accounts, restore manual chats, subscribe to new messages ──
  useEffect(() => {
    const api = window.wasender
    if (!api) return

    api.accounts.list().then((accs: Account[]) => {
      setAccounts(accs)
      const connected = accs.find((a: Account) => a.status === 'connected')
      if (connected) {
        setSelectedAccount(connected.id)
      }
    }).catch(error => setSendError(error.message))

    // Update the open conversation and the account’s chat list.
    const unsub = api.messages.onNewMessage((p: any) => {
      if (SKIP_DISPLAY_TYPES.has(p.message?.type || p.message?.message_type || '')) return
      const currentAccount = selectedAccountRef.current
      const currentChat    = selectedChatRef.current
      const msg            = p.message

      // Add to the open conversation immediately (real-time, before DB poll)
      if (p.accountId === currentAccount && msg.jid === currentChat?.jid) {
        if (!messagesRef.current.some(m => m.id === msg.id)) {
          if (!msg.from_me && !followLatest.current) setNewReplyBanner(true)
          if (!msg.from_me && followLatest.current) void api.messages.markRead(p.accountId, msg.jid).catch(console.error)
          const next = [...messagesRef.current, msg]
          messagesRef.current = next
          setMessages(next)
        }
        // Also trigger an immediate DB poll so the quoted context + persistent
        // version is fetched quickly (the DB write may lag 100-200ms behind the event)
        setTimeout(() => pollMessages(), 500)
      }

      // Update the chat preview and unread badge.
      if (p.accountId === currentAccount) {
        setChats(prev => {
          const idx = prev.findIndex(c => c.jid === msg.jid)
          if (idx === -1) {
            if (!msg.from_me) setChatHidden(currentAccount!, msg.jid, false)
            else if (hiddenChats(currentAccount!).has(msg.jid)) return prev
            return [{
              jid: msg.jid, account_id: currentAccount!, name: msg.push_name || '', display_name: msg.push_name || formatJid(msg.jid),
              last_message_body: msg.body || '', last_message_ts: msg.timestamp,
              unread_count: msg.from_me ? 0 : 1, is_group: msg.jid.endsWith('@g.us') ? 1 : 0,
              pinned: 0, archived: 0,
            }, ...prev]
          }
          const isOpen     = msg.jid === currentChat?.jid
          const prevUnread = prev[idx].unread_count || 0
          const updated    = {
            ...prev[idx],
            display_name: !msg.from_me && msg.push_name ? msg.push_name : prev[idx].display_name,
            last_message_body: msg.timestamp >= prev[idx].last_message_ts ? msg.body || '' : prev[idx].last_message_body,
            last_message_ts:   Math.max(prev[idx].last_message_ts, msg.timestamp),
            unread_count: isOpen || msg.from_me ? 0 : prevUnread + 1,
          }
          const next  = [...prev]
          if (idx >= 0) next.splice(idx, 1)
          next.push(updated)
          next.sort((a, b) => b.last_message_ts - a.last_message_ts)
          const store = readStore()
          store[currentAccount!] = next
          writeStore(store)
          return next
        })
      }
    })
    const unsubscribeAccount = api.accounts.onStatusChange(payload => {
      setAccounts(previous => previous.map(account => account.id === payload.id ? { ...account, status: payload.status } : account))
    })
    return () => { unsub(); unsubscribeAccount() }

  }, [])

  const refreshChats = useCallback(async (account: string) => {
    try {
      const rows = await window.wasender.messages.getChats(account)
      if (selectedAccountRef.current !== account) return
      const hidden = hiddenChats(account)
      const merged = new Map((readStore()[account] || []).map(chat => [chat.jid, chat]))
      rows.forEach(chat => merged.set(chat.jid, chat))
      setChats([...merged.values()].filter(chat => !hidden.has(chat.jid)).sort((a, b) => b.last_message_ts - a.last_message_ts))
    } catch (error) {
      if (selectedAccountRef.current === account) setSendError(error instanceof Error ? error.message : String(error))
    }
  }, [])

  useEffect(() => {
    if (selectedAccount) void refreshChats(selectedAccount)
  }, [selectedAccount, refreshChats])

  useEffect(() => window.wasender.messages.onChatUpdate(({ accountId, jid, previousJid, history }) => {
    if (accountId !== selectedAccountRef.current || (!previousJid && !history)) return
    if (previousJid && jid) {
      const store = readStore()
      store[accountId] = (store[accountId] || []).filter(chat => chat.jid !== previousJid)
      writeStore(store)
      setChats(previous => previous.filter(chat => chat.jid !== previousJid))
      setChatHidden(accountId, jid, false)
      const current = selectedChatRef.current
      if (current?.jid === previousJid) {
        const updated = { ...current, jid, name: formatJid(jid), display_name: formatJid(jid) }
        selectedChatRef.current = updated
        setSelectedChat(updated)
      }
    }
    void refreshChats(accountId)
    if (selectedChatRef.current) void pollMessages(true)
  }), [refreshChats, pollMessages])

  const loadContacts = async () => {
    try {
      setContacts(await window.wasender.contacts.list())
    } catch (error) {
      setSendError(error instanceof Error ? error.message : String(error))
    }
  }

  useEffect(() => { void loadContacts() }, [])

  // ── Persist chats whenever the list or selected account changes ─────────────
  const persistChats = (accountId: string, list: Chat[]) => {
    const store = readStore()
    store[accountId] = list
    writeStore(store)
  }

  // ── Select account ──────────────────────────────────────────────────────────
  const switchAccount = (acc: Account) => {
    selectedAccountRef.current = acc.id
    selectedChatRef.current = null
    messagesRef.current = []
    followLatest.current = true
    setNewReplyBanner(false)
    setSelectedAccount(acc.id)
    setSelectedChat(null)
    setMessages([])
    setChats(readStore()[acc.id] || [])
    setShowAccountPicker(false)
  }

  // ── Open a chat by clicking it in the list ──────────────────────────────────
  const selectChat = async (chat: Chat) => {
    messagesRef.current = []
    followLatest.current = true
    setSelectedChat(chat)
    setMessages([])
    setNewReplyBanner(false)
    if (selectedAccount) {
      window.wasender.messages.markRead(selectedAccount, chat.jid).catch(() => {})
    }
    // Clear unread badge locally
    setChats(prev => {
      const next = prev.map(c => c.jid === chat.jid ? { ...c, unread_count: 0 } : c)
      persistChats(selectedAccount!, next)
      return next
    })
    // Load messages via the poll function (force=true) so quoted fields are always attached
    // We need to temporarily update the ref since state hasn't settled yet
    selectedAccountRef.current = selectedAccount
    selectedChatRef.current = chat
    await pollMessages(true)
  }


  // ── Send a message ──────────────────────────────────────────────────────────
  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!input.trim() || !selectedChat || !selectedAccount || sending) return
    setSending(true)
    setSendError('')
    try {
      const text = input.trim()
      const sent = await window.wasender.messages.send(selectedAccount, selectedChat.jid, text)
      const ts = sent.timestamp
      const optimistic: Message = {
        id: sent.id, account_id: selectedAccount, jid: selectedChat.jid,
        from_me: 1, sender_jid: '', push_name: '', message_type: 'text',
        body: text, timestamp: ts, status: 'sent',
      }
      setMessages(prev => prev.some(message => message.id === sent.id) ? prev : [...prev, optimistic])
      setChats(prev => {
        const idx = prev.findIndex(c => c.jid === selectedChat.jid)
        const updated = { ...(prev[idx] ?? selectedChat), last_message_body: text, last_message_ts: ts }
        const next = [...prev]
        if (idx >= 0) next.splice(idx, 1)
        next.unshift(updated)
        persistChats(selectedAccount!, next)
        return next
      })
      setInput('')
    } catch (error) {
      setSendError(error instanceof Error ? error.message : String(error))
    } finally {
      setSending(false)
    }
  }

  // ── Open / add a new chat by phone number ───────────────────────────────────
  const handleOpenByNumber = (e: React.FormEvent) => {
    e.preventDefault()
    setNewNumberError('')
    const digits = normalizeCampaignPhone(newNumber)
    if (!digits) {
      setNewNumberError('Please enter a valid phone number (with country code).')
      return
    }
    openNumber(digits, '+' + digits)
    setShowNewChat(false)
    setNewNumber('')
  }

  const openNumber = (digits: string, name: string) => {
    const jid = phoneToJid(digits)
    if (!selectedAccount) return
    setChatHidden(selectedAccount, jid, false)

    const existing = chats.find(chat => chat.jid === jid)
    if (existing) {
      void selectChat(existing)
    } else {
      const newChat: Chat = {
        jid, account_id: selectedAccount || '',
        display_name: name, name,
        unread_count: 0, last_message_body: '', last_message_ts: 0,
        is_group: 0, pinned: 0, archived: 0,
      }
      const next = [newChat, ...chats]
      persistChats(selectedAccount, next)
      setChats(next)
      void selectChat(newChat)
    }
  }

  // ── Remove a chat from the manual list ──────────────────────────────────────
  const removeChat = (jid: string) => {
    if (!selectedAccount) return
    setChatHidden(selectedAccount, jid, true)
    setChats(prev => {
      const next = prev.filter(c => c.jid !== jid)
      persistChats(selectedAccount!, next)
      return next
    })
    if (selectedChat?.jid === jid) {
      setSelectedChat(null)
      setMessages([])
    }
  }

  const cannedResponses = [
    { id: '1', title: 'Greeting',  body: 'Hi there! How can I help you today?' },
    { id: '2', title: 'Hold On',   body: 'Give me just a moment to check into that for you. I will be right back.' },
    { id: '3', title: 'Sign Off',  body: 'Thanks for reaching out! Let us know if you have any other questions.' },
  ]

  const contactNames = new Map(contacts.map(contact => [normalizeCampaignPhone(contact.phone), contact.name]))
  const chatName = (chat: Chat) => (chat.jid.endsWith('@s.whatsapp.net') && contactNames.get(chat.jid.split('@')[0])) || chat.display_name || chat.name || formatJid(chat.jid)
  const filteredChats = chats.filter(chat => `${chatName(chat)} ${chat.jid}`.toLowerCase().includes(search.trim().toLowerCase()))
  const visibleContacts = contacts.filter(contact => `${contact.name} ${contact.phone}`.toLowerCase().includes(search.trim().toLowerCase()))
  const currentChatLabel = chats.find(chat => chat.jid === selectedChat?.jid) ?? selectedChat
  const connectedAccounts = accounts.filter(a => a.status === 'connected')

  // ── Manual refresh: re-fetch current chat messages from DB ──────────────────
  const handleRefresh = async () => {
    if (refreshing) return
    setRefreshing(true)
    try {
      if (selectedAccount) await refreshChats(selectedAccount)
      await pollMessages(true)
    } finally {
      // Brief delay so the spinner is visible even if the fetch is fast
      setTimeout(() => setRefreshing(false), 600)
    }
  }

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <div className="h-full flex overflow-hidden relative">

      {/* ═══ Chat list panel ═══ */}
      <div className="w-72 flex-shrink-0 border-r border-base-700 flex flex-col bg-white">

        {/* Account selector */}
        <div className="p-3 border-b border-base-700 bg-white">
          <button
            onClick={() => setShowAccountPicker(v => !v)}
            className="w-full flex items-center gap-2 p-2 rounded-xl hover:bg-base-950 transition-colors"
          >
            {selectedAccount ? (
              <>
                <AvatarCircle name={accounts.find(a => a.id === selectedAccount)?.name || '?'} size={7} />
                <span className="text-sm text-base-100 flex-1 text-left truncate font-medium">
                  {accounts.find(a => a.id === selectedAccount)?.name}
                </span>
              </>
            ) : (
              <span className="text-sm text-base-400 flex-1 text-left">Select Account</span>
            )}
            <ChevronDown size={14} className="text-base-400" />
          </button>

          {showAccountPicker && (
            <div className="mt-1 bg-white rounded-xl border border-base-700 overflow-hidden shadow-lg">
              {connectedAccounts.map(acc => (
                <button key={acc.id} onClick={() => switchAccount(acc)}
                  className="w-full flex items-center gap-2 px-3 py-2.5 hover:bg-base-950 transition-colors text-left">
                  <div className="status-dot status-dot-connected" />
                  <span className="text-sm text-base-100 truncate font-medium">{acc.name}</span>
                </button>
              ))}
              {connectedAccounts.length === 0 && (
                <p className="text-base-400 text-xs px-3 py-3">No connected accounts</p>
              )}
            </div>
          )}
        </div>

        {/* Search + Refresh + New Chat button */}
        <div className="px-3 py-2 flex items-center gap-2 border-b border-base-700 bg-white">
          <div className="relative flex-1">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-base-400" />
            <input type="text" value={search} onChange={e => setSearch(e.target.value)}
              placeholder={listMode === 'contacts' ? 'Search contacts…' : 'Search chats…'} className="input pl-8 text-xs h-8 w-full" />
          </div>
          <button
            onClick={handleRefresh}
            disabled={!selectedAccount || refreshing}
            title="Refresh chats and messages"
            className="w-8 h-8 flex items-center justify-center rounded-lg bg-base-950 hover:bg-base-700 text-base-400 hover:text-base-200 transition-colors disabled:opacity-40 flex-shrink-0 border border-base-700"
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin text-brand-500' : ''} />
          </button>
          <button onClick={() => setShowNewChat(true)} disabled={!selectedAccount}
            title="New chat by number"
            className="w-8 h-8 flex items-center justify-center rounded-lg bg-brand-600 hover:bg-brand-500 text-white transition-colors disabled:opacity-40 flex-shrink-0 shadow-sm">
            <Plus size={14} />
          </button>
        </div>

        {/* Header label */}
        <div className="px-4 pt-3 pb-1 flex items-center justify-between">
          <div className="flex gap-1" aria-label="Inbox list">
            <button type="button" aria-pressed={listMode === 'chats'} onClick={() => setListMode('chats')} className="btn-secondary px-2 py-1 text-xs">Chats</button>
            <button type="button" aria-pressed={listMode === 'contacts'} onClick={() => { setListMode('contacts'); void loadContacts() }} className="btn-secondary px-2 py-1 text-xs">Contacts</button>
          </div>
        </div>

        {/* Chat list */}
        <div className="flex-1 overflow-y-auto bg-white">
          {listMode === 'contacts' ? (
            visibleContacts.length ? visibleContacts.map(contact => {
              const phone = normalizeCampaignPhone(contact.phone)
              return (
                <button key={contact.id} type="button" disabled={!selectedAccount || !phone}
                  onClick={() => { openNumber(phone, contact.name); setListMode('chats'); setSearch('') }}
                  className="flex w-full items-center gap-3 border-b border-base-700/50 px-3 py-3 text-left hover:bg-base-950 disabled:opacity-50">
                  <AvatarCircle name={contact.name} />
                  <span className="min-w-0"><span className="block truncate text-sm font-semibold">{contact.name}</span><span className="block text-xs text-base-400">{contact.phone}</span></span>
                </button>
              )
            }) : <p className="p-4 text-sm text-base-400">{search.trim() ? 'No matching contacts.' : 'No saved contacts yet.'}</p>
          ) : filteredChats.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-base-400 gap-3 px-4 text-center">
              <div className="w-14 h-14 rounded-2xl bg-base-950 border border-base-700 flex items-center justify-center">
                <MessageSquare size={24} className="opacity-30" />
              </div>
              <div>
                <p className="text-sm font-semibold text-base-300">No chats yet</p>
                <p className="text-xs text-base-400 mt-1 opacity-70">
                  Tap <span className="font-semibold text-brand-600">+</span> to start a conversation
                </p>
              </div>
              {selectedAccount && (
                <button onClick={() => setShowNewChat(true)}
                  className="mt-1 btn-primary text-xs">
                  <Plus size={12} /> New Chat
                </button>
              )}
            </div>
          ) : (
            filteredChats.map(chat => (
              <div key={chat.jid}
                className={`flex items-center gap-1 border-b border-base-700/50 pr-3 hover:bg-base-950 group
                  ${selectedChat?.jid === chat.jid ? 'bg-brand-50 border-l-2 border-l-brand-500' : ''}`}>
                <button className="flex min-w-0 flex-1 items-center gap-3 px-3 py-3 text-left" onClick={() => selectChat(chat)}>
                <AvatarCircle name={chatName(chat)} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-base-100 truncate max-w-[100px]">
                      {chatName(chat)}
                    </span>
                    <span className="text-[10px] text-base-400 flex-shrink-0">
                      {formatTime(chat.last_message_ts)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between mt-0.5">
                    <p className="text-xs text-base-400 truncate max-w-[110px]">
                      {chat.last_message_body || <span className="italic opacity-50">No messages yet</span>}
                    </p>
                    {chat.unread_count > 0 && (
                      <span className="w-4 h-4 rounded-full bg-brand-500 text-white text-[10px] flex items-center justify-center flex-shrink-0">
                        {chat.unread_count > 9 ? '9+' : chat.unread_count}
                      </span>
                    )}
                  </div>
                </div>
                </button>
                {/* Remove button — shows on hover */}
                <button
                  onClick={ev => { ev.stopPropagation(); removeChat(chat.jid) }}
                  title="Remove chat"
                  className="opacity-0 group-hover:opacity-100 transition-opacity w-6 h-6 rounded-md flex items-center justify-center text-base-400 hover:text-red-500 hover:bg-red-50 flex-shrink-0"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* ═══ Message panel ═══ */}
      {selectedChat ? (
        <div className="flex-1 flex flex-col overflow-hidden bg-base-950">
          {/* Chat header */}
          <div className="h-14 border-b border-base-700 flex items-center px-4 gap-3 bg-white flex-shrink-0 shadow-sm">
            <AvatarCircle name={chatName(currentChatLabel ?? selectedChat)} />
            <div className="flex-1">
              <p className="text-base-100 font-semibold text-sm">
                {chatName(currentChatLabel ?? selectedChat)}
              </p>
              {formatJid(selectedChat.jid) !== 'WhatsApp User' && formatJid(selectedChat.jid) !== chatName(currentChatLabel ?? selectedChat) && (
                <p className="text-base-400 text-xs">{formatJid(selectedChat.jid)}</p>
              )}
            </div>
            {/* Live polling indicator */}
            <div className="flex items-center gap-1.5 text-[10px] text-green-600 font-medium bg-green-50 border border-green-100 rounded-full px-2.5 py-1">
              <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
              Live
            </div>
          </div>

          {/* New reply banner */}
          {newReplyBanner && (
            <button type="button"
              onClick={() => { followLatest.current = true; if (messageListRef.current) messageListRef.current.scrollTop = messageListRef.current.scrollHeight; setNewReplyBanner(false) }}
              className="mx-4 mt-3 -mb-1 flex items-center justify-between gap-2 bg-brand-600 text-white text-xs font-semibold px-4 py-2 rounded-xl shadow-md cursor-pointer hover:bg-brand-500 transition-colors animate-fade-in"
            >
              <span>📩 New reply received</span>
              <span className="opacity-80">↓ Jump to reply</span>
            </button>
          )}

          {/* Messages */}
          <div ref={messageListRef} className="flex-1 overflow-y-auto p-4 space-y-3" onScroll={handleScrollMessages}>
            {messages.length === 0 && (
              <div className="flex flex-col items-center justify-center h-full text-base-400 gap-2 opacity-60">
                <MessageSquare size={32} className="opacity-30" />
                <p className="text-sm">No messages yet — send the first one!</p>
              </div>
            )}
            {messages.map(msg => (
              <div key={msg.id} className={`flex ${msg.from_me ? 'justify-end' : 'justify-start'}`}>
                {!msg.from_me && selectedChat.is_group === 1 && (
                  <AvatarCircle name={msg.push_name || msg.sender_jid || '?'} size={6} />
                )}
                <div className={`max-w-[75%] ${!msg.from_me && selectedChat.is_group ? 'ml-2' : ''}`}>
                  <div className={`px-3 py-2 rounded-2xl text-sm break-words shadow-sm
                    ${msg.from_me
                      ? 'bg-brand-600 text-white rounded-tr-sm'
                      : 'bg-white text-base-100 rounded-tl-sm border border-base-700'}`}>
                    {!msg.from_me && selectedChat.is_group === 1 && (
                      <p className="text-[11px] text-brand-600 mb-0.5 font-semibold">{msg.push_name || formatJid(msg.sender_jid || '')}</p>
                    )}
                    {/* Reply / quoted message preview */}
                    {msg.quoted && (
                      <QuotedBubble quoted={msg.quoted} fromMe={!!msg.from_me} />
                    )}
                    <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
                      <span className="leading-relaxed">
                        {msg.body ? msg.body : <MediaBadge type={msg.message_type} fromMe={!!msg.from_me} />}
                      </span>
                      <span className={`text-[10px] ml-auto pb-[1px] flex-shrink-0 ${msg.from_me ? 'text-white/70' : 'text-base-400'}`}>
                        {formatTime(msg.timestamp)}
                      </span>
                    </div>
                  </div>

                </div>
              </div>
            ))}
          </div>

          {/* Input */}
          {sendError && <p role="alert" className="bg-red-50 px-4 py-2 text-sm text-red-700">{sendError}</p>}
          <form onSubmit={sendMessage} className="flex items-end gap-2 p-3 border-t border-base-700 bg-white relative">
            <div className="relative">
              <button type="button" onClick={() => setShowAttachments(prev => !prev)}
                className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors flex-shrink-0 mb-0.5
                  ${showAttachments ? 'bg-brand-50 text-brand-600 border border-brand-200' : 'text-base-400 hover:text-base-600 hover:bg-base-950'}`}
                title="Canned Responses">
                <Plus size={18} className={`transition-transform duration-200 ${showAttachments ? 'rotate-45' : ''}`} />
              </button>
              {showAttachments && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setShowAttachments(false)} />
                  <div className="absolute bottom-12 left-0 w-64 bg-white border border-base-700/50 rounded-2xl shadow-xl p-2 z-20 animate-fade-in flex flex-col gap-1">
                    <p className="text-[10px] font-bold text-base-400 uppercase tracking-widest px-3 pt-2 pb-1">Canned Responses</p>
                    {cannedResponses.map(cr => (
                      <button key={cr.id} type="button"
                        onClick={() => { setInput(prev => `${prev}${prev ? '\n' : ''}${cr.body}`); setShowAttachments(false) }}
                        className="flex flex-col gap-0.5 w-full text-left px-3 py-2 hover:bg-brand-50 rounded-xl transition-colors group">
                        <span className="text-sm font-semibold text-base-100 group-hover:text-brand-600 transition-colors">{cr.title}</span>
                        <span className="text-[11px] text-base-400 truncate w-full opacity-80">{cr.body}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            <textarea value={input} onChange={e => setInput(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(e as any) } }}
              placeholder="Type a message..." rows={1}
              className="input flex-1 resize-none text-sm py-2 min-h-[38px] max-h-28"
              style={{ height: 'auto' }} />

            <button type="submit" disabled={!input.trim() || sending}
              className="w-9 h-9 rounded-full bg-brand-600 hover:bg-brand-500 disabled:opacity-40 flex items-center justify-center transition-colors flex-shrink-0 shadow-sm">
              {sending
                ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                : <Send size={15} className="text-white" />}
            </button>
          </form>
        </div>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center text-base-400 bg-base-950 gap-3">
          <div className="w-16 h-16 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center">
            <MessageSquare size={32} className="opacity-20" />
          </div>
          <p className="text-base font-semibold text-base-300">Select a chat to start messaging</p>
          <p className="text-sm text-base-400 opacity-60">Choose a conversation from the left panel</p>
          {selectedAccount && (
            <button onClick={() => setShowNewChat(true)} className="mt-2 btn-primary text-sm">
              <Plus size={15} /> New Chat by Number
            </button>
          )}
        </div>
      )}

      {/* ═══ "New Chat by Number" modal ═══ */}
      {showNewChat && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm"
          onClick={e => { if (e.target === e.currentTarget) setShowNewChat(false) }}>
          <div className="bg-white border border-base-700 rounded-2xl shadow-2xl w-80 p-5 animate-fade-in">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-brand-50 border border-brand-100 flex items-center justify-center">
                  <Phone size={15} className="text-brand-600" />
                </div>
                <h2 className="text-base-100 font-semibold text-sm">New Chat by Number</h2>
              </div>
              <button onClick={() => { setShowNewChat(false); setNewNumber(''); setNewNumberError('') }}
                className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-base-950 text-base-400 hover:text-base-200 transition-colors">
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleOpenByNumber} className="space-y-3">
              <div>
                <label className="text-xs text-base-400 font-medium mb-1.5 block">Phone Number (with country code)</label>
                <input ref={newNumberRef} type="tel" value={newNumber}
                  onChange={e => { setNewNumber(e.target.value); setNewNumberError('') }}
                  placeholder="e.g. +91 98765 43210" className="input w-full text-sm" />
                {newNumberError && <p className="text-xs text-danger-400 mt-1">{newNumberError}</p>}
              </div>
              <p className="text-xs text-base-400">
                Enter the full number with country code. The chat will be saved to your local list.
              </p>
              <div className="flex gap-2 pt-1">
                <button type="button"
                  onClick={() => { setShowNewChat(false); setNewNumber(''); setNewNumberError('') }}
                  className="btn-secondary flex-1 justify-center text-xs">
                  Cancel
                </button>
                <button type="submit" disabled={!newNumber.trim()} className="btn-primary flex-1 justify-center text-xs">
                  <MessageSquare size={13} /> Open Chat
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
