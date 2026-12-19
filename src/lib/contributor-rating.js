// Contributor rating — chess-like: approvals add rating points, declines
// take them away, so the score always moves with every verdict instead of
// sitting still. Plus the slower signals: approval rate (usefulness),
// course breadth, badges earned, contribution streak, leaderboard standing.
// 0–100 score → level 1–5.
const LEVELS = ['Novice', 'Contributor', 'Rising Star', 'Pro', 'Legend']
export const RATING_PER_APPROVAL = 10
export const RATING_PER_DECLINE = 0

export function contributorRating({
  approved = 0,
  total = 0,
  rejected = 0,
  courses = 0,
  rank = null,
  totalContributors = 0,
  badgesWon = 0,
  badgesTotal = 0,
  streak = 0,
  cards = 0,
} = {}) {
  const rate = total > 0 ? approved / total : 0
  const parts = [
    // Win points: +10 per approved item, volume capped at 40 (4 items).
    // Earlier scalings (/50, then /10 = 4pts/item) made a new
    // contributor's first approvals worth <1–4 pts and round away.
    // Authored flashcards count as 0.2 approved-items each (2pts at the
    // same 10pts-per-item scale) so card work moves the rating too.
    Math.min((approved + cards * 0.2) * RATING_PER_APPROVAL, 40),
    rate * 20,
    Math.min(courses / 5, 1) * 10,
    (badgesTotal > 0 ? badgesWon / badgesTotal : 0) * 15,
    Math.min(streak / 30, 1) * 10,
    rank && totalContributors
      ? Math.max(0, 1 - (rank - 1) / totalContributors) * 5
      : 0,
  ]
  // Declines cost no points directly — contributors shouldn't be scared
  // to submit. They only dilute the approval-rate share above.
  const score = Math.max(0, Math.min(100, Math.round(parts.reduce((a, b) => a + b, 0) - rejected * RATING_PER_DECLINE)))
  const level = Math.min(5, Math.floor(score / 20) + 1)
  return {
    score,
    level,
    label: LEVELS[level - 1],
    progress: level >= 5 ? 1 : (score % 20) / 20,
  }
}
