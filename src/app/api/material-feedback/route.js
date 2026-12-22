import { NextResponse } from 'next/server'
import { ObjectId } from 'mongodb'
import { getCollection } from '@/lib/db'
import { getUserFromToken } from '@/lib/auth-server'
import { notifyUser } from '@/lib/notify'

// GET  /api/material-feedback?collection=readings&id=<id>
//   -> { up, down, commentCount, myVote, reasons, reasonText, comments }
// POST { action:'vote', collection, id, vote: 1|-1|0, reasons, reasonText }
// POST { action:'comment', collection, id, text }
// POST { action:'delete-comment', commentId }
// One vote per user per material (thumbs up/down); a thumbs-down must
// carry a reason chip and/or a short written reason. The author is
// notified on a new thumbs-up, a thumbs-down (with reasons, so they can
// fix it), and on new comments — never for their own actions. Comments
// are public to signed-in users.
const COLLECTIONS = ['readings', 'user_materials', 'videos']
const DOWN_REASONS = [
  'Wrong or outdated', 'Poor quality', 'Hard to understand',
  'Wrong course or topic', 'Missing content', 'Other',
]

function materialKey(collection, id) {
  return `${collection}:${String(id)}`
}

async function resolveMaterial(collection, id, user) {
  if (!COLLECTIONS.includes(collection)) return { error: 'Bad material', status: 400 }
  let oid = null
  try { oid = new ObjectId(String(id)) } catch { return { error: 'Bad id', status: 400 } }
  const col = await getCollection(collection)
  const doc = (await col.findOne({ _id: oid }).catch(() => null))
    || (await col.findOne({ _id: String(id) }).catch(() => null))
  if (!doc) return { error: 'Material not found', status: 404 }
  if (['pending', 'rejected', 'revoked'].includes(doc.status)) return { error: 'Material not available', status: 404 }
  const me = String(user.email || '').toLowerCase()
  const author = String(doc.authorEmail || doc.ownerEmail || doc.uploaderEmail || doc.addedBy || '').toLowerCase()
  if (collection === 'user_materials' && doc.isPublic === false && author !== me && !user.admin) {
    return { error: 'Material not found', status: 404 }
  }
  return { doc, author, key: materialKey(collection, id) }
}

async function countsFor(key) {
  const votes = await getCollection('material_votes')
  const [up, down] = await Promise.all([
    votes.countDocuments({ materialKey: key, vote: 1 }).catch(() => 0),
    votes.countDocuments({ materialKey: key, vote: -1 }).catch(() => 0),
  ])
  return { up, down }
}

function commentView(c, me, isAdmin) {
  const mine = String(c.authorEmail || '').toLowerCase() === me
  return {
    id: String(c._id),
    authorName: c.authorName || String(c.authorEmail || '').split('@')[0] || 'Reader',
    authorEmail: c.authorEmail || '',
    text: c.text || '',
    createdAt: c.createdAt || null,
    mine,
    canDelete: mine || !!isAdmin,
  }
}

