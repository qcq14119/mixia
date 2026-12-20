import { createPortal } from 'react-dom'
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'

type ToastKind = 'success' | 'error' | 'info'

interface ToastItem {
  id: number
  kind: ToastKind
  message: string
}

interface ToastApi {
  show: (message: string, kind?: ToastKind) => void
  success: (message: string) => void
  error: (message: string) => void
  info: (message: string) => void
}

const ToastContext = createContext<ToastApi | null>(null)

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast 必须在 ToastProvider 内使用')
  return ctx
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const idRef = useRef(0)

  const remove = useCallback((id: number) => {
    setItems((list) => list.filter((t) => t.id !== id))
  }, [])

  const show = useCallback(
    (message: string, kind: ToastKind = 'info') => {
      const id = ++idRef.current
      setItems((list) => [...list.slice(-1), { id, kind, message }])
      setTimeout(() => remove(id), 2200)
    },
    [remove],
  )

  const api: ToastApi = {
    show,
    success: (m) => show(m, 'success'),
    error: (m) => show(m, 'error'),
    info: (m) => show(m, 'info'),
  }

  return (
    <ToastContext.Provider value={api}>
      {children}
      {createPortal(
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed top-3 sm:top-auto sm:bottom-5 left-1/2 z-[100] flex -translate-x-1/2 flex-col items-center gap-2"
        >
          {items.map((t) => (
            <div
              key={t.id}
              className={
                'pointer-events-none rounded-lg px-4 py-2 text-sm shadow-lg ring-1 ' +
                (t.kind === 'success'
                  ? 'bg-emerald-600 text-white ring-emerald-700'
                  : t.kind === 'error'
                    ? 'bg-rose-600 text-white ring-rose-700'
                    : 'bg-slate-800 text-white ring-slate-900')
              }
            >
              {t.message}
            </div>
          ))}
        </div>,
        document.querySelector('dialog[open]') || document.body,
      )}
    </ToastContext.Provider>
  )
}
