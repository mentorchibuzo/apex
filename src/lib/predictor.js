import { getCollection } from '@/lib/db'
import { resolveAiConfig } from '@/lib/openrouter'

// Dedicated exam-question predictor.
// Method (all computed from the bank, nothing invented):
//   1. Frequency — past questions matched to curriculum topics; hot
//      topics are where the paper keeps returning.
//   2. Recency — a question's weight decays with age when a year can be
//      parsed from its id/section, so recent papers steer predictions.
//   3. Concept coverage — theory-reference concepts that recur across
//      the syllabus mark core material examiners cannot skip.
//   4. Coverage gaps — topics with zero past questions are candidates
//      precisely because they are untested, not because they are hot.
//   5. Format mix — MCQ vs theory proportions follow the bank's history.
// Confidence is derived server-side from topic heat and never taken
// from the model, so the number always means the same thing.

function normCode(code) {
  return String(code || '').toUpperCase().replace(/\s+/g, ' ').trim()
}

function tokenSet(s) {
  return new Set(String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2))
}

function overlapScore(a, b) {
  if (!a.size || !b.size) return 0
  let hit = 0
  for (const t of a) if (b.has(t)) hit++
  return hit / Math.min(a.size, b.size)
}

function parseYear(...parts) {
  const m = String(parts.filter(Boolean).join(' ')).match(/\b(19|20)\d{2}\b/)
  return m ? Number(m[0]) : null
}

function formatOf(q) {
  return q?.options && typeof q.options === 'object' && Object.keys(q.options).length >= 2 ? 'mcq' : 'theory'
}

export async function analyzeCourse(rawCode, { topicFocus = '' } = {}) {
  const code = normCode(rawCode)
  const [questions, theoryRefs, topicDocs, readings] = await Promise.all([
    getCollection('questions').then(c => c.find({ courseCode: code }).limit(800).toArray()).catch(() => []),
    getCollection('theory_references').then(c => c.find({ courseCode: code }).toArray()).catch(() => []),
    getCollection('curriculum_topics').then(c => c.find({ courseCode: code }).sort({ order: 1 }).toArray()).catch(() => []),
    getCollection('readings').then(c => c.find({ courseCode: code }).limit(50).toArray()).catch(() => []),
  ])

  const topics = topicDocs.map(d => String(d.title || d.name || '').trim()).filter(Boolean)
  const topicTokens = topics.map(t => tokenSet(t))
  const focusTokens = tokenSet(topicFocus)

  function matchTopic(text) {
    const toks = tokenSet(text)
    if (!toks.size || !topics.length) return null
    let best = null, bestScore = 0
    topics.forEach((title, i) => {
      const s = overlapScore(toks, topicTokens[i])
      if (s > bestScore) { bestScore = s; best = title }
    })
    return bestScore >= 0.35 ? best : null
  }

  // Recency weights: parse the year when the bank carries one.
  let maxYear = null, minYear = null
  const years = questions.map(q => parseYear(q.id, q.section)).filter(Boolean)
  if (years.length) { maxYear = Math.max(...years); minYear = Math.min(...years) }
  const yearWeight = (q) => {
    const y = parseYear(q.id, q.section)
    return y && maxYear ? Math.pow(0.9, Math.max(0, maxYear - y)) : 0.75
  }

  const perTopic = new Map(topics.map(t => [t, { title: t, questions: 0, weighted: 0, theory: 0, heat: 0 }]))
  const general = { title: 'General', questions: 0, weighted: 0, theory: 0, heat: 0 }
  const hotQuestions = []

  for (const q of questions) {
    const sectionHit = topics.find(t => t.toLowerCase() === String(q.section || '').trim().toLowerCase())
    const topic = sectionHit || matchTopic(`${q.section || ''} ${q.question || ''}`) || 'General'
    const bucket = topic === 'General' ? general : perTopic.get(topic)
    bucket.questions++
    bucket.weighted += yearWeight(q)
    hotQuestions.push({ question: String(q.question || ''), topic, format: formatOf(q), year: parseYear(q.id, q.section) })
  }

  const conceptFreq = {}
  const hints = []
  for (const r of theoryRefs) {
    const concepts = Array.isArray(r.mainConcepts) ? r.mainConcepts : []
    for (const cc of concepts) conceptFreq[cc] = (conceptFreq[cc] || 0) + 1
    const topic = matchTopic(`${r.question || ''} ${(r.keywords || []).join(' ')} ${concepts.join(' ')}`) || 'General'
    const bucket = topic === 'General' ? general : perTopic.get(topic)
    if (bucket) bucket.theory++
    if (r.referenceAnswer && hints.length < 6) hints.push(String(r.referenceAnswer).slice(0, 300))
  }

  const allBuckets = [...perTopic.values(), general]
  for (const b of allBuckets) b.heat = Math.round((b.weighted * 2 + b.theory * 1.5) * 10) / 10

  const boosted = (b) => (focusTokens.size && overlapScore(focusTokens, tokenSet(b.title)) >= 0.35 ? b.heat * 1.6 : b.heat)
  const hotTopics = [...allBuckets].filter(b => b.title !== 'General' || b.questions > 0)
    .sort((a, b) => boosted(b) - boosted(a)).slice(0, 6)
  const gaps = [...perTopic.values()].filter(b => b.questions === 0).map(b => b.title)
  const formatMix = { mcq: 0, theory: 0 }
  for (const q of questions) formatMix[formatOf(q)]++

  // Rank real stems by their topic's heat for sampling/fallback use.
  const heatByTopic = new Map(allBuckets.map(b => [b.title, b.heat]))
  hotQuestions.sort((a, b) => (heatByTopic.get(b.topic) || 0) - (heatByTopic.get(a.topic) || 0))

  return {
    code,
    totalQuestions: questions.length,
    totalTheoryRefs: theoryRefs.length,
    totalReadings: readings.length,
    years: minYear ? { min: minYear, max: maxYear } : null,
    formatMix,
    topics: [...perTopic.values()].sort((a, b) => b.heat - a.heat),
    hotTopics,
    gaps,
    topConcepts: Object.entries(conceptFreq).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([concept, n]) => ({ concept, n })),
    hints,
    hotQuestions: hotQuestions.filter(q => q.question).slice(0, 24),
  }
}

