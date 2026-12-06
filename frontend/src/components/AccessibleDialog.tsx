import { useEffect, useRef, type ReactNode } from "react"

import { cn } from "@/lib/utils"

const focusableSelector = [
  "button:not([disabled])",
  "[href]",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",")

export function AccessibleDialog({
  ariaLabel,
  backdropClassName = "dialog-backdrop",
  className,
  children,
  onClose,
}: {
  ariaLabel: string
  backdropClassName?: string
  className?: string
  children: ReactNode
  onClose: () => void
}) {
  const backdrop = useRef<HTMLDivElement>(null)
  const dialog = useRef<HTMLElement>(null)
  const close = useRef(onClose)

  useEffect(() => {
    close.current = onClose
  }, [onClose])

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"

    const frame = window.requestAnimationFrame(() => {
      const target = dialog.current?.querySelector<HTMLElement>("[autofocus], " + focusableSelector)
      ;(target ?? dialog.current)?.focus()
    })

    function onKeyDown(event: KeyboardEvent) {
      const dialogs = document.querySelectorAll<HTMLElement>("[data-accessible-dialog]")
      if (dialogs.item(dialogs.length - 1) !== backdrop.current) return
      if (event.key === "Escape") {
        event.preventDefault()
        close.current()
        return
      }
      if (event.key !== "Tab" || !dialog.current) return
      const focusable = Array.from(dialog.current.querySelectorAll<HTMLElement>(focusableSelector))
        .filter((element) => element.offsetParent !== null)
      if (!focusable.length) {
        event.preventDefault()
        dialog.current.focus()
        return
      }
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener("keydown", onKeyDown)
    return () => {
      window.cancelAnimationFrame(frame)
      document.removeEventListener("keydown", onKeyDown)
      document.body.style.overflow = previousOverflow
      previousFocus?.focus()
    }
  }, [])

  return (
    <div
      ref={backdrop}
      data-accessible-dialog
      className={backdropClassName}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close.current()
      }}
    >
      <section
        ref={dialog}
        className={cn("editor-dialog", className)}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        tabIndex={-1}
      >
        {children}
      </section>
    </div>
  )
}
