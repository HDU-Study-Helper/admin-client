import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react'
import { cn } from '@/lib/utils'

type ToastTone = 'default' | 'success' | 'error'
type ToastItem = { id: number; message: string; tone: ToastTone }

const ToastCtx = createContext<(msg: string, tone?: ToastTone) => void>(() => {})

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const push = useCallback((message: string, tone: ToastTone = 'default') => {
    const id = Date.now() + Math.random()
    setItems((prev) => [...prev.slice(-3), { id, message, tone }])
    setTimeout(() => setItems((prev) => prev.filter((x) => x.id !== id)), 4200)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 w-80 max-w-[calc(100vw-2rem)] pointer-events-none">
        {items.map((t) => (
          <div
            key={t.id}
            className={cn(
              'pointer-events-auto flex items-start gap-2.5 rounded-lg border bg-card px-3.5 py-2.5 text-sm shadow-lg animate-fade-up',
              t.tone === 'error' && 'border-red-200 bg-red-50 text-red-800',
              t.tone === 'success' && 'border-emerald-200 bg-emerald-50 text-emerald-800',
            )}
          >
            {t.tone === 'success' ? (
              <CheckCircle2 className="size-4 shrink-0 mt-0.5 text-emerald-600" />
            ) : t.tone === 'error' ? (
              <AlertCircle className="size-4 shrink-0 mt-0.5 text-red-600" />
            ) : (
              <Info className="size-4 shrink-0 mt-0.5 text-blue-600" />
            )}
            <span className="flex-1 leading-snug">{t.message}</span>
            <button
              type="button"
              onClick={() => setItems((prev) => prev.filter((x) => x.id !== t.id))}
              className="text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="size-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

export function useToast() {
  return useContext(ToastCtx)
}
