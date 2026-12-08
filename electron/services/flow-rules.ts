export interface FlowNode {
  id: string
  type?: string
  data: Record<string, any>
  nextNodeId?: string
  branches?: Array<{ condition: string; value: string; nodeId: string }>
}

export interface FlowEdge {
  source: string
  target: string
  sourceHandle?: string | null
}

export interface WaitingReply {
  nodeId: string
  variable: string
  variables: Record<string, string>
}

function nextNode(node: FlowNode, edges: FlowEdge[]) {
  return edges.find(edge => edge.source === node.id)?.target ?? node.nextNodeId
}

function conditionNext(node: FlowNode, edges: FlowEdge[], value: string) {
  const outgoing = edges.filter(edge => edge.source === node.id)
  const fallback = outgoing.find(edge => !edge.sourceHandle)?.target ?? node.nextNodeId
  const explicitBranches = outgoing.some(edge => edge.sourceHandle === 'yes' || edge.sourceHandle === 'no')
  if (!explicitBranches && node.branches?.length) {
    const branch = node.branches.find(branch => matches(branch.condition, value, branch.value))
    return { next: branch?.nodeId ?? fallback, detail: branch ? `${branch.condition} "${branch.value}" matched` : 'No branch matched' }
  }
  const passed = !node.data.operator || matches(node.data.operator, value, node.data.value ?? '')
  const next = passed
    ? outgoing.find(edge => edge.sourceHandle === 'yes')?.target ?? fallback
    : outgoing.find(edge => edge.sourceHandle === 'no')?.target
  const comparison = node.data.operator === 'exists' ? 'exists' : `${node.data.operator || 'always'} "${node.data.value ?? ''}"`
  return { next, detail: `${comparison} → ${passed ? 'Yes' : 'No'}` }
}

function matches(operator: string, input: string, target: string) {
  const value = input.trim().toLowerCase()
  const expected = target.trim().toLowerCase()
  switch (operator) {
    case 'equals': return value === expected
    case 'not_equals': return value !== expected
    case 'contains': return value.includes(expected)
    case 'not_contains': return !value.includes(expected)
    case 'starts_with': return value.startsWith(expected)
    case 'ends_with': return value.endsWith(expected)
    case 'exists': return Boolean(value)
    case 'regex': return new RegExp(target, 'i').test(input)
    default: return false
  }
}

function matchesTrigger(node: FlowNode, message: string) {
  const { triggerType, keyword = '', keywords } = node.data
  if (triggerType === 'any') return true
  if (triggerType === 'keywords') {
    const options: string[] = Array.isArray(keywords) ? keywords : keyword.split(',')
    return options.some(option => option.trim() && matches('contains', message, option))
  }
  const operator = triggerType === 'keyword' ? 'contains' : triggerType === 'exact' ? 'equals' : triggerType
  return Boolean(keyword.trim()) && matches(operator, message, keyword)
}

export function validateFlow(nodes: FlowNode[], edges: FlowEdge[]) {
  const triggers = nodes.filter(node => node.type === 'trigger')
  if (triggers.length !== 1) throw new Error('Add exactly one trigger before activating this bot.')
  const trigger = triggers[0]
  if (!['any', 'keyword', 'keywords', 'exact', 'starts_with', 'regex'].includes(trigger.data.triggerType)) {
    throw new Error('Choose a trigger type.')
  }
  const keyword = typeof trigger.data.keyword === 'string' ? trigger.data.keyword.trim() : ''
  const keywords = Array.isArray(trigger.data.keywords) ? trigger.data.keywords : keyword.split(',')
  if (trigger.data.triggerType === 'keywords' ? !keywords.some((word: string) => word.trim())
    : trigger.data.triggerType !== 'any' && !keyword) {
    throw new Error('Enter the trigger keyword or pattern.')
  }
  if (trigger.data.triggerType === 'regex') {
    try { new RegExp(trigger.data.keyword, 'i') }
    catch { throw new Error('Enter a valid trigger pattern.') }
  }

  const byId = new Map(nodes.map(node => [node.id, node]))
  const visited = new Set<string>()
  const visiting = new Set<string>()
  let hasReply = false
  function visit(id: string) {
    if (visiting.has(id)) throw new Error('Remove the loop in this workflow before activating it.')
    if (visited.has(id)) return
    const node = byId.get(id)
    if (!node) throw new Error('Reconnect the workflow blocks before activating this bot.')
    if (!['trigger', 'condition', 'response', 'delay', 'wait_reply', 'end'].includes(node.type || '')) {
      throw new Error('Remove unsupported AI or API blocks from the active workflow.')
    }
    if (node.type === 'response') {
      if (!node.data.text?.trim()) throw new Error('Enter text for each connected reply.')
      hasReply = true
    }
    if (node.type === 'wait_reply') {
      const variable = node.data.variable
      if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(variable || '') || ['message', 'jid', 'accountId', 'name', 'lastInput', 'constructor', 'prototype'].includes(variable)) {
        throw new Error('Choose a variable for the customer reply, such as orderNumber.')
      }
      if (!nextNode(node, edges)) throw new Error('Connect the wait-for-reply block to the next step.')
    }

    visiting.add(id)
    if (node.type !== 'end') {
      const outgoing = edges.filter(edge => edge.source === id)
      if (node.type === 'condition') {
        const handles = outgoing.map(edge => edge.sourceHandle || 'yes')
        if (handles.some(handle => handle !== 'yes' && handle !== 'no') || new Set(handles).size !== handles.length) {
          throw new Error('Connect at most one block to each Yes or No path.')
        }
        for (const edge of outgoing) visit(edge.target)
        if (!outgoing.some(edge => !edge.sourceHandle || edge.sourceHandle === 'yes') && node.nextNodeId) {
          visit(node.nextNodeId)
        }
        if (!outgoing.some(edge => edge.sourceHandle)) {
          for (const branch of node.branches ?? []) visit(branch.nodeId)
        }
      } else {
        if (outgoing.length > 1) throw new Error('Use one outgoing connection per block.')
        const next = nextNode(node, edges)
        if (next) visit(next)
      }
    }
    visiting.delete(id)
    visited.add(id)
  }

  visit(trigger.id)
  if (!hasReply) throw new Error('Connect a reply to the trigger before activating this bot.')
}

