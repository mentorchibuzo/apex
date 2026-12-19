'use client'

import { useEffect } from 'react'
import { X } from 'lucide-react'

// In-context detail: opens OVER the page you are already on (list stays
// behind, scroll/tab intact) while the URL gains ?item=… so the view is
// still deep-linkable and the back button closes it.
// Mobile-hardened: svh sizing (stable while browser chrome shows/hides —
// dvh caused resize jumps), body scroll-lock + overscroll containment so
// the background page can't rubber-band behind the sheet, gentle slide-up
// entrance, Escape to close.
export default function BottomSheet({ title = 'Details', onClose, wide = false, children }) {
  useEffect(() => {
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e) => { if (e.key === 'Escape') onClose?.() }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  return (
    <div className="fixed inset-0 z-[60]">
      <div className="absolute inset-0 bg-black/40" style={{ overscrollBehavior: 'contain' }} onClick={onClose} aria-hidden="true" />
      <div
        className={`sheet-in absolute inset-x-0 bottom-0 mx-auto max-h-[92svh] w-full overscroll-contain overflow-y-auto rounded-t-3xl border-t bg-background p-4 pb-[max(2rem,env(safe-area-inset-bottom))] shadow-2xl ${wide ? 'max-w-3xl' : 'max-w-xl'}`}
        role="dialog"
        aria-modal="true"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-muted" />
        <div className="mb-3 flex items-center gap-2">
          <h2 className="min-w-0 flex-1 truncate text-base font-black">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="flex size-11 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-muted active:bg-muted">
            <X className="size-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
