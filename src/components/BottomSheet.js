'use client'

import { X } from 'lucide-react'

// In-context detail: opens OVER the page you are already on (list stays
// behind, scroll/tab intact) while the URL gains ?item=… so the view is
// still deep-linkable and the back button closes it.
export default function BottomSheet({ title = 'Details', onClose, wide = false, children }) {
  return (
    <div className="fixed inset-0 z-[60]">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden="true" />
      <div className={`absolute inset-x-0 bottom-0 mx-auto max-h-[92dvh] w-full ${wide ? 'max-w-3xl' : 'max-w-xl'} overflow-y-auto rounded-t-3xl border-t bg-background p-4 pb-8 shadow-2xl`}>
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-muted" />
        <div className="mb-3 flex items-center gap-2">
          <h2 className="min-w-0 flex-1 truncate text-base font-black">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="flex size-8 shrink-0 items-center justify-center rounded-lg hover:bg-muted">
            <X className="size-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
