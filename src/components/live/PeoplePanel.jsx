'use client'

import {
  BookOpen, CalendarCheck2, ClipboardList, Crown, FolderOpen, Layers,
  PenLine, Radio, Sparkles, Users, X,
} from 'lucide-react'
import UserAvatar from '@/components/UserAvatar'

// Status icon per activity kind (see lib/live/activity.js).
const KIND_ICONS = {
  reading: BookOpen,
  quiz: ClipboardList,
  practice: ClipboardList,
  theory: PenLine,
  flashcards: Layers,
  ai: Sparkles,
  live: Radio,
  plan: CalendarCheck2,
  library: FolderOpen,
  course: BookOpen,
}

function MemberCard({ member }) {
  const StatusIcon = KIND_ICONS[member.activity?.kind] || Radio
  const isSelf = member.id === 'self'
  return (
    <div className={`flex items-center gap-2.5 rounded-2xl border bg-card px-2.5 py-2.5 shadow-sm ${isSelf ? 'ring-2 ring-red-500' : ''}`}>
      <span className="relative shrink-0">
        <UserAvatar user={member} className="size-10" />
        <span className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full bg-emerald-500 ring-2 ring-card" aria-label="online" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1">
          <span className="truncate text-[13px] font-extrabold leading-tight">{member.name}</span>
          {(member.isHost || isSelf) && <Crown className="size-3.5 shrink-0 text-amber-500" />}
          {isSelf && <span className="shrink-0 rounded-full bg-red-600 px-1.5 py-px text-[8px] font-black uppercase text-white">You</span>}
        </span>
        <span className="mt-0.5 flex items-center gap-1 text-[11px] leading-tight text-muted-foreground">
          <StatusIcon className="size-3 shrink-0" />
          <span className="truncate">{member.activity?.label}</span>
        </span>
      </span>
      <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-1 text-[10px] font-extrabold text-amber-600 dark:text-amber-400">
        {member.points ?? 0} pts
      </span>
    </div>
  )
}

// Small member panel that sits by the side of the workspace (never a big
// tile grid): header, vertical stack of rectangular member cards with live
// status, and a quiet footer. Desktop: persistent right column.
// Mobile: slide-over drawer (the shell handles positioning/backdrop).
export default function PeoplePanel({ members, onClose }) {
  return (
    <>
      <div className="flex items-center gap-2 border-b px-3.5 py-3">
        <Users className="size-4 shrink-0" />
        <span className="text-sm font-extrabold">In session</span>
        <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-extrabold text-muted-foreground">{members.length}</span>
        {onClose && (
          <button
            onClick={onClose}
            aria-label="Close people panel"
            className="ml-auto flex size-8 shrink-0 items-center justify-center rounded-full hover:bg-muted"
          >
            <X className="size-4" />
          </button>
        )}
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2.5 [&::-webkit-scrollbar]:hidden" style={{ scrollbarWidth: 'none' }}>
        {members.map(m => <MemberCard key={m.id} member={m} />)}
      </div>

      <p className="border-t px-3.5 py-2.5 text-[10px] leading-relaxed text-muted-foreground">
        Live status updates as members move around Apex — reading, quizzes, AI tutor.
      </p>
    </>
  )
}
