import { useEffect, useRef, useState } from 'react'
import { testFlow, type FlowNode, type FlowEdge } from '../../electron/services/flow-rules'

export default function ChatbotTest({ graph, onClose }: { graph: { nodes: FlowNode[]; edges: FlowEdge[] }; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [name, setName] = useState('')
  const [message, setMessage] = useState('')
  const [messages, setMessages] = useState<string[]>([])
  const [result, setResult] = useState<ReturnType<typeof testFlow> | null>(null)
  const [error, setError] = useState('')

  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal() }, [])

  const run = (event: React.FormEvent) => {
    event.preventDefault()
    if (!message.trim()) return
    const next = result?.waiting ? [...messages, message.trim()] : [message.trim()]
    setError('')
    try {
      setResult(testFlow(graph.nodes, graph.edges, next, name.trim()))
      setMessages(next)
      setMessage('')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure))
    }
  }

  return (
    <dialog ref={dialog} onCancel={event => { event.preventDefault(); onClose() }} aria-labelledby="chatbot-test-title"
      className="m-auto max-h-[85vh] w-[calc(100%-2rem)] max-w-xl overflow-auto rounded-xl bg-white p-6 shadow-xl backdrop:bg-black/50">
      <form onSubmit={run} className="space-y-4">
        <div>
          <h2 id="chatbot-test-title" className="text-xl font-bold">Test chatbot</h2>
          <p className="text-sm text-slate-600">Test the current canvas with sample messages. The preview runs locally without contacting WhatsApp.</p>
        </div>
        <label className="block text-sm">Sample customer name
          <input className="input mt-1 w-full" value={name} disabled={result?.waiting} onChange={event => setName(event.target.value)} />
        </label>
        {result?.turns.map((steps, index) => (
          <section key={index} className="space-y-2 rounded-lg border border-slate-200 p-3 text-sm" aria-label={`Test turn ${index + 1}`}>
            <h3 className="break-words font-semibold">{messages[index]}</h3>
            <ul className="space-y-1">
              {steps.map((step, position) => (
                <li key={position} className="whitespace-pre-wrap break-words">
                  {step.kind === 'reply' ? <><strong>Bot reply</strong> <span>{step.text}</span></>
                    : step.kind === 'delay' ? <span>Delay · {step.seconds}s (simulated)</span>
                    : <span>{step.kind === 'trigger' ? 'Trigger · ' : step.kind === 'condition' ? 'Condition · ' : ''}{step.detail}</span>}
                </li>
              ))}
            </ul>
          </section>
        ))}
        <label className="block text-sm">{result?.waiting ? 'Next customer reply' : 'Sample customer message'}
          <textarea className="input mt-1 w-full" rows={2} value={message} onChange={event => setMessage(event.target.value)} />
        </label>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          {result && <button type="button" className="btn-secondary" onClick={() => { setMessages([]); setResult(null); setMessage(''); setError('') }}>Reset test</button>}
          <button type="button" className="btn-secondary" onClick={onClose}>Close</button>
          <button type="submit" className="btn-primary" disabled={!message.trim()}>{result?.waiting ? 'Test next reply' : 'Run test'}</button>
        </div>
      </form>
    </dialog>
  )
}
