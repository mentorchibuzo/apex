// Section-level reading assignment for course topic pages.
//
// Whole-chapter keyword matching scattered entire chapters under many
// topics at once. Instead: split each reading at its <h3> headings and
// assign every SECTION to its single best-matching topic (heading
// affinity first, chapter-level affinity as fallback), in reading
// order. Sections that match nothing are left unassigned — a topic
// with nothing genuinely about it stays empty rather than receiving
// blunted, misfiled text. The compiled book (source 'book') carries
// the same sections as the chapter readings, so it is assigned LAST
// and exact duplicates are dropped.
import { tokens } from './topic-match.js'

// Light stemming so "systems" matches "system" (topics are syllabus
// prose; headings are terse).
function stem(w) {
  return w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w
}

export function stemTokens(text) {
  // Expand "I/O" first — tokenizing it raw leaves only "system" from
  // titles like "I/O systems", which then matches everything generic.
  return tokens(String(text || '').replace(/i\/o/gi, ' input output ')).map(stem)
}

function stripTags(html) {
  return String(html || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
}

// Split reading HTML into sections at <h3> boundaries. Markup before
// the first heading (chapter <h2> title, intro paragraphs, <hr>
// separators from compiled books) is buffered and prepended to the
// following section so nothing is lost or orphaned.
export function splitReadingSections(html) {
  const src = String(html || '')
  if (!/<h3[\s>]/i.test(src)) return []
  const parts = src.split(/(<h3\b[^>]*>.*?<\/h3>)/gis)
  const sections = []
  let buffer = ''
  let current = null
  for (const part of parts) {
    if (/^<h3[\s>]/i.test(part)) {
      if (current) sections.push(current)
      const heading = stripTags(part)
      current = { heading, html: buffer + part }
      buffer = ''
    } else if (current) {
      current.html += part
    } else {
      buffer += part
    }
  }
  if (current) {
    current.html += buffer
    sections.push(current)
  }
  return sections.filter(s => s.heading)
}

// Geometric-mean overlap score between two token sets (same family of
// scoring as topic-match: rewards coverage of both sides).
function scoreSets(aSet, bSet) {
  if (!aSet.size || !bSet.size) return 0
  let overlap = 0
  for (const w of aSet) if (bSet.has(w)) overlap++
  if (!overlap) return 0
  return { score: overlap / Math.sqrt(aSet.size * bSet.size), overlap }
}

function bestTopicFor(tokenSet, topicTokenSets) {
  let bestIdx = -1
  let bestScore = 0
  let bestOverlap = 0
  topicTokenSets.forEach((ts, i) => {
    const r = scoreSets(tokenSet, ts)
    if (r && (r.score > bestScore || (r.score === bestScore && r.overlap > bestOverlap))) {
      bestIdx = i; bestScore = r.score; bestOverlap = r.overlap
    }
  })
  return { idx: bestIdx, score: bestScore, overlap: bestOverlap }
}

// Best topic for a token set: most shared tokens wins; ties go to the
// earliest topic in course order (long syllabus sentences with many
// tokens must not outvote the natural first match on coverage alone).
function pickTopic(tokenSet, topicTokenSets) {
  let best = { idx: -1, overlap: 0, score: 0 }
  topicTokenSets.forEach((ts, i) => {
    const r = scoreSets(tokenSet, ts)
    if (!r) return
    if (r.overlap > best.overlap) {
      best = { idx: i, overlap: r.overlap, score: r.score }
    }
  })
  return best
}

// Assign reading sections to topics.
// readings: [{ _id, title, content, order, source, authorEmail, coverUrl, cover }]
// topics:   [{ title }] in course order
// Returns Map topicIndex -> [{ heading, html, reading, sectionIdx, score }]
export function assignSectionsToTopics(readings, topics) {
  const byTopic = new Map()
  const topicTokenSets = (topics || []).map(t => new Set(stemTokens(t.title)))
  if (!topicTokenSets.length) return byTopic

  // Chapters first (order asc), compiled book last — dedupe then keeps
  // the chapter copy of any duplicated section.
  const ordered = [...(readings || [])].sort((a, b) => {
    const aBook = a.source === 'book' ? 1 : 0
    const bBook = b.source === 'book' ? 1 : 0
    if (aBook !== bBook) return aBook - bBook
    return (a.order ?? 0) - (b.order ?? 0)
  })

  const seen = new Set()
  const push = (idx, item) => {
    if (!byTopic.has(idx)) byTopic.set(idx, [])
    byTopic.get(idx).push(item)
  }
  // Dedupe anchored at the heading text itself, so the book's copy of
  // a section (prefixed by chapter <h2>/<hr> buffers) still collides.
  const dedupeKeyFor = (sec) => {
    const text = stripTags(sec.html)
    const hi = text.toLowerCase().indexOf(sec.heading.toLowerCase())
    const from = hi >= 0 ? hi : 0
    return `${sec.heading.toLowerCase()}::${text.slice(from, from + 160).toLowerCase()}`
  }
  const numOf = (heading) => {
    const m = String(heading || '').match(/^\s*(\d+(?:\.\d+)*)\b/)
    return m ? m[1] : null
  }

  for (const reading of ordered) {
    const sections = splitReadingSections(reading.content)
    const titleTokens = new Set(stemTokens(reading.title))
    const unionTokens = new Set([
      ...titleTokens,
      ...sections.flatMap(s => stemTokens(s.heading)),
    ])
    // Chapter fallback: the chapter TITLE's best topic wins (it's the
    // chapter's declared subject); heading-union breadth only breaks
    // in when the title alone is thin (e.g. "Process Management" vs
    // the topic's "processes, threads, CPU scheduling...").
    const byTitle = pickTopic(titleTokens, topicTokenSets)
    const byUnion = pickTopic(unionTokens, topicTokenSets)
    let chapterIdx = -1
    if (byTitle.overlap >= 2) chapterIdx = byTitle.idx
    else if (byUnion.overlap >= 3) chapterIdx = byUnion.idx
    else if (byTitle.overlap >= 1) chapterIdx = byTitle.idx

    if (!sections.length) {
      // No headings to split on: single-home the whole reading.
      if (chapterIdx < 0) continue
      const key = `whole:${reading._id}`
      if (seen.has(key)) continue
      seen.add(key)
      push(chapterIdx, {
        heading: reading.title || 'Reading',
        html: reading.content || '',
        reading,
        sectionIdx: 0,
        score: byUnion.score,
        whole: true,
      })
      continue
    }

    // Confident assignments by section number, for parent inheritance
    // (e.g. 1.4.1 inherits 1.4's topic when its own heading is thin).
    const confidentByNum = new Map()
    sections.forEach((sec, sectionIdx) => {
      const headTokens = new Set(stemTokens(sec.heading))
      const best = pickTopic(headTokens, topicTokenSets)
      // Confident: ≥2 shared tokens covering at least half (geometric)
      // of both sides, or a lone distinctive token as the whole heading.
      const strongSingle = best.overlap === 1 && headTokens.size === 1
        && [...bestTopicTokenFor(headTokens, topicTokenSets, best.idx)].some(w => w.length >= 6)
      const confident = best.idx >= 0 && ((best.overlap >= 2 && best.score >= 0.5) || strongSingle)
      // Parent-section inheritance: children stay with their parent's
      // topic unless their own heading matches another topic MORE.
      const num = numOf(sec.heading)
      let parentIdx = -1
      if (num) {
        for (let j = sectionIdx - 1; j >= 0; j--) {
          const pn = numOf(sections[j].heading)
          if (pn && (num.startsWith(pn + '.') || num === pn) && confidentByNum.has(pn)) {
            parentIdx = confidentByNum.get(pn)
            break
          }
          // Parent existed but wasn't confident — keep climbing to grandparents.
        }
      }
      let idx = -1
      if (confident) {
        idx = best.idx
        if (parentIdx >= 0 && parentIdx !== best.idx) {
          const parentOverlap = scoreSets(headTokens, topicTokenSets[parentIdx])?.overlap || 0
          if (best.overlap <= parentOverlap) idx = parentIdx
        }
      } else if (parentIdx >= 0) {
        idx = parentIdx
      }
      if (idx < 0) idx = chapterIdx
      if (confident && num) confidentByNum.set(num, idx)
      if (idx < 0) return // matches nothing — leave topics clean
      const dedupeKey = dedupeKeyFor(sec)
      if (seen.has(dedupeKey)) return
      seen.add(dedupeKey)
      push(idx, {
        heading: sec.heading,
        html: sec.html,
        reading,
        sectionIdx,
        score: best.score,
      })
    })
  }
  return byTopic
}

function bestTopicTokenFor(headTokens, topicTokenSets, idx) {
  if (idx < 0) return []
  const ts = topicTokenSets[idx]
  return [...headTokens].filter(w => ts.has(w))
}
