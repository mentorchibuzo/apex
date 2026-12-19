import { ObjectId } from 'mongodb'
import { getCollection } from '@/lib/db'

// GET /b/<readingId> — the shareable book/note link.
// Link unfurlers (WhatsApp, X, Telegram…) read the OG tags here, so the
// shared link previews the book COVER (og:image). Humans are redirected
// straight into the reader, where the cover loads at the top too.
function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function excerpt(html, n = 180) {
  const t = String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t
}

async function loadReading(id) {
  // Throws on DB errors so the caller can answer 503 (not cache a 404).
  const col = await getCollection('readings')
  const tries = []
  try { tries.push({ _id: new ObjectId(String(id)) }) } catch {}
  tries.push({ _id: String(id) })
  for (const q of tries) {
    const doc = await col.findOne(q)
    if (doc) return doc
  }
  return null
}

export async function GET(request, { params }) {
  const { id } = await params
  const origin = new URL(request.url).origin
  let doc = null
  try {
    doc = await loadReading(id)
  } catch {
    doc = null
    return new Response('<!doctype html><title>Apex</title><p style="font-family:system-ui">This book is temporarily unavailable — please try again in a moment.</p>', {
      status: 503,
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '30' },
    })
  }

  const page = (inner, status = 200) => new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${inner}</head><body>${body}</body></html>`,
    { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': status === 200 ? 'public, max-age=300' : 'no-store' } },
  )
  let body = ''

  if (!doc || ['pending', 'rejected', 'revoked'].includes(doc.status)) {
    body = '<p style="font-family:system-ui">This book could not be found.</p>'
    return page('', 404)
  }

  const slug = String(doc.courseCode || '').toLowerCase().replace(/\s+/g, '')
  const isPdf = Boolean(doc.pdfUrl) || /\.pdf(\?|$)/i.test(String(doc.url || ''))
  const targetPath = isPdf
    ? `/read?url=${encodeURIComponent(doc.pdfUrl || doc.url)}&title=${encodeURIComponent(doc.title || 'Reading')}`
    : slug ? `/${slug}?reading=${doc._id}` : '/search'
  const target = `${origin}${targetPath}`

  const kindLabel = doc.source === 'book' ? 'Complete Book' : isPdf ? 'E-book (PDF)' : 'Study Note'
  const title = String(doc.title || 'Apex Book')
  const desc = excerpt(doc.content, 180) || `${kindLabel}${doc.courseCode ? ` · ${doc.courseCode}` : ''} on Apex`
  const coverRaw = doc.coverUrl || doc.cover || null
  const coverAbs = coverRaw ? (/^https?:\/\//i.test(coverRaw) ? coverRaw : `${origin}${coverRaw.startsWith('/') ? '' : '/'}${coverRaw}`) : null
  const rasterCover = coverAbs && /\.(png|jpe?g|webp|gif)(\?|$)/i.test(coverAbs)
  // Most unfurlers ignore SVG og:images — those fall back to a generated
  // PNG card. Raster covers are served as-is (the actual book cover).
  const ogImage = rasterCover ? coverAbs : `${origin}/api/og/book/${doc._id}`
  const pageCover = coverAbs || ogImage

  const head = [
    `<title>${esc(title)} · Apex</title>`,
    `<meta name="description" content="${esc(desc)}">`,
    `<link rel="canonical" href="${esc(target)}">`,
    `<meta property="og:type" content="book">`,
    `<meta property="og:site_name" content="Apex">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(desc)}">`,
    `<meta property="og:url" content="${esc(`${origin}/b/${doc._id}`)}">`,
    `<meta property="og:image" content="${esc(ogImage)}">`,
    `<meta property="og:image:alt" content="${esc(`Cover of ${title}`)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(desc)}">`,
    `<meta name="twitter:image" content="${esc(ogImage)}">`,
    `<meta http-equiv="refresh" content="0; url=${esc(target)}">`,
  ].join('')

  body = `
    <main style="min-height:100dvh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;font-family:system-ui;background:#0b1220;color:#fff;text-align:center">
      <img src="${esc(pageCover)}" alt="${esc(`Cover of ${title}`)}" style="width:min(220px,60vw);aspect-ratio:2/3;object-fit:cover;border-radius:10px;box-shadow:0 18px 50px rgba(0,0,0,.5);background:#16233c">
      <h1 style="font-size:18px;margin:0;max-width:480px">${esc(title)}</h1>
      <p style="margin:0;color:#9fb0c9;font-size:13px">${esc(kindLabel)}${doc.courseCode ? ` · ${esc(doc.courseCode)}` : ''}</p>
      <p style="margin:0;font-size:13px">Opening your book… <a href="${esc(target)}" style="color:#f5c542;font-weight:700">Tap here if it does not open</a></p>
      <script>window.location.replace(${JSON.stringify(target)})</script>
    </main>`
  return page(head)
}
