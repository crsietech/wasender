import { useConfirmAction } from '../components/Confirmation'
import { useCallback, useEffect, useState, useRef } from 'react'
import { Plus, Trash2, Play, Square, X, GitBranch, Zap, MessageSquare, GitMerge, Clock, CircleDot, Save, Globe, Brain } from 'lucide-react'
import { v4 as uuidv4 } from 'uuid'
import {
  ReactFlow, Background, Controls, MiniMap, BackgroundVariant,
  applyNodeChanges, applyEdgeChanges,
  addEdge, Node, Edge, NodeChange, EdgeChange, Connection,
  Handle, Position
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import ChatbotTest from '../components/ChatbotTest'

type NodeType = FlowNode['type']
const nodeLabel = (type: string) => type === 'wait_reply' ? 'Wait for reply' : type

const NODE_ICONS: Record<NodeType, React.ReactNode> = {
  trigger:   <Zap size={20} className="stroke-[2.5px]" />,
  condition: <GitMerge size={20} className="stroke-[2.5px]" />,
  response:  <MessageSquare size={20} className="stroke-[2.5px]" />,
  delay:     <Clock size={20} className="stroke-[2.5px]" />,
  wait_reply: <MessageSquare size={20} className="stroke-[2.5px]" />,
  end:       <CircleDot size={20} className="stroke-[2.5px]" />,
  api:       <Globe size={20} className="stroke-[2.5px]" />,
  ai:        <Brain size={20} className="stroke-[2.5px]" />,
}

const NODE_COLORS: Record<NodeType, { accent: string, iconBg: string, ring: string, border: string }> = {
  trigger:   { accent: 'border-t-emerald-500', iconBg: 'bg-emerald-50 text-emerald-600 border border-emerald-100/50', ring: 'ring-emerald-500', border: 'border-emerald-500' },
  condition: { accent: 'border-t-amber-500', iconBg: 'bg-amber-50 text-amber-600 border border-amber-100/50', ring: 'ring-amber-500', border: 'border-amber-500' },
  response:  { accent: 'border-t-blue-500',  iconBg: 'bg-blue-50 text-blue-600 border border-blue-100/50', ring: 'ring-blue-500', border: 'border-blue-500' },
  delay:     { accent: 'border-t-purple-500',iconBg: 'bg-purple-50 text-purple-600 border border-purple-100/50', ring: 'ring-purple-500', border: 'border-purple-500' },
  wait_reply: { accent: 'border-t-indigo-500', iconBg: 'bg-indigo-50 text-indigo-700', ring: 'ring-indigo-500', border: 'border-indigo-500' },
  end:       { accent: 'border-t-rose-500',   iconBg: 'bg-rose-50 text-rose-600 border border-rose-100/50', ring: 'ring-rose-500', border: 'border-rose-500' },
  api:       { accent: 'border-t-cyan-500',   iconBg: 'bg-cyan-50 text-cyan-600 border border-cyan-100/50', ring: 'ring-cyan-500', border: 'border-cyan-500' },
  ai:        { accent: 'border-t-pink-500',   iconBg: 'bg-pink-50 text-pink-600 border border-pink-100/50', ring: 'ring-pink-500', border: 'border-pink-500' },
}

const conditionLabels: Record<string, string> = {
  equals: 'equals',
  not_equals: 'differs',
  contains: 'contains',
  not_contains: 'excludes',
  starts_with: 'starts with',
  ends_with: 'ends with',
  exists: 'exists',
}

/** Custom node component for the canvas to look pretty */
const CustomNode = ({ data, type: nodeType, selected }: any) => {
  const isEnd = nodeType === 'end'
  const isStart = nodeType === 'trigger'
  const colors = NODE_COLORS[nodeType as NodeType] || NODE_COLORS.response

  return (
    <div className={`group relative min-w-[280px] bg-white/95 backdrop-blur-xl rounded-[1.25rem] transition-all duration-300 overflow-visible border border-base-700/60 shadow-[0_8px_30px_rgb(0,0,0,0.06)] border-t-[6px] 
      ${selected ? `ring-[3px] ${colors.ring}/30 outline-none shadow-2xl scale-[1.02] z-10 ${colors.border} ${colors.accent}` : `hover:border-base-400 hover:shadow-xl hover:-translate-y-0.5 ${colors.accent}`}
    `}>
      
      {!isStart && <Handle type="target" position={Position.Top} className="!w-4 !h-4 !bg-white !border-2 !border-base-400 hover:!border-base-600 transition-colors shadow-sm !-mt-[2px]" />}
      
      <div className="p-5 pt-6 pb-5">
        <div className="flex items-start gap-4">
          <div className={`w-12 h-12 rounded-[0.85rem] flex items-center justify-center shrink-0 shadow-sm ${colors.iconBg} transform group-hover:scale-[1.12] group-hover:-rotate-3 transition-all duration-300 bg-white`}>
            {NODE_ICONS[nodeType as NodeType]}
          </div>
          <div className="flex flex-col flex-1 min-w-0 justify-center h-12">
            <h3 className="text-[10px] items-center font-black uppercase tracking-widest text-base-400 mb-1">{nodeLabel(nodeType)}</h3>
            <div className="text-sm font-semibold text-base-100 break-words leading-tight">
              {nodeType === 'trigger' && (
                data.triggerType === 'any' ? <span className="text-base-500 font-medium italic">Any incoming message</span> : 
                <span className="flex items-center gap-1.5 line-clamp-1 w-full"><span className="text-base-400 font-medium">Keyword:</span> <span className="px-1.5 py-0.5 rounded border border-base-700/50 bg-base-950 font-mono text-[13px] text-brand-600 truncate max-w-[120px]">"{data.keyword || '...'}"</span></span>
              )}
              {nodeType === 'response' && (
                <span className="line-clamp-2 text-base-600 font-medium leading-[1.25]">{data.text || <span className="text-base-400 italic font-normal">Empty reply...</span>}</span>
              )}
              {nodeType === 'condition' && (
                <span className="text-amber-700 bg-amber-50 px-2 flex items-center gap-1.5 py-0.5 rounded-md border border-amber-200/50 shadow-sm truncate max-w-[200px]">
                  If <strong className="font-bold">{data.variable || 'lastInput'}</strong> 
                  <span className="opacity-70 text-xs">{conditionLabels[data.operator] || 'equals'}</span>
                  {data.operator !== 'exists' && <span className="font-mono text-[11px] bg-amber-200/30 px-1 rounded truncate">"{data.value || '...'}"</span>}
                </span>
              )}
              {nodeType === 'delay' && (
                <span className="text-purple-700 bg-purple-50 px-2 flex items-center gap-1.5 w-max py-0.5 rounded-md border border-purple-200/50 shadow-sm">Wait <strong className="font-bold">{data.seconds || 1}s</strong></span>
              )}
              {nodeType === 'wait_reply' && <span className="text-indigo-700">Save as {data.variable || 'reply'}</span>}
              {nodeType === 'api' && (
                <span className="text-cyan-700 bg-cyan-50 px-2 py-0.5 flex items-center gap-1.5 rounded-md border border-cyan-200/50 shadow-sm truncate max-w-[160px]"><strong className="font-bold">{data.method || 'GET'}</strong> {data.url || 'API Req'}</span>
              )}
              {nodeType === 'ai' && (
                <span className="text-pink-700 bg-pink-50 px-2 flex items-center gap-1.5 py-0.5 rounded-md border border-pink-200/50 shadow-sm line-clamp-1 overflow-hidden" style={{ wordBreak: 'break-all' }}>{data.prompt || 'AI Prompt...'}</span>
              )}
              {nodeType === 'end' && (
                <span className="text-rose-600 flex items-center gap-1.5 font-medium"><X size={14} className="stroke-[2.5px]"/> End conversation</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {nodeType === 'condition' ? (
        <div className="relative flex justify-between border-t border-base-700/50 px-5 py-2 text-xs font-semibold">
          <span className="text-emerald-700">Yes</span>
          <span className="text-rose-700">No</span>
          <Handle id="yes" type="source" position={Position.Bottom} style={{ left: '20%' }} className="!h-3 !w-3 !bg-emerald-500" />
          <Handle id="no" type="source" position={Position.Bottom} style={{ left: '80%' }} className="!h-3 !w-3 !bg-rose-500" />
        </div>
      ) : !isEnd && (
        <Handle type="source" position={Position.Bottom} className="!w-4 !h-4 !bg-white !border-2 !border-base-400 hover:!border-base-600 transition-colors shadow-sm" />
      )}
    </div>
  )
}

const nodeTypes = {
  trigger: CustomNode,
  condition: CustomNode,
  response: CustomNode,
  delay: CustomNode,
  wait_reply: CustomNode,
  end: CustomNode,
  api: CustomNode,
  ai: CustomNode,
}

function buildDefaultNode(type: NodeType, position = { x: 250, y: 150 }): Node {
  const base: Node = { id: uuidv4(), type, position, data: {} }
  if (type === 'trigger') base.data = { triggerType: 'keyword', keyword: '' }
  if (type === 'response') base.data = { text: '' }
  if (type === 'condition') base.data = { variable: 'lastInput', operator: 'equals', value: '' }
  if (type === 'delay') base.data = { seconds: 2 }
  if (type === 'wait_reply') base.data = { variable: 'orderNumber' }
  if (type === 'api') base.data = { method: 'GET', url: '' }
  if (type === 'ai') base.data = { prompt: 'Summarize: {{message}}' }
  return base
}

interface BotTemplate {
  name: string
  keyword: string
  text: string
  condition?: { phrase: string; noReply: string }
  collectOrder?: boolean
}

const starterBots = {
  welcome: { name: 'Welcome bot', keyword: 'hello', text: 'Hi! Thanks for reaching out. How can we help you today?' },
  help: { name: 'Help bot', keyword: 'help', text: 'Happy to help. Please tell us what you need and include any relevant details.' },
  booking: { name: 'Booking request', keyword: 'booking', text: 'Thank you for your booking inquiry. Please share the service you need, your preferred date and time, and your time zone so we can check availability.' },
  quote: { name: 'Quote request', keyword: 'quote', text: 'Thank you for requesting a quote. Please share what you need, your location, and your preferred timeline so we can review your request.' },
  order: { name: 'Order status', keyword: 'order status', text: 'Thanks for checking in. Please share your order or reference number so we can look into your order.', collectOrder: true },
  support: {
    name: 'Support triage',
    keyword: 'support',
    text: 'I understand this is urgent. Please share what stopped working, when it started, and any error message you’re seeing.',
    condition: {
      phrase: 'urgent support',
      noReply: 'Thanks for contacting support. Please describe the issue and share any relevant reference number so we can help.',
    },
  },
} satisfies Record<string, BotTemplate>

const professionalReply = 'Hi {{name}}, thank you for contacting us. Please share a brief description of what you need and any relevant reference number so we can assist you.'

type Starter = keyof typeof starterBots | 'custom'

export default function Chatbot() {
  const confirmAction = useConfirmAction()
  const [flows, setFlows] = useState<Flow[]>([])
  const [accounts, setAccounts] = useState<Account[]>([])
  const [selectedFlow, setSelectedFlow] = useState<Flow | null>(null)
  
  // React Flow state
  const [nodes, setNodes] = useState<Node[]>([])
  const [edges, setEdges] = useState<Edge[]>([])
  const reactFlowWrapper = useRef<HTMLDivElement>(null)
  
  const [showCreate, setShowCreate] = useState(false)
  const [newName, setNewName] = useState('')
  const [starter, setStarter] = useState<Starter>('welcome')
  const [customKeyword, setCustomKeyword] = useState('')
  const [customMatch, setCustomMatch] = useState<'exact' | 'keyword'>('exact')
  const [customReply, setCustomReply] = useState(professionalReply)
  const createDialog = useRef<HTMLDialogElement>(null)
  const [error, setError] = useState('')
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [showTest, setShowTest] = useState(false)

  // Derived active node data
  const editingNode = nodes.find(n => n.id === editingNodeId)

  useEffect(() => { load() }, [])
  useEffect(() => {
    if (showCreate && !createDialog.current?.open) createDialog.current?.showModal()
  }, [showCreate])

  const openCreate = (template: Starter = 'welcome') => {
    setError('')
    setStarter(template)
    setShowCreate(true)
  }

  const load = async () => {
    if (!window.wasender) return
    try {
      const [freshFlows, freshAccounts] = await Promise.all([window.wasender.flows.list(), window.wasender.accounts.list()])
      setFlows(freshFlows)
      setAccounts(freshAccounts)
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error))
    }
  }

  const loadFlowIntoCanvas = (flow: Flow) => {
    if (!flow) return
    setError('')
    setSelectedFlow(flow)
    // Map backend nodes -> React Flow nodes
    const fNodes = flow.nodes.map(n => ({
      id: n.id,
      type: n.type,
      position: n.position || { x: Math.random() * 200, y: Math.random() * 200 },
      data: n.data || {},
      branches: n.branches,
    }))
    // Map backend edges -> React Flow edges
    const fEdges = flow.edges.map(e => ({
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: e.sourceHandle,
      animated: true,
      style: { stroke: '#00d158', strokeWidth: 3, opacity: 0.6 }
    }))
    
    // Legacy support
    flow.nodes.forEach(n => {
      if ((n as any).nextNodeId && !fEdges.find(e => e.source === n.id)) {
        fEdges.push({
          id: uuidv4(), source: n.id, target: (n as any).nextNodeId, sourceHandle: undefined, animated: true, style: { stroke: '#00d158', strokeWidth: 3, opacity: 0.6 }
        })
      }
    })

    setNodes(fNodes)
    setEdges(fEdges)
    setEditingNodeId(null)
  }

  const createFlow = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!window.wasender || isSaving) return
    const template: BotTemplate | undefined = starter === 'custom' ? undefined : starterBots[starter]
    const name = newName.trim() || template?.name || 'Custom reply'
    const keyword = template?.keyword || customKeyword.trim()
    const text = template?.text || customReply.trim()
    if (!keyword || !text) {
      setError('Enter a trigger phrase and a reply.')
      return
    }

    const trigger = buildDefaultNode('trigger', { x: 300, y: 50 })
    const reply = buildDefaultNode('response', { x: 300, y: 240 })
    const end = buildDefaultNode('end', { x: 300, y: 430 })
    trigger.data = { triggerType: template?.condition ? 'keyword' : template ? 'exact' : customMatch, keyword }
    reply.data = { text }
    const newNodes = [trigger, reply, end]
    const newEdges: FlowEdge[] = [
      { id: uuidv4(), source: trigger.id, target: reply.id },
      { id: uuidv4(), source: reply.id, target: end.id },
    ]
    if (template?.condition) {
      const condition = buildDefaultNode('condition', { x: 300, y: 240 })
      condition.data = { variable: 'message', operator: 'starts_with', value: template.condition.phrase }
      const otherReply = buildDefaultNode('response', { x: 500, y: 430 })
      otherReply.data = { text: template.condition.noReply }
      reply.position = { x: 100, y: 430 }
      end.position = { x: 300, y: 620 }
      newNodes.push(condition, otherReply)
      newEdges[0].target = condition.id
      newEdges.push(
        { id: uuidv4(), source: condition.id, sourceHandle: 'yes', target: reply.id },
        { id: uuidv4(), source: condition.id, sourceHandle: 'no', target: otherReply.id },
        { id: uuidv4(), source: otherReply.id, target: end.id },
      )
    }
    if (template?.collectOrder) {
      const wait = buildDefaultNode('wait_reply', { x: 300, y: 430 })
      const confirm = buildDefaultNode('response', { x: 300, y: 620 })
      confirm.data = { text: 'Thank you. We received your reference number {{orderNumber}}. Our team can use it to look up your order.' }
      end.position = { x: 300, y: 810 }
      newNodes.push(wait, confirm)
      newEdges[1].target = wait.id
      newEdges.push({ id: uuidv4(), source: wait.id, target: confirm.id }, { id: uuidv4(), source: confirm.id, target: end.id })
    }

    setError('')
    setIsSaving(true)
    try {
      const created = await window.wasender.flows.create({
        name,
        nodes: newNodes,
        edges: newEdges,
        accountIds: [],
      })
      const fullFlow = await window.wasender.flows.get(created.id)
      setFlows(previous => [fullFlow, ...previous])
      loadFlowIntoCanvas(fullFlow)
      setShowCreate(false)
      setNewName('')
      setCustomKeyword('')
      setCustomMatch('exact')
      setCustomReply(professionalReply)
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error))
    } finally {
      setIsSaving(false)
    }
  }

  const canvasGraph = (flow: Flow) => {
    const dbNodes = nodes.map(node => ({
      id: node.id, type: node.type, position: node.position, data: node.data,
      branches: flow.nodes.find(previous => previous.id === node.id)?.branches,
    }))
    const dbEdges = edges.map(edge => ({ id: edge.id, source: edge.source, target: edge.target, sourceHandle: edge.sourceHandle }))
    return { nodes: dbNodes, edges: dbEdges }
  }

  const saveCanvas = (flow: Flow) => {
    return window.wasender.flows.update(flow.id, {
      name: flow.name, description: flow.description, ...canvasGraph(flow), accountIds: flow.account_ids,
    })
  }

  const saveFlow = async () => {
    if (!selectedFlow || !window.wasender || isSaving) return
    setError('')
    setIsSaving(true)
    try {
      loadFlowIntoCanvas(await saveCanvas(selectedFlow))
      await load()
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error))
    } finally {
      setIsSaving(false)
    }
  }

  const toggleActivate = async (flow: Flow) => {
    if (!window.wasender || isSaving) return
    if (!flow.is_active && !flow.account_ids.length) {
      setError('Select a WhatsApp account before activating this bot.')
      return
    }
    setError('')
    setIsSaving(true)
    try {
      if (flow.is_active) {
        await window.wasender.flows.deactivate(flow.id)
        setSelectedFlow(current => current?.id === flow.id ? { ...current, is_active: 0 } : current)
      } else {
        await saveCanvas(flow)
        await window.wasender.flows.activate(flow.id, flow.account_ids)
        loadFlowIntoCanvas(await window.wasender.flows.get(flow.id))
      }
      await load()
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error))
    } finally {
      setIsSaving(false)
    }
  }

  const deleteFlow = async (id: string) => {
    if (!window.wasender || isSaving || !await confirmAction('Delete this flow?')) return
    try {
      await window.wasender.flows.delete(id)
      if (selectedFlow?.id === id) setSelectedFlow(null)
      setFlows(previous => previous.filter(flow => flow.id !== id))
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error))
    }
  }

  // Canvas callbacks
  const onNodesChange = useCallback((changes: NodeChange[]) => setNodes((nds) => applyNodeChanges(changes, nds)), [])
  const onEdgesChange = useCallback((changes: EdgeChange[]) => setEdges((eds) => applyEdgeChanges(changes, eds)), [])
  const onConnect = useCallback((params: Connection) => setEdges(current => {
    const remaining = current.filter(edge => edge.source !== params.source ||
      (edge.sourceHandle || 'yes') !== (params.sourceHandle || 'yes'))
    return addEdge({ ...params, animated: true, style: { stroke: '#00d158', strokeWidth: 3, opacity: 0.6 } }, remaining)
  }), [])
  const onNodeClick = useCallback((_: any, node: Node) => setEditingNodeId(node.id), [])
  const onPaneClick = useCallback(() => setEditingNodeId(null), [])

  const clearCanvas = async () => {
    if (await confirmAction('Clear all blocks from this workflow?', 'Clear workflow')) {
      setNodes([])
      setEdges([])
      setEditingNodeId(null)
    }
  }

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
  }, [])

  const onDrop = useCallback((event: React.DragEvent) => {
    event.preventDefault()
    const type = event.dataTransfer.getData('application/reactflow') as NodeType
    if (!type || !reactFlowWrapper.current) return

    const reactFlowBounds = reactFlowWrapper.current.getBoundingClientRect()
    const position = {
      x: event.clientX - reactFlowBounds.left,
      y: event.clientY - reactFlowBounds.top,
    }
    const newNode = buildDefaultNode(type, position)
    setNodes(nds => nds.concat(newNode))
    setEditingNodeId(newNode.id)
  }, [])

  const onDragStart = (event: React.DragEvent, nodeType: string) => {
    event.dataTransfer.setData('application/reactflow', nodeType)
    event.dataTransfer.effectAllowed = 'move'
  }

  const updateNodeData = (id: string, newData: any) => {
    setNodes(nds => nds.map(n => n.id === id ? { ...n, data: { ...n.data, ...newData } } : n))
  }

  const connectedAccounts = accounts.filter(a => a.status === 'connected')

  return (
    <div className="h-full flex overflow-hidden bg-base-950">
      {showTest && selectedFlow && <ChatbotTest graph={canvasGraph(selectedFlow)} onClose={() => setShowTest(false)} />}
      {/* ═══ Sidebar ═══ */}
      <div className="w-[280px] flex-shrink-0 border-r border-base-700 bg-white flex flex-col z-10 shadow-sm relative">
        <div className="p-5 border-b border-base-700 bg-base-950/30">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[11px] font-bold text-base-400 uppercase tracking-widest">Automations</h2>
            <button type="button" aria-label="Add chatbot" onClick={() => openCreate()} className="w-8 h-8 flex items-center justify-center rounded-xl bg-brand-500 text-white shadow-sm hover:!bg-brand-600 transition-all hover:scale-105 hover:shadow-md">
              <Plus size={16} />
            </button>
          </div>
          {showCreate && (
            <dialog
              ref={createDialog}
              aria-labelledby="create-chatbot-title"
              onClose={() => setShowCreate(false)}
              onCancel={event => {
                if (isSaving) event.preventDefault()
              }}
              className="m-auto max-h-[90vh] w-[calc(100%-2rem)] max-w-xl overflow-auto rounded-2xl border border-base-700 bg-white p-0 text-base-100 shadow-2xl backdrop:bg-slate-950/50"
            >
              <form onSubmit={createFlow} className="space-y-5 p-6">
                <header className="flex items-start justify-between gap-4">
                  <div>
                    <h2 id="create-chatbot-title" className="text-xl font-extrabold">Add a chatbot</h2>
                    <p className="mt-1 text-sm text-base-400">Create a draft you can edit before activating it.</p>
                  </div>
                  <button type="button" aria-label="Close chatbot setup" disabled={isSaving} onClick={() => setShowCreate(false)} className="btn-secondary p-2">
                    <X size={16} />
                  </button>
                </header>
                <label className="block text-sm font-semibold">
                  Chatbot template
                  <select className="input mt-1 w-full" value={starter} onChange={event => setStarter(event.target.value as Starter)}>
                    {Object.entries(starterBots).map(([value, template]) => (
                      <option key={value} value={value}>{template.name}</option>
                    ))}
                    <option value="custom">Custom reply</option>
                  </select>
                </label>
                <label className="block text-sm font-semibold">
                  Chatbot name
                  <input className="input mt-1 w-full" value={newName} onChange={event => setNewName(event.target.value)} placeholder={starter === 'custom' ? 'Custom reply' : starterBots[starter].name} />
                </label>
                {starter === 'custom' && (
                  <>
                    <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
                      <label className="block text-sm font-semibold">
                        Trigger phrase
                        <input required className="input mt-1 w-full" value={customKeyword} onChange={event => setCustomKeyword(event.target.value)} placeholder="e.g. support" />
                      </label>
                      <label className="block text-sm font-semibold">
                        Match
                        <select className="input mt-1 w-full" value={customMatch} onChange={event => setCustomMatch(event.target.value as typeof customMatch)}>
                          <option value="exact">Exact match</option>
                          <option value="keyword">Contains phrase</option>
                        </select>
                      </label>
                    </div>
                    <label className="block text-sm font-semibold">
                      Reply message
                      <textarea required rows={4} className="input mt-1 w-full resize-y font-normal" value={customReply} onChange={event => setCustomReply(event.target.value)} />
                    </label>
                    <div className="rounded-xl border border-base-700 bg-base-950 p-4">
                      <h3 className="text-sm font-semibold">Reply preview</h3>
                      <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed">{customReply
                        .replace(/\{\{name\}\}/g, 'Alex')
                        .replace(/\{\{(?:message|lastInput)\}\}/g, () => customKeyword.trim() || 'support') || 'Enter a reply to see the preview.'}</p>
                      <p className="mt-3 text-xs text-base-400">Use <code>{'{{name}}'}</code> for the contact’s name or <code>{'{{message}}'}</code> for what they sent.</p>
                    </div>
                  </>
                )}
                {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
                <div className="flex justify-end gap-3">
                  <button type="button" disabled={isSaving} onClick={() => setShowCreate(false)} className="btn-secondary">Cancel</button>
                  <button type="submit" disabled={isSaving} className="btn-primary">{isSaving ? 'Creating…' : 'Create bot'}</button>
                </div>
              </form>
            </dialog>
          )}
          {!showCreate && error && <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
        </div>
        <div className="flex-1 overflow-y-auto p-3 space-y-1.5 bg-base-950/10">
          {flows.map(flow => (
            <div
              key={flow.id}
              onClick={() => { if (!isSaving) void window.wasender?.flows.get(flow.id).then(loadFlowIntoCanvas).catch(error => setError(error.message)) }}
              className={`flex items-center gap-3 p-3.5 rounded-2xl cursor-pointer group transition-all border
                ${selectedFlow?.id === flow.id ? 'bg-brand-50/50 border-brand-200 shadow-sm text-brand-700' : 'bg-transparent border-transparent hover:bg-white hover:shadow-sm text-base-200'}`}
            >
              <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 shadow-sm ${flow.is_active ? 'bg-brand-500 text-white' : 'bg-white border border-base-700 text-base-400 opacity-80'}`}>
                <GitBranch size={15} />
              </div>
              <span className="text-sm font-semibold flex-1 truncate">{flow.name}</span>
              {flow.is_active && <div className="w-2 h-2 rounded-full bg-brand-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]" />}
              <button 
                onClick={(e) => { e.stopPropagation(); deleteFlow(flow.id) }} 
                className={`opacity-0 group-hover:opacity-100 text-base-400 hover:text-red-500 transition-all rounded-lg p-1.5 hover:bg-red-50 ${selectedFlow?.id === flow.id ? 'opacity-100' : ''}`}
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
          {flows.length === 0 && (
            <div className="flex flex-col items-center justify-center py-10 text-base-400 border-2 border-dashed border-base-700 rounded-2xl m-2 bg-white/50">
              <p className="text-sm font-semibold mb-1">No flows yet</p>
              <p className="text-xs font-medium opacity-60">Click + to start</p>
            </div>
          )}
        </div>
      </div>

      {/* ═══ Main Canvas Area ═══ */}
      {selectedFlow ? (
        <div className="flex-1 flex flex-col relative overflow-hidden bg-base-950">
          
          {/* Top toolbar - Standard flow layout, NO absolute */}
          <div className="h-20 bg-white border-b border-base-700/50 flex items-center px-6 justify-between shrink-0 z-30 relative shadow-sm">
            <div className="flex items-center gap-4 pr-6">
              <div className="w-10 h-10 rounded-2xl bg-brand-50 border border-brand-100/50 flex items-center justify-center text-brand-600 shadow-sm">
                <GitBranch size={20} className="stroke-[2.5px]"/>
              </div>
              <div>
                <h1 className="text-lg font-extrabold text-base-100 leading-tight tracking-tight">{selectedFlow.name}</h1>
                <p className="text-[10px] font-bold text-base-400 uppercase tracking-widest leading-tight mt-0.5">{nodes.length} nodes</p>
              </div>
            </div>
            
            <div className="flex items-center gap-5">
              {/* Account binder */}
              <div className="flex items-center gap-3 bg-base-950 px-2 py-2 rounded-2xl border border-base-700/40 shadow-inner">
                <span className="text-[10px] font-black text-base-400 uppercase tracking-widest pl-2">Bind to:</span>
                <div className="flex gap-1.5">
                  {connectedAccounts.map(acc => (
                    <label key={acc.id} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs cursor-pointer transition-all shadow-sm border
                      ${(selectedFlow.account_ids || []).includes(acc.id) ? 'bg-white border-brand-200 text-brand-700 font-bold hover:bg-brand-50' : 'bg-transparent border-transparent text-base-500 font-medium hover:text-base-300 hover:bg-white/50'}`}>
                      <input type="checkbox" className="hidden"
                        checked={(selectedFlow.account_ids || []).includes(acc.id)}
                        onChange={e => setSelectedFlow(f => f ? {
                          ...f, account_ids: e.target.checked
                            ? [...(f.account_ids || []), acc.id]
                            : (f.account_ids || []).filter(id => id !== acc.id)
                        } : f)} />
                      <span className="relative z-10">{acc.name}</span>
                    </label>
                  ))}
                  {connectedAccounts.length === 0 && <span className="text-[11px] font-bold text-amber-600 bg-amber-50 px-3 py-1.5 rounded-xl border border-amber-200/50 shadow-sm">No accounts connected</span>}
                </div>
              </div>
              
              <div className="flex flex-wrap gap-2.5">
                <button type="button" className="btn-secondary" onClick={() => setShowTest(true)}>Test chatbot</button>
                <button onClick={clearCanvas} className="flex items-center gap-1.5 px-4 py-2.5 text-[11px] font-black uppercase tracking-widest rounded-xl text-rose-500 hover:bg-rose-50 hover:text-rose-600 transition-colors border border-transparent hover:border-rose-100 shadow-sm">
                  <Trash2 size={16} className="stroke-[2.5px]" /> Clear
                </button>
                
                <button
                  onClick={() => toggleActivate(selectedFlow)}
                  disabled={isSaving}
                  className={selectedFlow.is_active ? 'btn-secondary text-sm font-bold px-5 py-2.5 border-amber-200 text-amber-700 hover:bg-amber-50 rounded-xl transition-all shadow-sm' : 'btn-primary bg-emerald-500 hover:bg-emerald-600 border-none text-sm font-bold px-5 py-2.5 rounded-xl text-white shadow-[0_4px_16px_rgba(16,185,129,0.3)] hover:-translate-y-0.5 transition-all'}
                >
                  {selectedFlow.is_active ? <><Square size={16} fill="currentColor" /> Deactivate</> : <><Play size={16} fill="currentColor" /> Activate</>}
                </button>
                
                <button onClick={saveFlow} disabled={isSaving} className="flex items-center gap-2.5 text-sm font-bold px-5 py-2.5 rounded-xl shadow-[0_4px_16px_rgba(15,23,42,0.2)] bg-slate-900 border border-slate-800 text-white hover:bg-slate-800 hover:-translate-y-0.5 transition-all">
                  <Save size={16} /> {isSaving ? 'Saving...' : 'Save Builder'}
                </button>
              </div>
            </div>
          </div>

          <div className="flex-1 flex overflow-hidden relative">
            {/* React Flow Editor */}
            <div className="flex-1 bg-base-950 relative border-r border-base-700/50" ref={reactFlowWrapper}>
              
              {/* Node Palette (Left overlaid over canvas) */}
              <div className="absolute top-6 left-6 z-20 w-52 bg-white/95 backdrop-blur-xl rounded-[1.25rem] border border-white shadow-[0_8px_32px_rgba(0,0,0,0.08)] p-4 flex flex-col gap-3 transition-all duration-300">
                <p className="text-[10px] font-black text-base-400 uppercase tracking-[0.2em] mb-1 px-1">Drag Tools</p>
                {(['trigger', 'response', 'condition', 'delay', 'wait_reply', 'end'] as NodeType[]).map(type => (
                  <div
                    key={type}
                    onDragStart={(e) => onDragStart(e, type)}
                    draggable
                    className="flex items-center gap-3.5 px-3 py-3 rounded-[0.85rem] cursor-grab active:cursor-grabbing transition-all border border-transparent hover:border-base-200 hover:bg-base-950 hover:shadow-[0_4px_12px_rgba(0,0,0,0.03)] hover:-translate-y-0.5 group"
                  >
                    <div className={`flex items-center justify-center w-8 h-8 rounded-lg shadow-sm border border-white/50 ${NODE_COLORS[type]?.iconBg || 'bg-base-100'} group-hover:scale-110 transition-transform bg-white`}>
                      {NODE_ICONS[type]}
                    </div>
                    <span className="text-sm font-bold text-base-100 capitalize">{nodeLabel(type)}</span>
                  </div>
                ))}
              </div>

              <ReactFlow
                nodes={nodes}
                edges={edges}
                nodeTypes={nodeTypes}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                onConnect={onConnect}
                onNodeClick={onNodeClick}
                onPaneClick={onPaneClick}
                onDragOver={onDragOver}
                onDrop={onDrop}
                fitView
                minZoom={0.2}
              >
                <Background color="#9ca3af" variant={BackgroundVariant.Dots} gap={24} size={1.5} className="opacity-50" />
                <Controls className="fill-base-400 border-base-700 bg-white shadow-xl [&>button]:border-base-700 [&>button]:hover:bg-base-950 rounded-xl overflow-hidden mb-4 ml-4" />
                <MiniMap 
                  nodeColor={(n) => {
                    if (n.type === 'trigger') return '#10b981' // brand-500
                    if (n.type === 'response') return '#3b82f6' // blue-500
                    if (n.type === 'condition') return '#f59e0b' // amber-500
                    if (n.type === 'delay') return '#a855f7' // purple-500
                    if (n.type === 'api') return '#06b6d4' // cyan-500
                    if (n.type === 'ai') return '#ec4899' // pink-500
                    if (n.type === 'end') return '#ef4444' // red-500
                    return '#94a3b8'
                  }}
                  maskColor="#f8fafcc0"
                  className="bg-white/90 backdrop-blur border border-white shadow-[0_8px_32px_rgba(0,0,0,0.08)] rounded-[1.25rem] overflow-hidden mb-6 mr-6"
                  nodeBorderRadius={12}
                  nodeStrokeColor="rgba(0,0,0,0.05)"
                  nodeStrokeWidth={2}
                />
              </ReactFlow>
            </div>
            
            {/* Properties Editor Panel (Flex sidebar, NO absolute) */}
            {editingNode && (
              <div className="w-[420px] bg-white z-20 flex flex-col shrink-0 animate-in slide-in-from-right-8 duration-300 ease-out shadow-[-10px_0_40px_rgba(0,0,0,0.05)] border-l border-base-700/50">
                <div className="flex flex-col items-start px-8 py-6 border-b border-base-950/20 bg-white z-10 relative shadow-sm shrink-0">
                  <div className="w-full flex items-center justify-between font-bold text-base-100 mb-1">
                    <div className="flex items-center gap-4">
                      <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shadow-sm border border-white/50 bg-white ${NODE_COLORS[editingNode.type as NodeType]?.iconBg || 'text-base-600'}`}>
                        {NODE_ICONS[editingNode.type as NodeType]}
                      </div>
                      <span className="uppercase tracking-widest text-[13px] font-black text-base-500">{nodeLabel(editingNode.type || '')} Settings</span>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => setNodes(ns => ns.filter(n => n.id !== editingNode.id))} className="w-10 h-10 flex items-center justify-center rounded-xl bg-red-50 text-red-500 hover:bg-red-500 hover:text-white transition-all shadow-sm" title="Delete Node">
                        <Trash2 size={18} className="stroke-[2.5px]"/>
                      </button>
                      <button onClick={() => setEditingNodeId(null)} className="w-10 h-10 flex items-center justify-center rounded-xl bg-base-950 text-base-400 hover:text-base-100 hover:bg-base-200 transition-colors border border-base-700/50 shadow-sm" title="Close Panel">
                        <X size={20} className="stroke-[2.5px]"/>
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto px-8 py-8 space-y-8 bg-base-950/10">
                {/* Trigger Fields */}
                {editingNode.type === 'trigger' && (
                  <div className="space-y-5">
                    <div>
                      <label className="text-[10px] font-black text-base-400 block mb-2 uppercase tracking-[0.1em]">When user sends...</label>
                      <select className="input text-sm w-full font-bold shadow-sm transition-shadow h-11 bg-white border-base-200 focus:border-brand-500 focus:ring-brand-500 rounded-xl px-3" value={editingNode.data.triggerType as string || 'keyword'}
                        onChange={e => updateNodeData(editingNode.id, { triggerType: e.target.value })}>
                        <option value="any">Any message</option>
                        <option value="keyword">Contains keyword</option>
                        <option value="exact">Exact match</option>
                        <option value="starts_with">Starts with</option>
                        <option value="keywords">Any of keywords</option>
                        <option value="regex">Regex pattern</option>
                      </select>
                    </div>
                    {editingNode.data.triggerType !== 'any' && (
                      <div className="pt-2 animate-fade-in">
                        <label className="text-[10px] font-black text-base-400 block mb-2 uppercase tracking-[0.1em]">
                          {editingNode.data.triggerType === 'keywords' ? 'Keywords (comma separated)' : 'Target Value'}
                        </label>
                        <input className="input text-sm w-full font-bold shadow-sm h-11 bg-white border-base-200 focus:border-brand-500 focus:ring-brand-500 rounded-xl px-4" value={(editingNode.data.keyword as string) || ''}
                          onChange={e => updateNodeData(editingNode.id, { keyword: e.target.value })}
                          placeholder={editingNode.data.triggerType === 'regex' ? '^hello.*$' : 'e.g. hello'} />
                      </div>
                    )}
                  </div>
                )}

                {/* Response specific */}
                {editingNode.type === 'response' && (
                  <div>
                    <label className="text-[10px] font-black text-base-400 block mb-2 uppercase tracking-[0.1em]">Text to Reply</label>
                    <textarea className="input text-sm h-48 w-full resize-none font-medium shadow-sm bg-white border-base-200 focus:border-brand-500 focus:ring-brand-500 rounded-xl p-4 leading-relaxed" value={(editingNode.data.text as string) || ''}
                      onChange={e => updateNodeData(editingNode.id, { text: e.target.value })}
                      placeholder="Type your automated response here...&#10;&#10;Hi {{name}}!" />
                    <div className="mt-3 bg-brand-50/50 border border-brand-200 p-3.5 rounded-xl shadow-sm">
                      <p className="text-[11px] font-semibold text-brand-700 flex items-start gap-1">
                        <span className="text-brand-500 mt-px">💡</span> <span className="flex-1">Use <code className="bg-white px-1.5 py-0.5 rounded border border-brand-200 text-brand-600 mx-0.5 font-bold shadow-sm">&#123;&#123;name&#125;&#125;</code> for contact's name, or <code className="bg-white px-1.5 py-0.5 rounded border border-brand-200 text-brand-600 mx-0.5 font-bold shadow-sm">&#123;&#123;message&#125;&#125;</code> for their prompt.</span>
                      </p>
                    </div>
                  </div>
                )}

                {/* Condition specific */}
                {editingNode.type === 'condition' && (
                  <div className="space-y-5">
                    <div>
                      <label className="text-[10px] font-black text-base-400 block mb-2 uppercase tracking-[0.1em]">Variable to Check</label>
                      <input className="input text-sm w-full font-bold shadow-sm h-11 bg-white border-base-200 focus:border-amber-500 focus:ring-amber-500 rounded-xl px-4" value={(editingNode.data.variable as string) || 'lastInput'}
                        onChange={e => updateNodeData(editingNode.id, { variable: e.target.value })}
                        placeholder="e.g. lastInput, user.name" />
                    </div>
                    <div>
                      <label className="text-[10px] font-black text-base-400 block mb-2 uppercase tracking-[0.1em]">Condition</label>
                      <select className="input text-sm w-full font-bold shadow-sm transition-shadow h-11 bg-white border-base-200 focus:border-amber-500 focus:ring-amber-500 rounded-xl px-3" value={(editingNode.data.operator as string) || 'equals'}
                        onChange={e => updateNodeData(editingNode.id, { operator: e.target.value })}>
                        <option value="equals">Equals (==)</option>
                        <option value="not_equals">Does Not Equal (!=)</option>
                        <option value="contains">Contains (has)</option>
                        <option value="not_contains">Does Not Contain</option>
                        <option value="starts_with">Starts With</option>
                        <option value="ends_with">Ends With</option>
                        <option value="exists">Exists / Is Not Empty</option>
                      </select>
                    </div>
                    {editingNode.data.operator !== 'exists' && (
                      <div className="pt-2 animate-fade-in">
                        <label className="text-[10px] font-black text-base-400 block mb-2 uppercase tracking-[0.1em]">Value to Compare</label>
                        <input className="input text-sm w-full font-bold shadow-sm h-11 bg-white border-base-200 focus:border-amber-500 focus:ring-amber-500 rounded-xl px-4" value={(editingNode.data.value as string) || ''}
                          onChange={e => updateNodeData(editingNode.id, { value: e.target.value })}
                          placeholder="e.g. yes" />
                      </div>
                    )}
                    <div className="bg-amber-50/50 border border-amber-200/60 p-4 rounded-xl shadow-sm mt-4">
                      <p className="text-[11px] text-amber-700 font-semibold leading-relaxed flex items-start gap-1.5">
                        <GitMerge size={14} className="mt-0.5 shrink-0" />
                        <span>Connect Yes for a match and No for a non-match. The bot stops on a path with no connection.</span>
                      </p>
                    </div>
                  </div>
                )}

                {/* Delay specific */}
                {editingNode.type === 'wait_reply' && (
                  <div className="space-y-3">
                    <label className="block text-sm font-semibold">Save customer reply as
                      <input className="input mt-1 w-full" value={String(editingNode.data.variable ?? '')}
                        onChange={event => updateNodeData(editingNode.id, { variable: event.target.value })} placeholder="orderNumber" />
                    </label>
                    <p className="text-xs text-base-400">Place this block after a question. The next customer message is saved here and can be checked in a condition or inserted in a reply with <code>{'{{orderNumber}}'}</code>.</p>
                  </div>
                )}
                {editingNode.type === 'delay' && (
                  <div>
                    <label className="text-[10px] font-black text-base-400 block mb-3 uppercase tracking-[0.1em]">Wait duration</label>
                    <div className="flex items-center gap-4 bg-white p-4 rounded-xl border border-base-200 shadow-sm">
                      <input type="range" className="flex-1 accent-purple-500 h-2 bg-base-950 rounded-lg appearance-none cursor-pointer" min={1} max={60} step={1}
                        value={(editingNode.data.seconds as number) || 2}
                        onChange={e => updateNodeData(editingNode.id, { seconds: +e.target.value })} />
                      <span className="text-lg font-bold text-purple-700 bg-purple-50 px-3 py-1 rounded-lg border border-purple-200 shadow-[0_2px_8px_rgba(168,85,247,0.15)] min-w-[3rem] text-center">
                        {(editingNode.data.seconds as number) || 2}s
                      </span>
                    </div>
                  </div>
                )}

                {/* Existing API block */}
                {editingNode.type === 'api' && (
                  <div className="space-y-5">
                    <p className="text-sm text-amber-700">This block is unsupported. Remove it from the connected workflow before activating the bot.</p>
                    <div>
                      <label className="text-[10px] font-black text-base-400 block mb-2 uppercase tracking-[0.1em]">HTTP Method</label>
                      <select className="input text-sm w-full font-bold shadow-sm transition-shadow h-11 bg-white border-base-200 focus:border-cyan-500 focus:ring-cyan-500 rounded-xl px-3" value={editingNode.data.method as string || 'GET'}
                        onChange={e => updateNodeData(editingNode.id, { method: e.target.value })}>
                        <option value="GET">GET</option>
                        <option value="POST">POST</option>
                        <option value="PUT">PUT</option>
                        <option value="DELETE">DELETE</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] font-black text-base-400 block mb-2 uppercase tracking-[0.1em]">Endpoint URL</label>
                      <input type="url" className="input text-sm w-full font-bold shadow-sm h-11 bg-white border-base-200 focus:border-cyan-500 focus:ring-cyan-500 rounded-xl px-4" value={(editingNode.data.url as string) || ''}
                        onChange={e => updateNodeData(editingNode.id, { url: e.target.value })}
                        placeholder="https://api.example.com/data" />
                    </div>
                  </div>
                )}

                {/* AI Assistant */}
                {editingNode.type === 'ai' && (
                  <div>
                    <label className="text-[10px] font-black text-base-400 block mb-2 uppercase tracking-[0.1em]">AI Instructions (System Prompt)</label>
                    <textarea className="input text-sm h-48 w-full resize-none font-medium shadow-sm bg-white border-base-200 focus:border-pink-500 focus:ring-pink-500 rounded-xl p-4 leading-relaxed" value={(editingNode.data.prompt as string) || ''}
                      onChange={e => updateNodeData(editingNode.id, { prompt: e.target.value })}
                      placeholder="You are a helpful assistant..." />
                    <div className="mt-3 bg-pink-50 border border-pink-200 p-3.5 rounded-xl shadow-[0_2px_8px_rgba(236,72,153,0.1)]">
                      <p className="text-[11px] font-semibold text-pink-700 flex items-start gap-1">
                        <span className="text-pink-500 mt-px">✨</span> <span className="flex-1">This block is unsupported. Remove it from the connected workflow before activating the bot.</span>
                      </p>
                    </div>
                  </div>
                )}
                
                {editingNode.type === 'end' && (
                  <div className="text-center p-6 border-2 border-dashed border-rose-200 bg-rose-50/50 rounded-xl shadow-inner mt-4">
                    <CircleDot size={36} className="mx-auto text-rose-500 mb-4 stroke-[2px]" />
                    <p className="text-sm text-rose-700 font-extrabold tracking-tight">Flow Terminator</p>
                    <p className="text-xs text-rose-600/80 mt-1 font-medium leading-relaxed">Stops execution and releases the chat to human agents.</p>
                  </div>
                )}

              </div>
            </div>
          )}
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center bg-white relative overflow-hidden">
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-40">
            <div className="w-[800px] h-[800px] bg-brand-200/50 rounded-full blur-[120px]" />
          </div>
          <div className="w-24 h-24 rounded-[2rem] bg-white shadow-xl shadow-brand-500/10 border border-brand-100 flex items-center justify-center mb-10 relative z-10 md:-rotate-3 transition-transform duration-700 hover:md:rotate-0 hover:scale-110">
            <GitMerge size={44} className="text-brand-500" />
          </div>
          <h2 className="text-[28px] font-extrabold text-base-100 mb-4 relative z-10 tracking-tight">Visual Automation Builder</h2>
          <p className="text-base w-[480px] text-center mb-10 font-medium text-base-400 relative z-10 leading-relaxed">
            Create completely automated messaging journeys without writing any code. Drag and drop triggers, responses, and logic onto the canvas.
          </p>
          <button 
            onClick={() => openCreate('custom')} 
            className="btn-primary shadow-xl shadow-brand-500/20 px-8 py-4 text-[15px] font-bold rounded-2xl relative z-10 hover:-translate-y-1 transition-all"
          >
            <Plus size={20} /> Add a chatbot
          </button>
        </div>
      )}
    </div>
  )
}
