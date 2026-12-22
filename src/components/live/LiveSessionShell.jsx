'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Coffee, Copy, EllipsisVertical, HelpCircle, MessageCircle, Mic, MicOff, Minimize2,
  PhoneOff, SlidersHorizontal, Users,
} from 'lucide-react'
import { toast } from 'sonner'
import { formatElapsed } from '@/lib/live-lecture'
import { DEFAULT_LIVE_SETTINGS, MOCK_CHECKIN, MOCK_SESSION } from '@/lib/live/mock-session'
import { useLiveSession } from '@/components/live/LiveSessionProvider'
import PeoplePanel from '@/components/live/PeoplePanel'
import LiveChatPanel from '@/components/live/LiveChatPanel'
import BreakOverlay from '@/components/live/BreakOverlay'
import QuestionCheckinOverlay from '@/components/live/QuestionCheckinOverlay'
import Whiteboard from '@/components/live/Whiteboard'
import Backpack from '@/components/live/Backpack'
import NoteTool from '@/components/live/NoteTool'
import TimerTool from '@/components/live/TimerTool'
import TasksTool from '@/components/live/TasksTool'
import ResourcesWindow from '@/components/live/ResourcesWindow'

const BREAK_SECONDS = 5 * 60

function Toggle({ on, onChange, label, hint }) {
  return (
    <div className="flex items-center gap-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold">{label}</p>
        {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
      </div>
      <button
        role="switch"
        aria-checked={on}
        aria-label={label}
        onClick={() => onChange(!on)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on ? 'bg-primary' : 'bg-muted-foreground/30'}`}
      >
        <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-all ${on ? 'left-[22px]' : 'left-0.5'}`} />
      </button>
    </div>
  )
}

function ControlButton({ label, active, danger, disabled, onClick, hideOnMobile, mobileOnly, children }) {
  const display = hideOnMobile ? 'hidden md:flex' : mobileOnly ? 'flex md:hidden' : 'flex'
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`${display} size-11 shrink-0 items-center justify-center rounded-full shadow-md transition-all active:scale-95 disabled:opacity-35 sm:size-12 ${
        danger
          ? 'bg-red-600 text-white hover:bg-red-500'
          : active
            ? 'bg-primary text-primary-foreground'
            : 'border bg-card hover:bg-muted'
      }`}
    >
      {children}
    </button>
  )
}

