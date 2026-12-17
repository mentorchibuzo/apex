'use client'

import { useEffect, useRef } from 'react'

// Textarea that grows with its content so the full text is visible without
// scrolling inside a tiny box. Beyond maxH it caps and scrolls internally.
export default function AutoTextarea({ value, minRows = 2, maxH = 420, className = '', ...props }) {
  const ref = useRef(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => {
      el.style.height = 'auto'
      const h = el.scrollHeight
      el.style.height = `${Math.min(h, maxH)}px`
      el.style.overflowY = h > maxH ? 'auto' : 'hidden'
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [value, maxH])

  return <textarea ref={ref} value={value} rows={minRows} className={className} {...props} />
}