function basisFor(analysis, topicTitle) {
  const norm = (s) => String(s || '').toLowerCase().trim()
  const found = analysis.topics.find(t => norm(t.title) === norm(topicTitle)) || analysis.hotTopics.find(t => norm(t.title) === norm(topicTitle))
  const maxHeat = Math.max(1, ...analysis.topics.map(t => t.heat || 0), ...(analysis.hotTopics.map(t => t.heat || 0)))
  if (found) {
    const ratio = found.heat / maxHeat
    return {
      confidence: Math.max(5, Math.min(97, Math.round(35 + ratio * 60))),
      basis: `${found.questions} past question${found.questions === 1 ? '' : 's'} · ${found.theory} theory refs on this topic`,
    }
  }
  return { confidence: 42, basis: 'Core syllabus concept with little past-paper history yet' }
}

function attachEvidence(analysis, items) {
  const seen = new Set()
  const out = []
  for (const it of items) {
    const question = String(it?.question || '').trim()
    if (!question) continue
    const key = question.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
    if (seen.has(key)) continue
    seen.add(key)
    // Drop near-duplicates of real bank stems: a prediction should be a
    // new question on a hot topic, not a copy of last year's paper.
    const qt = tokenSet(question)
    if (analysis.hotQuestions.some(h => overlapScore(qt, tokenSet(h.question)) > 0.82)) continue
    const topic = String(it?.topic || '').trim().slice(0, 80) || 'General'
    const { confidence, basis } = basisFor(analysis, topic)
    out.push({
      question: question.slice(0, 600),
      topic,
      format: it?.format === 'mcq' ? 'mcq' : 'theory',
      ...(it?.marks ? { marks: String(it.marks).slice(0, 40) } : {}),
      confidence,
      basis,
    })
  }
  return out
}