// Meet-like live session screen (mock phase): massive workspace on a grid
// mat, small member panel by the side, backpack tools, bottom controls.
// Session state itself lives in LiveSessionProvider (root layout) — this
// page is just the expanded view; leaving it minimizes to the floating
// dock instead of disconnecting. Phase 2: provider swaps mock transport
// for polling, this shell stays.
export default function LiveSessionShell({ code }) {
  const router = useRouter()
  const {
    minimized, setMinimized, startSession, endSession, minimizeIfActive,
    code: storedCode, members, messages, elapsedSec, sendMessage, awardSelfPoints,
  } = useLiveSession()
  const [chatOpen, setChatOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [peopleOpen, setPeopleOpen] = useState(false)
  const [micOn, setMicOn] = useState(false)
  const [boardOpen, setBoardOpen] = useState(false)
  const [noteOpen, setNoteOpen] = useState(false)
  const [noteText, setNoteText] = useState('')
  const [resourcesOpen, setResourcesOpen] = useState(false)
  const [timerOpen, setTimerOpen] = useState(false)
  const [tasksOpen, setTasksOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  // Panel layering: last-interacted tool is on top. Bounded order array
  // (z = 2 + index) so panels always stay below backpack (30) / break (35).
  const [toolOrder, setToolOrder] = useState(['note', 'tasks', 'timer', 'resources'])
  const [settings, setSettings] = useState(DEFAULT_LIVE_SETTINGS)
  const [phase, setPhase] = useState('focus') // focus | break (check-in is an overlay lock)
  const [breakLeft, setBreakLeft] = useState(BREAK_SECONDS)
  const [checkinSeq, setCheckinSeq] = useState(0)
  const [checkinOpen, setCheckinOpen] = useState(false)

  // Entering the session page starts the session (or resumes it expanded —
  // e.g. coming back via the floating dock's Expand, or StrictMode remount).
  useEffect(() => {
    startSession(code)
    setMinimized(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Leaving this page (back button, tab switch, deep link) auto-minimizes
  // to the floating dock; the session lives in the layout provider, so
  // navigation never disconnects it. Leave sets active=false first (its
  // ref flips synchronously), so this cleanup correctly no-ops then.
  useEffect(() => () => minimizeIfActive(), [minimizeIfActive])

  // Side member panel: persistent column on md+, slide-over drawer below.
  // Start closed (mobile-first paint), then open it on wider screens.
  useEffect(() => {
    try {
      if (window.matchMedia('(min-width: 768px)').matches) setPeopleOpen(true)
    } catch {}
  }, [])

  const sessionCode = (code || storedCode || MOCK_SESSION.code).toUpperCase()
  const elapsedLabel = formatElapsed(elapsedSec)
  const breakLabel = formatElapsed(breakLeft)

  // Break countdown: at zero the session resumes focus on its own.
  useEffect(() => {
    if (phase !== 'break') return undefined
    const t = setInterval(() => {
      setBreakLeft(s => {
        if (s <= 1) {
          setPhase('focus')
          toast.success('Break over — back to focus')
          return BREAK_SECONDS
        }
        return s - 1
      })
    }, 1000)
    return () => clearInterval(t)
  }, [phase])

  function startBreak() {
    if (!settings.breaksEnabled) return
    setBreakLeft(BREAK_SECONDS)
    setPhase('break')
    setChatOpen(false)
    toast('Break started — 5 minutes')
  }

  function startCheckin() {
    if (!settings.checkinsEnabled) return
    setCheckinSeq(s => s + 1)
    setCheckinOpen(true)
  }

  function onCheckinAnswered(correct) {
    if (correct) {
      awardSelfPoints(MOCK_CHECKIN.points)
      toast.success(`+${MOCK_CHECKIN.points} points`)
    }
  }

  function copyCode() {
    try { navigator.clipboard?.writeText(sessionCode) } catch {}
    toast.success('Session code copied')
  }

  function leave() {
    endSession()
    router.push('/practice')
  }

  // On phones the people panel is a drawer — close it before opening chat/settings.
  function closeMobilePeople() {
    try { if (window.innerWidth < 768) setPeopleOpen(false) } catch {}
  }

  function raiseTool(key) {
    setToolOrder(prev => [...prev.filter(k => k !== key), key])
  }

  function zFor(key) {
    return 2 + toolOrder.indexOf(key)
  }

  function toggleTool(key) {
    if (key === 'board') setBoardOpen(v => !v)
    else if (key === 'note') setNoteOpen(v => !v)
    else if (key === 'resources') setResourcesOpen(v => !v)
    else if (key === 'timer') setTimerOpen(v => !v)
    else if (key === 'tasks') setTasksOpen(v => !v)
    // A tool you just opened/interacted with comes to the front.
    if (key !== 'board') raiseTool(key)
  }

  function setFloat(on) {
    setSettings(s => ({ ...s, canFloat: on }))
    if (!on) setMinimized(false)
  }

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-background">
      {/* Keep the full session mounted while minimized (hidden, not unmounted)
          so whiteboard strokes survive minimize/restore. */}
      <div className={minimized ? 'hidden' : 'contents'}>
          {/* Slim Meet-style header */}
          <header className="flex items-center gap-2 px-2 pb-1 pt-[max(0.5rem,env(safe-area-inset-top))] sm:px-3 sm:pt-[max(0.75rem,env(safe-area-inset-top))]">
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-red-600 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-white">
              <span className="relative flex size-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75" />
                <span className="relative inline-flex size-2 rounded-full bg-white" />
              </span>
              Live
            </span>
            <span className="min-w-0 flex-1 truncate text-sm font-extrabold">{MOCK_SESSION.title}</span>
            <span className="shrink-0 text-sm font-bold tabular-nums text-muted-foreground">{elapsedLabel}</span>
            <button
              onClick={copyCode}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border bg-card px-2.5 py-1 text-[11px] font-bold transition-all active:scale-95"
              aria-label="Copy session code"
            >
              <Copy className="size-3" /> {sessionCode}
            </button>
          </header>

          {/* Massive workspace (left) + small member panel (right side).
              The workspace starts empty on a subtle small-grid mat; tools
              (whiteboard, note, resources, timer, tasks) are added/removed
              from the floating backpack. Phase 3 adds material pull. */}
          <div className="flex min-h-0 flex-1 gap-3 px-0 sm:px-3">
            <main
              className="relative min-w-0 flex-1 overflow-hidden rounded-none border-y border-dashed bg-muted/20 sm:rounded-[2rem] sm:border"
              style={{
                backgroundImage: 'linear-gradient(to right, rgb(128 128 128 / 0.055) 1px, transparent 1px), linear-gradient(to bottom, rgb(128 128 128 / 0.055) 1px, transparent 1px)',
                backgroundSize: '22px 22px',
              }}
            >
              {boardOpen ? (
                <Whiteboard
                  onClose={() => { setBoardOpen(false); toast('Whiteboard removed — add it again any time') }}
                />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
                  <p className="text-sm font-bold text-muted-foreground/70">Your workspace</p>
                  <p className="max-w-60 text-[11px] leading-relaxed text-muted-foreground/50">
                    Wide open — tap the backpack (bottom-right) to add tools: whiteboard, notes, resources, timer and tasks.
                  </p>
                </div>
              )}
              {noteOpen && <NoteTool value={noteText} onChange={setNoteText} onClose={() => setNoteOpen(false)} zIndex={zFor('note')} onRaise={() => raiseTool('note')} />}
              {tasksOpen && <TasksTool onClose={() => setTasksOpen(false)} zIndex={zFor('tasks')} onRaise={() => raiseTool('tasks')} />}
              {timerOpen && <TimerTool onClose={() => setTimerOpen(false)} zIndex={zFor('timer')} onRaise={() => raiseTool('timer')} />}
              {resourcesOpen && <ResourcesWindow onClose={() => setResourcesOpen(false)} zIndex={zFor('resources')} onRaise={() => raiseTool('resources')} />}
              <Backpack
                active={{ board: boardOpen, note: noteOpen, resources: resourcesOpen, timer: timerOpen, tasks: tasksOpen }}
                onToggleTool={toggleTool}
              />
              {phase === 'break' && (
                <BreakOverlay
                  secondsLeft={breakLeft}
                  label={breakLabel}
                  onEnd={() => { setPhase('focus'); toast.success('Back to focus') }}
                />
              )}
            </main>

            {peopleOpen && (
              <>
                <button
                  aria-label="Close people panel"
                  onClick={() => setPeopleOpen(false)}
                  className="fixed inset-0 z-30 bg-black/40 md:hidden"
                />
                <aside className="fixed inset-y-0 right-0 z-40 flex w-[280px] max-w-[85vw] flex-col border-l bg-background shadow-2xl md:static md:z-auto md:w-60 md:shrink-0 md:rounded-[2rem] md:border md:bg-muted/30 md:shadow-none">
                  <PeoplePanel members={members} onClose={() => setPeopleOpen(false)} />
                </aside>
              </>
            )}
          </div>

          {/* Meet-style bottom controls */}
          <div className="flex items-center justify-center gap-2 px-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 sm:gap-3 sm:px-3 sm:pb-[max(1rem,env(safe-area-inset-bottom))]">
            <ControlButton label={micOn ? 'Mute microphone' : 'Unmute microphone'} active={micOn} onClick={() => setMicOn(v => !v)}>
              {micOn ? <Mic className="size-5" /> : <MicOff className="size-5" />}
            </ControlButton>
            <ControlButton label="Session chat" active={chatOpen} onClick={() => { setChatOpen(v => !v); setSettingsOpen(false); setMoreOpen(false); closeMobilePeople() }}>
              <MessageCircle className="size-5" />
            </ControlButton>
            <ControlButton label="Toggle people panel" active={peopleOpen} onClick={() => { setPeopleOpen(v => !v); setMoreOpen(false) }}>
              <Users className="size-5" />
            </ControlButton>
            {/* Secondary actions: full buttons on desktop, tucked into the
                More sheet on mobile so essentials + workspace get the room. */}
            <ControlButton label="Start break" hideOnMobile disabled={!settings.breaksEnabled || phase === 'break'} onClick={startBreak}>
              <Coffee className="size-5" />
            </ControlButton>
            <ControlButton label="Preview check-in question" hideOnMobile disabled={!settings.checkinsEnabled} onClick={startCheckin}>
              <HelpCircle className="size-5" />
            </ControlButton>
            <ControlButton label="Session settings" hideOnMobile active={settingsOpen} onClick={() => { setSettingsOpen(v => !v); setChatOpen(false); closeMobilePeople() }}>
              <SlidersHorizontal className="size-5" />
            </ControlButton>
            <ControlButton label="More session actions" mobileOnly active={moreOpen} onClick={() => { setMoreOpen(v => !v); setChatOpen(false); setSettingsOpen(false) }}>
              <EllipsisVertical className="size-5" />
            </ControlButton>
            <ControlButton label="Minimize session" disabled={!settings.canFloat} onClick={() => { setMinimized(true); router.push('/practice') }}>
              <Minimize2 className="size-5" />
            </ControlButton>
            <ControlButton label="Leave session" danger onClick={leave}>
              <PhoneOff className="size-5" />
            </ControlButton>
          </div>

          {chatOpen && (
            <LiveChatPanel
              messages={messages}
              canChat={settings.canChat}
              onClose={() => setChatOpen(false)}
              onSend={sendMessage}
            />
          )}

          {settingsOpen && (
            <div className="absolute inset-x-3 bottom-24 z-30 mx-auto w-[min(340px,calc(100vw-24px))] rounded-3xl border bg-background p-4 shadow-2xl sm:inset-x-auto sm:right-3 sm:mx-0">
              <p className="text-sm font-extrabold">Session settings</p>
              <p className="text-[11px] text-muted-foreground">Host preview — enforced in Phase 2.</p>
              <div className="mt-1 divide-y">
                <Toggle label="Chat allowed" hint="Members can message the room" on={settings.canChat} onChange={v => setSettings(s => ({ ...s, canChat: v }))} />
                <Toggle label="Floating allowed" hint="Members may minimize into the dock" on={settings.canFloat} onChange={setFloat} />
                <Toggle label="Breaks allowed" hint="Host can block the workspace" on={settings.breaksEnabled} onChange={v => setSettings(s => ({ ...s, breaksEnabled: v }))} />
                <Toggle label="Check-in questions" hint={`Lock-screen questions · ${settings.checkinPoints} pts each`} on={settings.checkinsEnabled} onChange={v => setSettings(s => ({ ...s, checkinsEnabled: v }))} />
              </div>
            </div>
          )}

          {moreOpen && (
            <div className="absolute inset-x-3 bottom-24 z-30 mx-auto w-[min(300px,calc(100vw-24px))] rounded-3xl border bg-background p-2 shadow-2xl md:hidden">
              <button
                onClick={() => { startBreak(); setMoreOpen(false) }}
                disabled={!settings.breaksEnabled || phase === 'break'}
                className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm font-bold transition-colors hover:bg-muted disabled:opacity-40"
              >
                <Coffee className="size-4 shrink-0" /> Start break
                {!settings.breaksEnabled && <span className="ml-auto text-[10px] font-semibold text-muted-foreground">off in settings</span>}
              </button>
              <button
                onClick={() => { startCheckin(); setMoreOpen(false) }}
                disabled={!settings.checkinsEnabled}
                className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm font-bold transition-colors hover:bg-muted disabled:opacity-40"
              >
                <HelpCircle className="size-4 shrink-0" /> Preview check-in question
                {!settings.checkinsEnabled && <span className="ml-auto text-[10px] font-semibold text-muted-foreground">off in settings</span>}
              </button>
              <button
                onClick={() => { setSettingsOpen(true); setChatOpen(false); setMoreOpen(false); closeMobilePeople() }}
                className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm font-bold transition-colors hover:bg-muted"
              >
                <SlidersHorizontal className="size-4 shrink-0" /> Session settings
              </button>
            </div>
          )}
      </div>

      {minimized && (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
          <p className="text-base font-black">Session minimized</p>
          <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">
            You&apos;re still live with {members.length} people. The floating dock follows you around
            the whole site — read, practice, or ask the AI tutor while it keeps running.
          </p>
        </div>
      )}
      {/* Minimized dock itself is rendered globally by LiveSessionProvider. */}

      {checkinOpen && (
        <QuestionCheckinOverlay
          key={checkinSeq}
          question={MOCK_CHECKIN}
          onAnswered={onCheckinAnswered}
          onContinue={() => setCheckinOpen(false)}
        />
      )}
    </div>
  )
}