type FlowStep = { nodeId: string } & (
  { kind: 'reply'; text: string } |
  { kind: 'delay'; seconds: number } |
  { kind: 'trigger'; matched: boolean; detail: string } |
  { kind: 'condition' | 'capture' | 'wait'; detail: string }
)

export function* runFlowTurn(
  nodes: FlowNode[], edges: FlowEdge[], input: { message: string; name: string; jid: string; accountId: string }, waiting?: WaitingReply,
): Generator<FlowStep, WaitingReply | undefined> {
  const variables = Object.assign(Object.create(null) as Record<string, string>,
    waiting?.variables ?? { ...input, name: input.name || 'there' }, { lastInput: input.message })
  let current: string | undefined
  if (waiting) {
    variables[waiting.variable] = input.message
    current = waiting.nodeId
    yield { kind: 'capture', nodeId: current, detail: `Saved reply as ${waiting.variable}` }
  } else {
    const trigger = nodes.find(node => node.type === 'trigger')
    if (!trigger) return
    const matched = matchesTrigger(trigger, input.message)
    const rule = [trigger.data.triggerType, (trigger.data.keywords || trigger.data.keyword || '').toString()].filter(Boolean).join(' · ')
    yield { kind: 'trigger', nodeId: trigger.id, matched, detail: `${rule} → ${matched ? 'Matched' : 'No match'}` }
    if (!matched) return
    current = nextNode(trigger, edges)
  }

  const visited = new Set<string>()
  const byId = new Map(nodes.map(node => [node.id, node]))
  while (current) {
    if (visited.has(current)) throw new Error('Workflow contains a loop.')
    visited.add(current)
    const node = byId.get(current)
    if (!node) throw new Error('Workflow points to a missing block.')
    const next = nextNode(node, edges)
    switch (node.type) {
      case 'response': {
        const template: string = node.data.text || ''
        const text = template.replace(/\{\{(\w+)\}\}/g, (placeholder, variable: string) => variables[variable] ?? placeholder)
        if (text.trim()) yield { kind: 'reply', nodeId: node.id, text }
        break
      }
      case 'condition': {
        const variable = node.data.variable || 'lastInput'
        const value = variables[variable] ?? ''
        const outcome = conditionNext(node, edges, value)
        yield { kind: 'condition', nodeId: node.id, detail: `${variable} ("${value}") · ${outcome.detail}` }
        current = outcome.next
        continue
      }
      case 'delay':
        yield { kind: 'delay', nodeId: node.id, seconds: Math.min(60, Math.max(1, Number(node.data.seconds) || 1)) }
        break
      case 'wait_reply':
        if (!next) throw new Error('Connect the wait-for-reply block to the next step.')
        yield { kind: 'wait', nodeId: node.id, detail: `Waiting for a reply to save as ${node.data.variable}` }
        return { nodeId: next, variable: node.data.variable, variables }
      case 'end':
        return
      default:
        throw new Error('Unsupported chatbot block.')
    }
    current = next
  }
}

export function testFlow(nodes: FlowNode[], edges: FlowEdge[], messages: string[], name: string) {
  validateFlow(nodes, edges)
  const turns: FlowStep[][] = []
  let waiting: WaitingReply | undefined
  for (const message of messages) {
    if (isStopReply(message)) {
      turns.push([{ kind: 'trigger', nodeId: '', matched: false, detail: 'STOP is handled as a campaign opt-out.' }])
      continue
    }
    const steps: FlowStep[] = []
    const turn = runFlowTurn(nodes, edges, { message, name, jid: 'test-contact', accountId: 'test-account' }, waiting)
    let step = turn.next()
    while (step.done !== true) {
      steps.push(step.value)
      step = turn.next()
    }
    waiting = step.value
    turns.push(steps)
  }
  return { turns, waiting: Boolean(waiting) }
}

export function isStopReply(message: string) {
  return /^stop[.!]*$/i.test(message.trim())
}

