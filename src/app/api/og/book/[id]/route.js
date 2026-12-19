import { ImageResponse } from 'next/og'
import React from 'react'
import { ObjectId } from 'mongodb'
import { getCollection } from '@/lib/db'

// GET /api/og/book/<readingId> — PNG preview card for a book/note share
// link (/b/<id>). Used as og:image when the book's own cover is SVG or
// missing (most link unfurlers ignore SVG), so shared links still load
// a book cover preview everywhere.
const el = (tag, style, ...children) =>
  React.createElement(tag, style ? { style } : null, ...children.flat(Infinity).filter(Boolean))
const txt = (content, style) => el('span', style, content)

async function loadReading(id) {
  const col = await getCollection('readings').catch(() => null)
  if (!col) return null
  const tries = []
  try { tries.push({ _id: new ObjectId(String(id)) }) } catch {}
  tries.push({ _id: String(id) })
  for (const q of tries) {
    const doc = await col.findOne(q).catch(() => null)
    if (doc) return doc
  }
  return null
}

export async function GET(request, { params }) {
  const { id } = await params
  const doc = await loadReading(id)
  const title = String(doc?.title || 'Apex Book')
  const code = String(doc?.courseCode || '')
  const isPdf = Boolean(doc?.pdfUrl) || /\.pdf(\?|$)/i.test(String(doc?.url || ''))
  const label = doc?.source === 'book' ? 'COMPLETE BOOK' : isPdf ? 'E-BOOK · PDF' : 'STUDY NOTE'

  let fontData = null
  try {
    const css = await (await fetch('https://fonts.googleapis.com/css2?family=Anton&display=swap')).text()
    const match = css.match(/url\(([^)]+)\)/)
    if (match) fontData = await (await fetch(match[1])).arrayBuffer()
  } catch {}

  const shortTitle = title.length > 90 ? title.slice(0, 89).trimEnd() + '…' : title
  const titleSize = shortTitle.length > 60 ? 40 : shortTitle.length > 34 ? 52 : 64

  return new ImageResponse(
    el('div', {
      width: '100%', height: '100%', display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center', padding: 64,
      backgroundColor: '#0b2536',
      backgroundImage: 'linear-gradient(135deg, #115e59 0%, #0d3b4c 55%, #0b2536 100%)',
      fontFamily: fontData ? 'Anton' : 'system-ui',
    },
      txt('APEX LIBRARY', { fontSize: 28, color: '#f5c542', letterSpacing: 8, marginBottom: 18 }),
      el('div', { width: 1020, display: 'flex', justifyContent: 'center', marginBottom: 22 },
        txt(shortTitle, { textAlign: 'center', fontSize: titleSize, lineHeight: 1.15, color: '#FFFFFF' }),
      ),
      txt([code, label].filter(Boolean).join('  ·  '), {
        fontSize: 26, color: '#a7d7cf', letterSpacing: 3, marginBottom: 30,
      }),
      el('div', {
        backgroundColor: '#f5c542', borderRadius: 55,
        paddingTop: 14, paddingBottom: 14, paddingLeft: 32, paddingRight: 32,
        display: 'flex', width: 430, justifyContent: 'center',
      },
        txt('Read free on Apex →', { fontSize: 28, color: '#111111' }),
      ),
    ),
    {
      width: 1200, height: 630,
      fonts: fontData ? [{ name: 'Anton', data: fontData, weight: 400, style: 'normal' }] : [],
    },
  )
}
