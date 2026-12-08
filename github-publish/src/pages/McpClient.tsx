import { useState, useEffect, useRef } from 'react'
import { Server, Activity, Plug, Database, FileText } from 'lucide-react'

// Basic MCP JSON-RPC Types
type JsonRpcRequest = {
  jsonrpc: '2.0'
  id: number | string
  method: string
  params?: any
}

type JsonRpcResponse = {
  jsonrpc: '2.0'
  id: number | string
  result?: any
  error?: {
    code: number
    message: string
    data?: any
  }
}

export default function McpClient() {
  const [serverUrl, setServerUrl] = useState('ws://localhost:8080')
  const [status, setStatus] = useState<'disconnected' | 'connecting' | 'connected' | 'error'>('disconnected')
  const [socket, setSocket] = useState<WebSocket | null>(null)
  
  const [tools, setTools] = useState<any[]>([])
  const [resources, setResources] = useState<any[]>([])
  const [logs, setLogs] = useState<{ id: string; type: 'req'|'res'|'err'; data: any }[]>([])

  const [selectedTool, setSelectedTool] = useState<string>('')
  const [toolInput, setToolInput] = useState<string>('{}')
  const [toolResult, setToolResult] = useState<any>(null)
  const [isLoading, setIsLoading] = useState(false)

  const activeSocket = useRef<WebSocket | null>(null)
  const connectTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const callTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const pendingCall = useRef<string | null>(null)

  useEffect(() => () => {
    clearTimeout(connectTimer.current)
    clearTimeout(callTimer.current)
    const ws = activeSocket.current
    activeSocket.current = null
    ws?.close()
  }, [])

  const logMessage = (type: 'req' | 'res' | 'err', data: any) => {
    setLogs(previous => [...previous.slice(-49), { id: crypto.randomUUID(), type, data }])
  }

  const sendRequest = (ws: WebSocket, id: string, method: string, params: any = {}) => {
    const request: JsonRpcRequest = { jsonrpc: '2.0', id, method, params }
    ws.send(JSON.stringify(request))
    logMessage('req', request)
  }

  const handleDisconnect = () => {
    clearTimeout(connectTimer.current)
    clearTimeout(callTimer.current)
    pendingCall.current = null
    const ws = activeSocket.current
    activeSocket.current = null
    ws?.close()
    setSocket(null)
    setStatus('disconnected')
    setIsLoading(false)
    setTools([])
    setResources([])
    setSelectedTool('')
  }

  const handleConnect = () => {
    setLogs([])
    setToolResult(null)
    try {
      const url = new URL(serverUrl.trim())
      if (!['ws:', 'wss:'].includes(url.protocol)) throw new Error('Enter a ws:// or wss:// server URL.')
      const ws = new WebSocket(url.href)
      activeSocket.current = ws
      setStatus('connecting')
      const fail = (message: string) => {
        if (activeSocket.current !== ws) return
        handleDisconnect()
        setStatus('error')
        logMessage('err', message)
      }
      connectTimer.current = setTimeout(() => fail('The server did not complete initialization.'), 15000)
      ws.onopen = () => sendRequest(ws, 'initialize', 'initialize', {
        protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'WASender', version: '1.0.0' },
      })
      ws.onmessage = event => {
        if (activeSocket.current !== ws) return
        try {
          const data: JsonRpcResponse = JSON.parse(event.data)
          logMessage('res', data)
          if (data.id === 'initialize') {
            if (data.error || !['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'].includes(data.result?.protocolVersion)) {
              fail(data.error?.message || 'The server uses an unsupported protocol version.')
              return
            }
            clearTimeout(connectTimer.current)
            ws.send(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }))
            setStatus('connected')
            setSocket(ws)
            const capabilities = data.result?.capabilities || {}
            if (capabilities.tools) sendRequest(ws, 'tools', 'tools/list')
            if (capabilities.resources) sendRequest(ws, 'resources', 'resources/list')
          } else if (data.id === 'tools') {
            setTools(previous => [...previous, ...(data.result?.tools || [])])
            if (data.result?.nextCursor) sendRequest(ws, 'tools', 'tools/list', { cursor: data.result.nextCursor })
          } else if (data.id === 'resources') {
            setResources(previous => [...previous, ...(data.result?.resources || [])])
            if (data.result?.nextCursor) sendRequest(ws, 'resources', 'resources/list', { cursor: data.result.nextCursor })
          } else if (data.id && data.id === pendingCall.current) {
            clearTimeout(callTimer.current)
            pendingCall.current = null
            setToolResult(data.error ?? data.result ?? null)
            setIsLoading(false)
          }
        } catch {
          logMessage('err', 'The server sent an unreadable response.')
        }
      }
      ws.onerror = () => fail('Could not connect to this WebSocket server.')
      ws.onclose = () => { if (activeSocket.current === ws) handleDisconnect() }
    } catch (error) {
      setStatus('error')
      logMessage('err', error instanceof Error ? error.message : String(error))
    }
  }

  const callTool = () => {
    if (!socket || socket.readyState !== WebSocket.OPEN || !selectedTool || pendingCall.current) return
    try {
      const args: unknown = JSON.parse(toolInput)
      if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error('Enter a JSON object for the tool arguments.')
      const id = crypto.randomUUID()
      pendingCall.current = id
      setIsLoading(true)
      setToolResult(null)
      sendRequest(socket, id, 'tools/call', { name: selectedTool, arguments: args })
      callTimer.current = setTimeout(() => {
        pendingCall.current = null
        setIsLoading(false)
        setToolResult({ error: 'The tool did not respond in time.' })
      }, 30000)
    } catch (error) {
      pendingCall.current = null
      setToolResult({ error: error instanceof Error ? error.message : String(error) })
      setIsLoading(false)
    }
  }

  return (
    <div className="h-full flex flex-col p-6 overflow-hidden bg-base-950">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-base-100 flex items-center gap-2">
            <Server size={24} className="text-brand-500" />
            MCP Client
          </h1>
          <p className="text-sm text-base-400">Connect to an MCP server through a WebSocket bridge.</p>
        </div>
        <div className="flex items-center gap-3">
          <div className={`px-3 py-1.5 rounded-full text-xs font-bold border flex items-center gap-2 shadow-sm
            ${status === 'connected' ? 'bg-green-50 text-green-700 border-green-200' : 
              status === 'connecting' ? 'bg-yellow-50 text-yellow-700 border-yellow-200' : 
              status === 'error' ? 'bg-red-50 text-red-700 border-red-200' : 
              'bg-white text-base-400 border-base-700'}`}>
            <Activity size={14} className={status === 'connecting' ? 'animate-pulse' : ''} />
            {status.toUpperCase()}
          </div>
        </div>
      </div>

      <div className="flex gap-6 h-[calc(100%-80px)]">
        {/* Left Column: Connection & Tools */}
        <div className="w-1/3 flex flex-col gap-6">
          {/* Connection Card */}
          <div className="bg-white rounded-xl p-5 border border-base-700 shadow-sm">
            <h2 className="text-sm font-semibold text-base-100 mb-4 flex items-center gap-2">
              <Plug size={16} /> Server Connection
            </h2>
            <div className="flex gap-2">
              <input
                type="text"
                value={serverUrl}
                onChange={(e) => setServerUrl(e.target.value)}
                disabled={status === 'connected' || status === 'connecting'}
                className="flex-1 bg-base-950 border border-base-700 rounded-lg px-3 py-2 text-sm text-base-100 focus:border-brand-500 focus:outline-none disabled:opacity-50 placeholder-base-400 shadow-sm"
                placeholder="ws://localhost:8080"
              />
              {status === 'connected' || status === 'connecting' ? (
                <button onClick={handleDisconnect} className="bg-red-500 hover:bg-red-600 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors shadow-sm">
                  Disconnect
                </button>
              ) : (
                <button onClick={handleConnect} className="bg-brand-600 hover:bg-brand-500 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50 shadow-sm">
                  Connect
                </button>
              )}
            </div>
            {logs[logs.length - 1]?.type === 'err' && <p role="alert" className="mt-2 text-sm text-red-700">{String(logs[logs.length - 1]?.data)}</p>}
          </div>

          {/* Tools & Resources Card */}
          <div className="bg-white rounded-xl p-5 border border-base-700 shadow-sm flex-1 overflow-auto">
            {status !== 'connected' ? (
              <div className="h-full flex flex-col items-center justify-center text-base-400 gap-2">
                <Database size={32} className="opacity-50" />
                <p className="text-sm">Connect to server to load tools</p>
              </div>
            ) : (
              <div className="space-y-6">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-base-400 mb-3">Available Tools</h3>
                  {tools.length === 0 ? <p className="text-sm text-base-500">No tools found.</p> : (
                    <div className="space-y-2">
                      {tools.map((t, idx) => (
                        <div 
                          key={idx} 
                          onClick={() => { setSelectedTool(t.name); setToolInput('{}'); setToolResult(null) }}
                          className={`p-3 rounded-lg border cursor-pointer transition-all ${selectedTool === t.name ? 'bg-brand-50 border-brand-300 text-brand-700 shadow-sm' : 'bg-base-950 border-base-700 text-base-200 hover:border-base-500'}`}
                        >
                          <div className="font-medium text-sm text-base-100">{t.name}</div>
                          {t.description && <div className="text-xs text-base-400 mt-1 line-clamp-2">{t.description}</div>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-base-400 mb-3 flex items-center gap-2">
                    <FileText size={14}/> Resources
                  </h3>
                  {resources.length === 0 ? <p className="text-sm text-base-500">No resources found.</p> : (
                    <div className="space-y-2">
                      {resources.map((r, idx) => (
                        <div key={idx} className="p-3 bg-base-950 border border-base-700 rounded-lg">
                          <div className="font-medium text-sm text-base-100">{r.name}</div>
                          <div className="text-xs text-brand-600 truncate">{r.uri}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Act & Result */}
        <div className="w-2/3 flex flex-col gap-6">
          <div className="bg-white rounded-xl p-5 border border-base-700 shadow-sm flex-1 flex flex-col">
            <h2 className="text-sm font-semibold text-base-100 mb-4">Execute Tool</h2>
            {selectedTool ? (
              <div className="flex flex-col h-full gap-4">
                <div className="flex items-center gap-3">
                  <span className="text-sm font-medium text-brand-700 bg-brand-50 border border-brand-200 px-3 py-1 rounded-md">{selectedTool}</span>
                </div>
                
                <div className="flex-1 flex flex-col gap-2">
                  <label className="text-xs font-semibold text-base-400">JSON Parameters</label>
                  <textarea
                    value={toolInput}
                    onChange={(e) => setToolInput(e.target.value)}
                    className="flex-1 bg-base-950 font-mono text-sm border border-base-700 rounded-lg p-4 text-base-100 focus:border-brand-500 focus:outline-none resize-none shadow-inner"
                  />
                </div>

                <div className="flex justify-end">
                  <button 
                    onClick={callTool}
                    disabled={isLoading}
                    className="bg-brand-600 hover:bg-brand-500 text-white px-6 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 disabled:opacity-50 shadow-sm"
                  >
                    {isLoading ? <Activity size={16} className="animate-spin" /> : <Plug size={16} />}
                    {isLoading ? 'Executing...' : 'Run Tool'}
                  </button>
                </div>

                {toolResult && (
                  <div className="flex-1 flex flex-col gap-2 mt-4">
                    <label className="text-xs font-semibold text-base-400">Execution Result</label>
                    <div className="flex-1 bg-base-950 border border-base-700 rounded-lg p-4 overflow-auto font-mono text-sm text-base-100 relative shadow-inner">
                      <pre>{JSON.stringify(toolResult, null, 2)}</pre>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="h-full flex items-center justify-center text-base-400 text-sm">
                Select a tool from the list to execute
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
