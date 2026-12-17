'use client'

import { useState } from 'react'

// Contributor identity for queue/review rows: avatar + name.
// Avatar is a resolved URL (photo upload or DiceBear custom avatar,
// resolved server-side via resolveUserAvatar); falls back to initials
// whenever there is no image OR the image fails to load.
export function authorDisplayName(item) {
  if (item?.authorName) return item.authorName
  if (item?.author) return String(item.author).split('@')[0]
  return 'Unknown contributor'
}

function initialsOf(name) {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean)
  if (!words.length) return '?'
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return (words[0][0] + words[1][0]).toUpperCase()
}

export function AuthorAvatar({ item, size = 24 }) {
  const name = authorDisplayName(item)
  const url = item?.authorAvatar || null
  const [imgBroken, setImgBroken] = useState(false)
  const style = { width: size, height: size }
  if (url && !imgBroken) {
    return <img src={url} alt="" loading="lazy" style={style} onError={() => setImgBroken(true)} className="shrink-0 rounded-full object-cover bg-muted" />
  }
  return (
    <span style={style} aria-hidden="true" className="flex shrink-0 items-center justify-center rounded-full bg-primary/15 font-black text-primary" >
      <span style={{ fontSize: Math.max(9, Math.round(size * 0.38)) }}>{initialsOf(name)}</span>
    </span>
  )
}

// Avatar + name (+ optional trailing meta rendered by the parent).
export function AuthorChip({ item, avatarSize = 22, nameClassName = 'text-xs font-bold' }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <AuthorAvatar item={item} size={avatarSize} />
      <span className={`min-w-0 truncate ${nameClassName}`}>{authorDisplayName(item)}</span>
    </span>
  )
}
