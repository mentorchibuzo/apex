// Single source of truth for day-streak math (was implemented in five
// places with divergent rules). One convention everywhere:
// - days are LOCAL calendar days (yyyy-mm-dd via dayKeyOf)
// - a streak ending today OR yesterday still counts (grace day):
//   missing today alone doesn't zero it, missing both does.

// Local calendar-day key for a Date / ISO string / timestamp.
// Returns null for unparseable input.
export function dayKeyOf(input) {
  try {
    const t = input instanceof Date ? input : new Date(input)
    if (isNaN(t)) return null
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
  } catch { return null }
}

function hasDay(daySet, key) {
  if (!daySet || !key) return false
  if (daySet instanceof Set) return daySet.has(key)
  if (Array.isArray(daySet)) return daySet.includes(key)
  return !!daySet[key]
}

// Current streak: consecutive active days ending today, or yesterday
// (grace). daySet: Set/array/object of yyyy-mm-dd keys.
export function streakFromDayKeys(daySet) {
  if (!daySet) return 0
  const probe = new Date()
  if (!hasDay(daySet, dayKeyOf(probe))) probe.setDate(probe.getDate() - 1)
  let streak = 0
  while (hasDay(daySet, dayKeyOf(probe))) {
    streak += 1
    probe.setDate(probe.getDate() - 1)
  }
  return streak
}

// Longest run of consecutive days in the set.
export function bestStreakFromDayKeys(daySet) {
  if (!daySet) return 0
  const keys = (daySet instanceof Set ? [...daySet] : Array.isArray(daySet) ? daySet : Object.keys(daySet))
    .filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k))
    .sort()
  let best = 0
  let run = 0
  let prev = null
  for (const k of keys) {
    if (prev) {
      const gap = Math.round((new Date(`${k}T00:00:00`) - new Date(`${prev}T00:00:00`)) / 86400000)
      run = gap === 1 ? run + 1 : 1
    } else {
      run = 1
    }
    if (run > best) best = run
    prev = k
  }
  return best
}
