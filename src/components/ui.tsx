import { createContext, useCallback, useContext, useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { CloseIcon, SearchIcon, WarningIcon } from './icons'
import { useSlidingMark } from './motion'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'quiet' | 'danger'; small?: boolean }

export function Button({ variant, small, className = '', type = 'button', ...rest }: ButtonProps) {
  const classes = ['button', variant && `button-${variant}`, small && 'button-small', className].filter(Boolean).join(' ')
  return <button type={type} className={classes} {...rest} />
}

// An icon alone needs a name for screen readers and the tooltip
export function IconButton({ label, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" className={`icon-button ${className}`} aria-label={label} title={label} {...rest} />
}

export function Checkbox({ checked, onChange, hint, disabled, children }: { checked: boolean; onChange: (checked: boolean) => void; hint?: ReactNode; disabled?: boolean; children: ReactNode }) {
  return (
    <label className="checkbox">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
      {hint && <span className="checkbox-hint">{hint}</span>}
    </label>
  )
}

export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: ReactNode }[]; onChange: (value: T) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useSlidingMark(ref, '[aria-pressed="true"]', value)
  return (
    <div ref={ref} className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" className="segment" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          <span className="mark" />
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function SearchInput({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) {
  return (
    <div className="search">
      <SearchIcon size={16} />
      <input className="input" type="search" value={value} placeholder={placeholder} aria-label={placeholder} onChange={(e) => onChange(e.target.value)} />
    </div>
  )
}

export function Notice({ tone = 'warning', children }: { tone?: 'warning' | 'error'; children: ReactNode }) {
  return (
    <div className={`notice notice-${tone}`} role={tone === 'error' ? 'alert' : undefined}>
      <WarningIcon />
      <div>{children}</div>
    </div>
  )
}

export function ProgressBar({ done, total, label }: { done: number; total: number; label: string }) {
  const percent = total ? Math.min(100, Math.round((done / total) * 100)) : 0
  return (
    <div className="progress-track" role="progressbar" aria-label={label} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
      <div className="progress-fill" style={{ transform: `scaleX(${percent / 100})` }} />
    </div>
  )
}

export function EmptyState({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      <p>{children}</p>
      {action}
    </div>
  )
}

// Rendered only while open; Escape and clicking outside close it
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onMouseDown={(e) => {
        if (e.target !== ref.current) return
        const box = ref.current.getBoundingClientRect()
        if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) onClose()
      }}
    >
      <h2>{title}</h2>
      {children}
    </dialog>
  )
}

type Toast = { id: number; message: string; action?: { label: string; run: () => void }; leaving?: boolean }
const ToastContext = createContext<(message: string, action?: Toast['action']) => void>(() => {})

// toast('Dataset deleted', { label: 'Undo', run: … })
export const useToast = () => useContext(ToastContext)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const nextId = useRef(1)
  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.map((t) => (t.id === id ? { ...t, leaving: true } : t)))
    // As long as .toast-leaving takes
    setTimeout(() => setToasts((current) => current.filter((t) => t.id !== id)), 160)
  }, [])
  const show = useCallback(
    (message: string, action?: Toast['action']) => {
      const id = nextId.current++
      setToasts((current) => [...current.slice(-2), { id, message, action }])
      // Longer when there's something to undo
      setTimeout(() => dismiss(id), action ? 9000 : 4500)
    },
    [dismiss]
  )
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="toasts" role="status">
        {toasts.map((t) => (
          <div key={t.id} className={t.leaving ? 'toast toast-leaving' : 'toast'}>
            <span>{t.message}</span>
            {t.action && (
              <Button
                small
                onClick={() => {
                  t.action?.run()
                  dismiss(t.id)
                }}
              >
                {t.action.label}
              </Button>
            )}
            <IconButton label="Dismiss" onClick={() => dismiss(t.id)}>
              <CloseIcon size={15} />
            </IconButton>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
