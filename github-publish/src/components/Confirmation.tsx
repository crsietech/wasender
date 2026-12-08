import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'

const ConfirmContext = createContext<((message: string, action?: string) => Promise<boolean>) | null>(null)

export function ConfirmationProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<{ message: string; action: string } | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const resolveRequest = useRef<((confirmed: boolean) => void) | null>(null)

  const confirm = useCallback((message: string, action = 'Delete') => new Promise<boolean>(resolve => {
    if (resolveRequest.current) {
      resolve(false)
      return
    }
    resolveRequest.current = resolve
    setRequest({ message, action })
  }), [])

  const finish = (confirmed: boolean) => {
    const resolve = resolveRequest.current
    if (!resolve) return
    resolveRequest.current = null
    dialog.current?.close()
    setRequest(null)
    resolve(confirmed)
  }

  useEffect(() => {
    if (request && dialog.current && !dialog.current.open) dialog.current.showModal()
  }, [request])

  useEffect(() => () => {
    resolveRequest.current?.(false)
    resolveRequest.current = null
  }, [])

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <dialog
        ref={dialog}
        aria-label="Confirm action"
        aria-describedby="confirm-action-message"
        onCancel={event => { event.preventDefault(); finish(false) }}
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-xl border border-base-700 bg-white p-5 text-base-100 shadow-xl backdrop:bg-slate-950/50"
      >
        {request && (
          <>
            <p id="confirm-action-message" className="text-sm">{request.message}</p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => finish(false)}>Cancel</button>
              <button type="button" className="btn-danger" onClick={() => finish(true)}>{request.action}</button>
            </div>
          </>
        )}
      </dialog>
    </ConfirmContext.Provider>
  )
}

export function useConfirmAction() {
  const confirm = useContext(ConfirmContext)
  if (!confirm) throw new Error('Missing confirmation provider.')
  return confirm
}
