import { getCollection } from '@/lib/db'

// Tasks are generated from real gaps in the bank: a course with topics but
// no PDFs, no videos, few past questions or no topic notes becomes a
// contribution task. Nothing here is invented — every count is live.
export const TASK_TYPES = {
  missing_resources: { label: 'Missing resources', tab: 'pdf' },
  past_questions: { label: 'Past questions', tab: null },
  video_resources: { label: 'Video lessons', tab: 'video' },
  audio_resources: { label: 'Audiobooks', tab: 'audio' },
  topic_completion: { label: 'Topic notes', tab: 'text' },
  verification: { label: 'Needs verification', tab: null },
}

export function normCode(code) {
  return String(code || '').toUpperCase().replace(/\s+/g, ' ').trim()
}

export function levelOf(code) {
  const m = String(code || '').match(/\d{3}/)
  return m ? `${m[0][0]}00 level` : ''
}

export function deptOf(code) {
  return String(code || '').match(/^[A-Z]+/)?.[0] || ''
}

// Department → course-code prefixes. Departments and course codes don't
// line up 1:1 (Computer Science runs both COS and CSC codes), so scope
// filtering works on prefix groups, not single codes.
const CODE_GROUPS = {
  COS: ['COS', 'CSC'],
  CSC: ['COS', 'CSC'],
  ICT: ['ICT', 'IFT'],
  IFT: ['IFT', 'ICT'],
  CYB: ['CYB'],
  MTH: ['MTH'],
  STA: ['STA'],
  PHY: ['PHY'],
  CHM: ['CHM'],
  INS: ['INS'],
}

const NAME_TO_CODE = {
  'computer science': 'COS',
  'software engineering': 'CSC',
  'information technology': 'ICT',
  'cybersecurity': 'CYB',
  'data science': 'CSC',
  'mathematics': 'MTH',
  'statistics': 'STA',
  'physics': 'PHY',
  'chemistry': 'CHM',
  'insurance': 'INS',
}

// Accepts either a plain department name ("Computer Science") or the
// catalogued form ("Computer Science (COS)").
export function programmeCodeOf(department) {
  const raw = String(department || '')
  const parens = raw.match(/\(([A-Za-z]{2,5})\)\s*$/)
  if (parens) return parens[1].toUpperCase()
  return NAME_TO_CODE[raw.trim().toLowerCase()] || null
}

export function prefixesForProgramme(code) {
  const c = String(code || '').toUpperCase()
  return CODE_GROUPS[c] || (c ? [c] : null)
}

const PUBLIC_MATCH = { isPublic: { $ne: false }, status: { $nin: ['pending', 'rejected', 'revoked'] } }

async function groupCount(colName, match, groupId) {
  const col = await getCollection(colName)
  const docs = await col.aggregate([
    { $match: match },
    { $group: { _id: groupId, n: { $sum: 1 } } },
  ]).toArray().catch(() => [])
  const out = {}
  for (const d of docs) {
    const code = normCode(typeof d._id === 'object' && d._id?.code ? d._id.code : d._id)
    if (!code) continue
    if (typeof d._id === 'object' && d._id?.code) {
      out[code] = out[code] || {}
      out[code][d._id.kind] = d.n
    } else {
      out[code] = d.n
    }
  }
  return out
}

export async function generateTasks({ prefixes = null } = {}) {
  const [topicsByCourse, matsByKind, questionsByCourse, readingsByCourse, coursesCol] = await Promise.all([
    groupCount('curriculum_topics', {}, '$courseCode'),
    groupCount('user_materials', PUBLIC_MATCH, { code: '$courseCode', kind: '$itemKind' }),
    groupCount('questions', {}, '$courseCode'),
    groupCount('readings', { status: { $nin: ['pending', 'rejected', 'revoked'] } }, '$courseCode'),
    getCollection('courses').then(c => c.find({}).project({ code: 1, title: 1, color: 1 }).toArray()).catch(() => []),
  ])
  const meta = {}
  for (const c of coursesCol) meta[normCode(c.code)] = c

  const tasks = []
  for (const [code, topics] of Object.entries(topicsByCourse)) {
    // Only real catalogue courses: curriculum_topics also holds huge
    // scraped topic banks under codes that are not courses in the app.
    if (coursesCol.length && !meta[code]) continue
    if (prefixes && !prefixes.includes(deptOf(code))) continue
    if (!topics || topics < 5) continue
    const kinds = matsByKind[code] || {}
    const pdfs = kinds.pdf || 0
    const videos = kinds.video || 0
    const audios = kinds.audio || 0
    const questions = questionsByCourse[code] || 0
    const readings = readingsByCourse[code] || 0
    const base = {
      courseCode: code,
      courseTitle: meta[code]?.title || '',
      color: meta[code]?.color || null,
      dept: deptOf(code),
      level: levelOf(code),
      topics,
    }
    const push = (type, label, detail, points, count) =>
      tasks.push({ key: `${type}:${code}`, type, label, detail, points, count, ...base })

    // Thresholds are conservative on purpose: a task should mean
    // "noticeably underserved", not "one file short of complete".
    if (pdfs === 0) push('missing_resources', `Upload resources for ${code}`, `${topics} topics — no books, notes or PDFs yet`, 30, topics)
    else if (pdfs < 3) push('missing_resources', `Add more resources for ${code}`, `Only ${pdfs} PDF${pdfs === 1 ? '' : 's'} for ${topics} topics`, 20, topics)
    if (questions < 10) push('past_questions', `Add past questions for ${code}`, `${questions} past questions in the bank — help students practice`, 25, questions)
    if (videos < 5) push('video_resources', `Add video lessons for ${code}`, `${videos} videos so far for ${topics} topics`, videos === 0 ? 20 : 12, videos)
    if (audios === 0) push('audio_resources', `Add audiobooks for ${code}`, 'No audio version yet — record or upload chapter audio', 20, 0)
    if (readings === 0) push('topic_completion', `Complete topic notes for ${code}`, `No topic notes yet across ${topics} topics`, 20, topics)
    if (pdfs >= 2) push('verification', `Verify materials for ${code}`, `${pdfs} resources to check for accuracy and usefulness`, 15, pdfs)
  }

  tasks.sort((a, b) => b.points - a.points || b.topics - a.topics || a.courseCode.localeCompare(b.courseCode))
  return tasks.slice(0, 30)
}

// Single source of truth for points, shared by /me and the leaderboard
// so the two views can never disagree.
export const POINTS_PER_MATERIAL = 10

export function ownerExpr() {
  return { $ifNull: ['$uploaderEmail', '$ownerEmail'] }
}
