'use client'

// Global profile-completion prompt for signed-in users whose school /
// department / level is missing or no longer on the canonical lists
// (see lib/profile-review). YearCheckPrompt deliberately skips these
// users, so this prompt is the single owner of the needs-review state.
// Dismissal snoozes for 7 days; saving clears the flag everywhere.
import { useState, useEffect } from 'react'
import { ChevronDown, Loader2, UserRound } from 'lucide-react'
import { getUser, setUser, apiPutProfile } from '@/lib/auth'
import { DEPARTMENTS, LEVELS } from '@/lib/departments'
import NIGERIAN_UNIVERSITIES from '@/lib/universities'
import { reviewProfile } from '@/lib/profile-review'

const STORAGE_KEY = 'apex_profile_prompted'
const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000

function getDismissedAt() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return 0
    const ts = Number(raw)
    return isNaN(ts) ? 0 : ts
  } catch { return 0 }
}

const selectCls = 'w-full appearance-none rounded-full border border-transparent bg-muted/70 py-3 pl-4 pr-10 text-sm font-medium outline-none transition-all focus:border-primary/40 focus:bg-card'

function Field({ label, value, onChange, options, placeholder }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{label}</span>
      <span className="relative block">
        <select value={value} onChange={onChange} className={selectCls}>
          <option value="">{placeholder}</option>
          {options.map(o => <option key={o} value={o}>{o}</option>)}
        </select>
        <ChevronDown className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      </span>
    </label>
  )
}

export default function ProfileCompletePrompt() {
  const [show, setShow] = useState(false)
  const [school, setSchool] = useState('')
  const [department, setDepartment] = useState('')
  const [level, setLevel] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const user = getUser()
    if (!user || !user.email) return
    const r = reviewProfile(user)
    if (!r.needsSchool && !r.needsDept && !r.needsLevel) return

    const dismissedAt = getDismissedAt()
    if (dismissedAt && Date.now() - dismissedAt < SEVEN_DAYS) return

    setSchool(r.needsSchool ? '' : (user.school || ''))
    setDepartment(r.needsDept ? '' : (user.department || ''))
    setLevel(r.needsLevel ? '' : (user.level || ''))
    setShow(true)
  }, [])

  async function handleSave() {
    if (!school) { setError('Please select your school.'); return }
    if (!department) { setError('Please select your department.'); return }
    if (!level) { setError('Please select your level.'); return }
    setError('')
    setSaving(true)
    try {
      const data = await apiPutProfile({ school, department, level })
      const user = getUser()
      setUser({ ...user, school: data.school, department: data.department, level: data.level })
      localStorage.removeItem(STORAGE_KEY)
      setShow(false)
    } catch (e) {
      if (e?.code === 'SESSION_EXPIRED') {
        try { window.location.href = '/auth' } catch {}
        return
      }
      setError(e?.message || 'Failed to save')
    } finally {
      setSaving(false)
    }
  }

  function handleDismiss() {
    try { localStorage.setItem(STORAGE_KEY, String(Date.now())) } catch {}
    setShow(false)
  }

  if (!show) return null

  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-2xl border bg-card p-5 shadow-2xl sm:p-6 [animation:tab-rise_.35s_ease-out_both]">
        <div className="flex flex-col items-center text-center">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
            <UserRound className="size-6" />
          </span>
          <h3 className="mt-3 text-lg font-extrabold tracking-tight">Complete your profile</h3>
          <p className="mt-1 max-w-[280px] text-[13px] leading-relaxed text-muted-foreground">
            Tell us your school, department and level so Apex fits your courses.
          </p>
        </div>

        <div className="mt-5 space-y-3.5">
          <Field label="School" value={school} onChange={e => { setSchool(e.target.value); setError('') }} options={NIGERIAN_UNIVERSITIES} placeholder="Select school" />
          <Field label="Department" value={department} onChange={e => { setDepartment(e.target.value); setError('') }} options={DEPARTMENTS} placeholder="Select department" />
          <Field label="Level" value={level} onChange={e => { setLevel(e.target.value); setError('') }} options={LEVELS} placeholder="Select level" />

          {!!error && <p className="text-center text-xs font-semibold text-red-500">{error}</p>}

          <button
            onClick={handleSave}
            disabled={saving || !school || !department || !level}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-primary py-3 text-sm font-bold text-primary-foreground transition-all hover:opacity-90 active:scale-[0.99] disabled:opacity-50"
          >
            {saving ? <Loader2 className="size-4 animate-spin" /> : 'Save'}
          </button>
          <button onClick={handleDismiss} className="w-full py-1 text-[13px] font-semibold text-muted-foreground transition-colors hover:text-foreground">
            Skip for now
          </button>
        </div>
      </div>
    </div>
  )
}
