// Path -> human presence label for live sessions.
// Phase 1: used for mock labels. Phase 2: LiveActivityTracker maps the
// current route through this on every navigation and heartbeats it.
function prettyCode(seg) {
  return decodeURIComponent(String(seg || '')).replace(/[-_]+/g, ' ').trim().toUpperCase()
}

function prettyTopic(seg) {
  const t = decodeURIComponent(String(seg || '')).replace(/[-_]+/g, ' ').trim()
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : ''
}

export function activityForPath(pathname) {
  const segs = String(pathname || '/').split('/').filter(Boolean)
  const first = segs[0] || ''

  if (first === 'alex') return { kind: 'ai', label: 'AI Tutor' }
  if (first === 'read') return { kind: 'reading', label: 'Reading' }
  if (first === 'practice' && segs[1] === 'live') return { kind: 'live', label: 'Live session' }
  if (first === 'practice') return { kind: 'practice', label: 'Practice' }
  if (first === 'plan') return { kind: 'plan', label: 'Planning' }
  if (first === 'groups' || first === 'dm' || first === 'messages') return { kind: 'chat', label: 'Groups chat' }
  if (first === 'leaderboard') return { kind: 'rankings', label: 'Rankings' }
  if (first === 'profile') return { kind: 'profile', label: 'Profile' }
  if (first === 'search') return { kind: 'search', label: 'Searching' }
  if (first === 'folders') return { kind: 'library', label: 'Library' }
  if (first === 'courses' && segs[1]) {
    const code = prettyCode(segs[1])
    if (segs[2] === 'quiz') return { kind: 'quiz', label: `Practice — Quiz · ${code}` }
    if (segs[2] === 'theory') return { kind: 'theory', label: `Theory · ${code}` }
    if (segs[2] === 'flashcards') return { kind: 'flashcards', label: `Flashcards · ${code}` }
    return { kind: 'course', label: `Course · ${code}` }
  }
  if (!first) return { kind: 'home', label: 'Home' }

  // Course catchers: /[course] and /[course]/[topic] run quizzes.
  if (/^[a-z]{2,12}\d{1,4}$/i.test(first)) {
    const code = prettyCode(first)
    if (segs[1]) {
      const topic = prettyTopic(segs[1])
      return { kind: 'quiz', label: topic ? `Practice — Quiz · ${code} · ${topic}` : `Practice — Quiz · ${code}` }
    }
    return { kind: 'course', label: `Course · ${code}` }
  }

  const name = first.replace(/[-_]+/g, ' ').trim()
  return { kind: 'browse', label: name ? name.charAt(0).toUpperCase() + name.slice(1) : 'Browsing' }
}
