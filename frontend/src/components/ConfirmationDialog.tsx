import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react"
import { AlertTriangle, X } from "lucide-react"

import { AccessibleDialog } from "@/components/AccessibleDialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

export type ConfirmationRequest = {
  title: string
  description: string
  confirmLabel?: string
  tone?: "default" | "danger"
}

type PendingConfirmation = ConfirmationRequest & {
  kind: "confirmation"
  resolve: (confirmed: boolean) => void
}

export type TextPromptRequest = {
  title: string
  description: string
  label: string
  initialValue?: string
  placeholder?: string
  confirmLabel?: string
  inputMode?: "text" | "numeric" | "decimal"
  validate?: (value: string) => string | null
}

type PendingTextPrompt = TextPromptRequest & {
  kind: "text-prompt"
  resolve: (value: string | null) => void
}

type Confirm = (request: ConfirmationRequest) => Promise<boolean>
type TextPrompt = (request: TextPromptRequest) => Promise<string | null>
type PendingDialog = PendingConfirmation | PendingTextPrompt

const ConfirmationContext = createContext<{ confirm: Confirm; prompt: TextPrompt } | null>(null)

export function ConfirmationProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<PendingDialog | null>(null)
  const [input, setInput] = useState("")
  const [validationError, setValidationError] = useState("")
  const pendingRef = useRef<PendingDialog | null>(null)

  const cancelPending = useCallback((current: PendingDialog | null) => {
    if (!current) return
    if (current.kind === "confirmation") current.resolve(false)
    else current.resolve(null)
  }, [])

  const close = useCallback(() => {
    const current = pendingRef.current
    if (!current) return
    pendingRef.current = null
    setPending(null)
    setInput("")
    setValidationError("")
    cancelPending(current)
  }, [cancelPending])

  const accept = useCallback(() => {
    const current = pendingRef.current
    if (!current) return
    if (current.kind === "text-prompt") {
      const value = input.trim()
      const error = current.validate?.(value) ?? (!value ? `${current.label}不能为空` : null)
      if (error) {
        setValidationError(error)
        return
      }
      pendingRef.current = null
      setPending(null)
      setInput("")
      setValidationError("")
      current.resolve(value)
      return
    }
    pendingRef.current = null
    setPending(null)
    current.resolve(true)
  }, [input])

  const confirm = useCallback<Confirm>((request) => {
    cancelPending(pendingRef.current)
    return new Promise<boolean>((resolve) => {
      const next: PendingConfirmation = { ...request, kind: "confirmation", resolve }
      pendingRef.current = next
      setPending(next)
      setInput("")
      setValidationError("")
    })
  }, [cancelPending])

  const prompt = useCallback<TextPrompt>((request) => {
    cancelPending(pendingRef.current)
    return new Promise<string | null>((resolve) => {
      const next: PendingTextPrompt = { ...request, kind: "text-prompt", resolve }
      pendingRef.current = next
      setPending(next)
      setInput(request.initialValue ?? "")
      setValidationError("")
    })
  }, [cancelPending])

  useEffect(() => () => {
    cancelPending(pendingRef.current)
    pendingRef.current = null
  }, [cancelPending])

  return (
    <ConfirmationContext.Provider value={{ confirm, prompt }}>
      {children}
      {pending && (
        <AccessibleDialog
          ariaLabel={pending.title}
          className="confirmation-dialog"
          onClose={close}
        >
          <header>
            <div>
              <p className="page-eyebrow">Confirm operation</p>
              <h2>{pending.title}</h2>
            </div>
            <Button variant="ghost" size="icon" aria-label="关闭确认" onClick={close}><X /></Button>
          </header>
          <div className={`confirmation-copy${pending.kind === "confirmation" && pending.tone === "danger" ? " is-danger" : ""}`}>
            <span aria-hidden="true"><AlertTriangle /></span>
            <p>{pending.description}</p>
          </div>
          {pending.kind === "text-prompt" && (
            <label className="confirmation-input">
              <span>{pending.label}</span>
              <Input
                autoFocus
                inputMode={pending.inputMode ?? "text"}
                value={input}
                placeholder={pending.placeholder}
                aria-invalid={Boolean(validationError)}
                aria-describedby={validationError ? "confirmation-input-error" : undefined}
                onChange={(event) => {
                  setInput(event.target.value)
                  if (validationError) setValidationError("")
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault()
                    accept()
                  }
                }}
              />
              {validationError && <small id="confirmation-input-error" role="alert">{validationError}</small>}
            </label>
          )}
          <footer>
            <Button variant="outline" onClick={close}>取消</Button>
            <Button autoFocus={pending.kind === "confirmation"} variant={pending.kind === "confirmation" && pending.tone === "danger" ? "destructive" : "default"} onClick={accept}>
              {pending.confirmLabel ?? "确认"}
            </Button>
          </footer>
        </AccessibleDialog>
      )}
    </ConfirmationContext.Provider>
  )
}

export function useConfirmation(): Confirm {
  const context = useContext(ConfirmationContext)
  if (!context) throw new Error("useConfirmation must be used inside ConfirmationProvider")
  return context.confirm
}

export function useTextPrompt(): TextPrompt {
  const context = useContext(ConfirmationContext)
  if (!context) throw new Error("useTextPrompt must be used inside ConfirmationProvider")
  return context.prompt
}
