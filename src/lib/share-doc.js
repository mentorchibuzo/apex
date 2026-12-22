import { ObjectId } from 'mongodb'
import { getCollection } from '@/lib/db'

// Server-side resolver for share links (/b/<id>) and their OG preview
// cards (/api/og/book/<id>). A bare id can belong to a reading (book /
// note / PDF reading) or to an approved user upload (user_materials) —
// search & browse share both through /b/<id>, so resolve both here.
// Throws on DB errors so callers can answer 503 (never cache a 404).
function isPdfLike(doc) {
  return Boolean(doc.pdfUrl)
    || /\.pdf(\?|#|$)/i.test(String(doc.url || ''))
    || /\.pdf$/i.test(String(doc.fileName || ''))
    || doc.itemKind === 'pdf'
    || doc.mime === 'application/pdf'
}

function normalize(doc, fromMaterials) {
  const isPdf = isPdfLike(doc)
  let coverUrl = doc.coverUrl || doc.cover || doc.thumb || null
  if (!coverUrl && /\.(png|jpe?g|webp|gif)(\?|$)/i.test(String(doc.url || ''))) coverUrl = doc.url
  return {
    _id: String(doc._id),
    fromMaterials,
    title: String(doc.title || doc.fileName || 'Apex Book'),
    courseCode: doc.courseCode || null,
    status: doc.status || 'approved',
    isPublic: fromMaterials ? doc.isPublic !== false : true,
    source: doc.source || null,
    itemKind: doc.itemKind || null,
    mime: doc.mime || null,
    fileName: doc.fileName || null,
    isPdf,
    pdfUrl: isPdf ? (doc.pdfUrl || doc.url || null) : null,
    url: doc.url || null,
    coverUrl,
    content: doc.content || '',
    description: doc.description || '',
  }
}

async function findById(colName, id) {
  const col = await getCollection(colName)
  const tries = []
  try { tries.push({ _id: new ObjectId(String(id)) }) } catch {}
  tries.push({ _id: String(id) })
  for (const q of tries) {
    const doc = await col.findOne(q)
    if (doc) return doc
  }
  return null
}

export async function loadShareDoc(id) {
  const reading = await findById('readings', id)
  if (reading) return normalize(reading, false)
  const material = await findById('user_materials', id)
  if (material) return normalize(material, true)
  return null
}

export function shareKindLabel(doc) {
  if (!doc) return 'Study Note'
  if (doc.source === 'book') return 'Complete Book'
  if (doc.isPdf) return 'E-book (PDF)'
  if (doc.fromMaterials) {
    if (doc.itemKind === 'video') return 'Video lesson'
    if (doc.itemKind === 'audio') return 'Audio lesson'
    if (doc.itemKind === 'image') return 'Image'
  }
  return 'Study Note'
}