async function requireUser(request) {
  const user = await getUserFromToken(request).catch(() => null)
  return user ? { user, me: String(user.email || '').toLowerCase() } : { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
}

export async function GET(request) {
  try {
    const { user, me, error } = await requireUser(request)
    if (error) return error
    const { searchParams } = new URL(request.url)
    const collection = (searchParams.get('collection') || '').trim()
    const id = (searchParams.get('id') || '').trim()
    const resolved = await resolveMaterial(collection, id, user)
    if (resolved.error) return NextResponse.json({ error: resolved.error }, { status: resolved.status })
    const { key } = resolved

    const [counts, votesCol, commentsCol] = await Promise.all([
      countsFor(key),
      getCollection('material_votes'),
      getCollection('material_comments'),
    ])
    const [mine, commentDocs, commentCount] = await Promise.all([
      votesCol.findOne({ materialKey: key, userEmail: me }).catch(() => null),
      commentsCol.find({ materialKey: key }).sort({ createdAt: -1 }).limit(100).toArray().catch(() => []),
      commentsCol.countDocuments({ materialKey: key }).catch(() => 0),
    ])
    return NextResponse.json({
      ...counts,
      commentCount,
      myVote: mine?.vote || 0,
      reasons: Array.isArray(mine?.reasons) ? mine.reasons : [],
      reasonText: mine?.reasonText || '',
      comments: commentDocs.map(c => commentView(c, me, user.admin)),
    })
  } catch (e) {
    return NextResponse.json({ error: e.message || 'Failed to load feedback' }, { status: 500 })
  }
}

export async function POST(request) {
  try {
    const { user, me, error } = await requireUser(request)
    if (error) return error
    const body = await request.json().catch(() => ({}))
    const action = String(body.action || '')

    if (action === 'delete-comment') {
      let oid = null
      try { oid = new ObjectId(String(body.commentId || '')) } catch { return NextResponse.json({ error: 'Bad id' }, { status: 400 }) }
      const commentsCol = await getCollection('material_comments')
      const comment = await commentsCol.findOne({ _id: oid }).catch(() => null)
      if (!comment) return NextResponse.json({ error: 'Comment not found' }, { status: 404 })
      const mine = String(comment.authorEmail || '').toLowerCase() === me
      if (!mine && !user.admin) return NextResponse.json({ error: 'You can only delete your own comments' }, { status: 403 })
      await commentsCol.deleteOne({ _id: oid })
      const commentCount = await commentsCol.countDocuments({ materialKey: comment.materialKey }).catch(() => 0)
      return NextResponse.json({ ok: true, commentCount })
    }

    const collection = String(body.collection || '').trim()
    const id = String(body.id || '').trim()
    const resolved = await resolveMaterial(collection, id, user)
    if (resolved.error) return NextResponse.json({ error: resolved.error }, { status: resolved.status })
    const { doc, author, key } = resolved
    const now = new Date().toISOString()

    if (action === 'vote') {
      const vote = Number(body.vote)
      if (![1, -1, 0].includes(vote)) return NextResponse.json({ error: 'Bad vote' }, { status: 400 })
      const votesCol = await getCollection('material_votes')
      const prev = await votesCol.findOne({ materialKey: key, userEmail: me }).catch(() => null)

      if (vote === 0) {
        await votesCol.deleteOne({ materialKey: key, userEmail: me })
        return NextResponse.json({ ...(await countsFor(key)), myVote: 0, reasons: [], reasonText: '' })
      }

      let reasons = []
      let reasonText = ''
      if (vote === -1) {
        reasons = (Array.isArray(body.reasons) ? body.reasons : []).filter(r => DOWN_REASONS.includes(r)).slice(0, 6)
        reasonText = String(body.reasonText || '').trim().slice(0, 500)
        if (!reasons.length && reasonText.length < 3) {
          return NextResponse.json({ error: 'Pick a reason or write what is wrong' }, { status: 400 })
        }
      }
      await votesCol.updateOne(
        { materialKey: key, userEmail: me },
        {
          $set: { vote, reasons, reasonText, updatedAt: now },
          $setOnInsert: { materialKey: key, userEmail: me, createdAt: now },
        },
        { upsert: true },
      )
      const title = String(doc.title || doc.fileName || 'Your material').slice(0, 120)
      const actorName = user.name || me.split('@')[0] || 'Someone'
      if (vote === 1 && prev?.vote !== 1 && author && author !== me) {
        notifyUser(author, {
          type: 'feedback',
          title: 'New thumbs up',
          message: `${actorName} liked “${title}” — nice work!`,
          link: '/contributors',
        }).catch(() => {})
      }
      if (vote === -1 && prev?.vote !== -1 && author && author !== me) {
        const detail = [reasons.length ? reasons.join(', ') : null, reasonText ? `“${reasonText.slice(0, 140)}”` : null].filter(Boolean).join(' — ')
        notifyUser(author, {
          type: 'feedback',
          title: 'New feedback on your material',
          message: `${title} got a thumbs down${detail ? ` (${detail})` : ''} — open it from your contributions to fix it.`,
          link: '/contributors',
        }).catch(() => {})
      }
      return NextResponse.json({ ...(await countsFor(key)), myVote: vote, reasons, reasonText })
    }

    if (action === 'comment') {
      const text = String(body.text || '').trim().slice(0, 1000)
      if (!text) return NextResponse.json({ error: 'Write a comment first' }, { status: 400 })
      const commentsCol = await getCollection('material_comments')
      const res = await commentsCol.insertOne({
        materialKey: key, collection, materialId: String(id),
        authorEmail: me, authorName: user.name || me.split('@')[0] || 'Reader',
        text, createdAt: now,
      })
      if (author && author !== me) {
        const title = String(doc.title || doc.fileName || 'Your material').slice(0, 120)
        const actorName = user.name || me.split('@')[0] || 'Someone'
        notifyUser(author, {
          type: 'feedback',
          title: 'New comment on your material',
          message: `${actorName} commented on “${title}”: “${text.slice(0, 100)}${text.length > 100 ? '…' : ''}”`,
          link: '/contributors',
        }).catch(() => {})
      }
      const commentCount = await commentsCol.countDocuments({ materialKey: key }).catch(() => 0)
      return NextResponse.json({
        ok: true, commentCount,
        comment: commentView({ _id: res.insertedId, authorEmail: me, authorName: user.name || me.split('@')[0], text, createdAt: now }, me, user.admin),
      })
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  } catch (e) {
    return NextResponse.json({ error: e.message || 'Action failed' }, { status: 500 })
  }
}
