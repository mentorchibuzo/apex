// Shared serializer for contribution/review items — one shape for the
// admin review queue, the single-item detail APIs, and owner views.
export function titleOf(d) {
  return d?.title || d?.fileName || d?.question || 'Untitled'
}

function shortVal(v, n = 140) {
  try {
    const s = typeof v === 'string' ? v : JSON.stringify(v)
    const clean = String(s ?? '').replace(/\s+/g, ' ').trim()
    return clean.length > n ? clean.slice(0, n - 1).trimEnd() + '…' : clean
  } catch { return '—' }
}

function isPdfDoc(d) {
  return Boolean(d?.pdfUrl) || /\.pdf(\?|#|$)/i.test(String(d?.url || '')) || /\.pdf$/i.test(String(d?.fileName || ''))
}

export function toItem(collection, d) {
  const base = {
    collection,
    id: String(d._id),
    title: titleOf(d),
    kind: d.questionType || d.itemKind || (collection === 'readings'
      ? (isPdfDoc(d) ? 'pdf' : d.source === 'book' ? 'book' : 'notes')
      : collection === 'videos' ? 'video' : 'file'),
    courseCode: d.courseCode || null,
    topic: d.topic || d.section || null,
    author: d.authorEmail || d.ownerEmail || d.addedBy || null,
    createdAt: d.createdAt || null,
    status: d.status || 'approved',
    reviewedBy: d.reviewedBy || null,
    reviewedAt: d.reviewedAt || null,
    reviewNote: d.reviewNote || null,
    changeNote: d.changeNote || null,
    references: Array.isArray(d.references) ? d.references : [],
    attachments: Array.isArray(d.attachments) ? d.attachments : [],
    versions: (Array.isArray(d.versions) ? d.versions : []).map((v, i) => ({
      v: v.v, at: v.at, by: v.by, note: v.note, idx: i,
      hasSnapshot: !!v.snapshot,
    })),
    hasHistory: Array.isArray(d.versions) && d.versions.length > 0,
  }
  if (collection === 'questions') {
    base.preview = {
      question: d.question, options: d.options || null,
      correctAnswer: d.correctAnswer ?? d.correct_answer ?? null,
      blankAnswers: d.blankAnswers || null, pairs: d.pairs || null,
      explanation: d.explanation || null,
      imageUrl: d.imageUrl || null, audioUrl: d.audioUrl || null,
    }
  } else if (collection === 'readings') {
    const plain = String(d.content || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
    // pdfUrl/coverUrl must reach the reviewer: a PDF reading has empty
    // content, so without the URL the review screen shows "(empty)".
    base.preview = {
      title: d.title, snippet: plain.slice(0, 400), content: d.content || '',
      pdfUrl: isPdfDoc(d) ? (d.pdfUrl || d.url || null) : null,
      coverUrl: d.coverUrl || d.cover || null, source: d.source || null,
    }
  } else {
    base.preview = {
      fileName: d.fileName, url: d.url || null, mime: d.mime || null,
      size: d.size ?? null, itemKind: d.itemKind || null, description: d.description || null,
    }
  }
  return base
}

export function toSuggestion(s, target) {
  const diffs = []
  const patch = s.patch || {}
  for (const [k, v] of Object.entries(patch)) {
    diffs.push({ key: k, from: shortVal(target ? target[k] : undefined, 200), to: shortVal(v, 200) })
  }
  return {
    collection: 'suggestions',
    id: String(s._id),
    title: `Edit: ${s.targetTitle || titleOf(target || {})}`,
    kind: 'suggestion',
    courseCode: s.targetCourse || target?.courseCode || null,
    topic: s.targetTopic || target?.topic || target?.section || null,
    author: s.suggestedBy || null,
    createdAt: s.createdAt || null,
    status: s.status || 'pending',
    reviewedBy: s.reviewedBy || null,
    reviewedAt: s.reviewedAt || null,
    reviewNote: s.reviewNote || null,
    targetRef: { collection: s.collection, id: String(s.targetId) },
    preview: {
      note: s.note || '', references: Array.isArray(s.references) ? s.references : [],
      diffs, targetTitle: s.targetTitle || titleOf(target || {}),
    },
  }
}