const normStem = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

async function composeWithModel(analysis, count) {
  const cfg = resolveAiConfig()
  if (!cfg.apiKey) return []
  const { apiKey, baseUrl: base, model } = cfg
  const evidence = [
    `Course: ${analysis.code}`,
    `Past questions in bank: ${analysis.totalQuestions} (${analysis.years ? `${analysis.years.min}–${analysis.years.max}` : 'years not recorded'}); format mix: ${analysis.formatMix.mcq} MCQ, ${analysis.formatMix.theory} theory.`,
    `Hot topics (topic: past questions, theory refs): ${analysis.hotTopics.map(t => `${t.title} (${t.questions}q, ${t.theory}t)`).join('; ') || 'none identified'}.`,
    `Coverage gaps (topics with zero past questions): ${analysis.gaps.slice(0, 6).join('; ') || 'none'}.`,
    `Most recurring concepts: ${analysis.topConcepts.slice(0, 10).map(c => `${c.concept}×${c.n}`).join(', ') || 'none'}.`,
    `Marking hints from theory refs: ${analysis.hints.slice(0, 3).join(' | ') || 'none'}.`,
    `Sample past stems: ${analysis.hotQuestions.slice(0, 8).map(q => q.question).join(' / ')}`,
  ].join('\n')
  const prompt = `You predict likely university exam questions from bank evidence only. Do NOT copy sample stems — write NEW questions in the same style.\n\n${evidence}\n\nWrite exactly ${count} predicted questions. Cover hot topics first, include at least one from coverage gaps if listed, and match the format mix. Return ONLY a JSON array of objects: [{"question":"...","topic":"...","format":"mcq"|"theory","marks":"10 marks"}].`
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 30000)
  let res
  try {
    res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
        'HTTP-Referer': process.env.FRONTEND_URL || 'https://gss-quiz.workers.dev',
        'X-Title': 'Apex Predictor',
      },
      body: JSON.stringify({ model, messages: [{ role: 'user', content: prompt }], temperature: 0.6, max_tokens: 1400 }),
    })
  } catch { return [] } finally { clearTimeout(timer) }
  if (!res.ok) return []
  const data = await res.json().catch(() => ({}))
  const text = data.choices?.[0]?.message?.content || ''
  const m = text.match(/\[[\s\S]*\]/)
  if (!m) return []
  try { return JSON.parse(m[0]) } catch { return [] }
}

// Full prediction pass: bank analysis → grounded generation when a model
// key is configured, otherwise the closest real past questions as the
// practice set. Either way every item carries server-computed evidence.
export async function composePredictions(rawCode, count = 8, { topic = '' } = {}) {
  const n = Math.min(Math.max(Number(count) || 8, 1), 12)
  const analysis = await analyzeCourse(rawCode, { topicFocus: topic })
  if (!analysis.topics.length && !analysis.totalQuestions && !analysis.totalTheoryRefs) {
    return { analysis, predictions: [], mode: 'bank' }
  }

  if (resolveAiConfig().apiKey) {
    try {
      const rawItems = await composeWithModel(analysis, n)
      const generated = attachEvidence(analysis, rawItems)
      if (generated.length) return { analysis, predictions: generated.slice(0, n), mode: 'generated' }
    } catch {}
  }

  // Deterministic fallback: the hottest real stems, deduped by stem text.
  const seen = new Set()
  const bankItems = []
  for (const q of analysis.hotQuestions) {
    const key = normStem(q.question)
    if (!key || seen.has(key)) continue
    seen.add(key)
    const { confidence, basis } = basisFor(analysis, q.topic)
    bankItems.push({ question: q.question.slice(0, 600), topic: q.topic, format: q.format, confidence, basis })
    if (bankItems.length >= n) break
  }
  return { analysis, predictions: bankItems, mode: 'bank' }
}
