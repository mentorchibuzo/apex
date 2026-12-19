'use client'

import { useState, useEffect, useRef } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { BadgeCheck, Bell, BellOff, BookOpen, CheckCheck, ChevronRight, ClipboardCheck, Flame, Mail, MessageCircle, TrendingUp, Trophy, UserPlus, XCircle } from 'lucide-react'
import { getUser, getToken } from '@/lib/auth'
import { Skeleton } from '@/components/ui/skeleton'

// Modern tint chips (Tailwind colour tokens, matching the rest of the
// app) — replaces the old flat-hex palette.
const TYPE_CONFIG = {
  quiz_complete: { icon: CheckCheck, chip: 'bg-emerald-500/10 text-emerald-600' },
  rank_change: { icon: TrendingUp, chip: 'bg-amber-500/10 text-amber-600' },
  achievement: { icon: Trophy, chip: 'bg-yellow-500/10 text-yellow-600' },
  new_course: { icon: BookOpen, chip: 'bg-violet-500/10 text-violet-600' },
  streak: { icon: Flame, chip: 'bg-orange-500/10 text-orange-600' },
  follow: { icon: UserPlus, chip: 'bg-cyan-500/10 text-cyan-600' },
  dm: { icon: MessageCircle, chip: 'bg-purple-500/10 text-purple-600' },
  contribute: { icon: ClipboardCheck, chip: 'bg-blue-500/10 text-blue-600' },
  'contribute-approved': { icon: BadgeCheck, chip: 'bg-emerald-500/10 text-emerald-600' },
  'contribute-declined': { icon: XCircle, chip: 'bg-red-500/10 text-red-600' },
  'contribute-request': { icon: Mail, chip: 'bg-sky-500/10 text-sky-600' },
  system: { icon: Bell, chip: 'bg-muted text-muted-foreground' },
}

function pingRead() {
  try { window.dispatchEvent(new Event('notifications-read')) } catch {}
}

function getTimeAgo(dateStr) {
  if (!dateStr) return '';
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(dateStr).toLocaleDateString();
}

function NotificationItem({ notif, onRead }) {
  const config = TYPE_CONFIG[notif.type] || TYPE_CONFIG.system;
  const Icon = config.icon;
  return (
    <button
      onClick={() => onRead(notif)}
      className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/60 active:bg-muted"
    >
      <span className={`flex size-11 shrink-0 items-center justify-center rounded-2xl ${config.chip}`}>
        <Icon className="size-5" strokeWidth={2.1} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className={`truncate text-sm ${notif.read ? 'font-semibold' : 'font-bold'}`}>{notif.title}</span>
          {!notif.read && (
            <span className="size-2 shrink-0 rounded-full bg-primary" />
          )}
        </span>
        <span className="mt-0.5 line-clamp-2 block text-[13px] leading-snug text-muted-foreground">{notif.message}</span>
        <span className="mt-1 block text-[11px] font-medium text-muted-foreground/70">{getTimeAgo(notif.createdAt)}</span>
      </span>
      {notif.link && (
        <ChevronRight className="size-4 shrink-0 text-muted-foreground/50" />
      )}
    </button>
  );
}

// Shared inbox list (notifications, nudges, race results, announcements).
// Used by the Groups inbox + contribute tabs. onUnread reports the unread
// count for badges. query filters by title/message. refreshKey refetch bumps.
// types limits to notification types. autoRead marks visible items read.
export default function InboxList({ onUnread, query = '', refreshKey = 0, types = null, autoRead = false }) {
  const router = useRouter();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState(null);
  const autoReadFired = useRef(false);

  useEffect(() => {
    const u = getUser();
    setUser(u);
    if (!u) {
      setLoading(false);
      return;
    }
    fetchList();
  }, []);

  useEffect(() => {
    if (refreshKey > 0) fetchList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);

  function fetchList() {
    fetch('/api/notifications?limit=50', {
      headers: { Authorization: `Bearer ${getToken()}` },
    })
      .then(r => r.json())
      .then(d => setNotifications(d.docs || []))
      .catch(() => {})
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    if (onUnread) onUnread(notifications.filter(n => !n.read).length);
  }, [notifications, onUnread]);

  async function markRead(notif) {
    if (!notif.read) {
      try {
        await fetch('/api/notifications', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
          body: JSON.stringify({ id: notif._id }),
        });
        setNotifications((prev) =>
          prev.map((n) => (n._id === notif._id ? { ...n, read: true } : n))
        );
        pingRead();
      } catch {}
    }
    if (notif.link) router.push(notif.link);
  }

  async function markIdsRead(ids) {
    if (!ids.length) return;
    try {
      await fetch('/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify({ ids }),
      });
      const set = new Set(ids.map(String));
      setNotifications((prev) => prev.map((n) => (set.has(String(n._id)) ? { ...n, read: true } : n)));
      pingRead();
    } catch {}
  }

  async function markAllRead() {
    try {
      await fetch('/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify({ markAll: true }),
      });
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      pingRead();
    } catch {}
  }

  // "Seen = read": when the list is opened with items in view, mark just
  // those visible ones read after a beat (scoped to this tab's types).
  useEffect(() => {
    if (!autoRead || autoReadFired.current || loading) return;
    autoReadFired.current = true;
    const t = setTimeout(() => {
      const ids = notifications.filter(n => !n.read && (!types || types.includes(n.type))).map(n => String(n._id));
      markIdsRead(ids);
    }, 2500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRead, loading]);

  if (loading) {
    return (
      <div className="divide-y divide-border overflow-hidden rounded-3xl border bg-card" aria-hidden="true">
        {[1, 2, 3].map((i) => (
          <div key={i} className="flex items-center gap-3 px-4 py-3.5">
            <Skeleton className="size-11 shrink-0 rounded-2xl" />
            <div className="min-w-0 flex-1">
              <Skeleton className="h-3.5 w-2/3 rounded-full" />
              <Skeleton className="mt-2 h-3 w-full rounded-full" />
              <Skeleton className="mt-2 h-2.5 w-1/4 rounded-full" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (!user) {
    return (
      <div className="rounded-3xl border border-dashed bg-card px-4 py-10 text-center">
        <p className="text-sm text-muted-foreground">Sign in to see your inbox.</p>
        <Link href="/auth" className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-primary px-5 py-2.5 text-sm font-extrabold text-primary-foreground transition hover:opacity-90">
          Sign In
        </Link>
      </div>
    );
  }

  const scoped = types && types.length ? notifications.filter((n) => types.includes(n.type)) : notifications;
  const unread = scoped.filter((n) => !n.read);
  const read = scoped.filter((n) => n.read);

  const needle = query.trim().toLowerCase();
  const match = (n) => !needle
    || (n.title || '').toLowerCase().includes(needle)
    || (n.message || '').toLowerCase().includes(needle);
  const unreadShown = unread.filter(match);
  const readShown = read.filter(match);

  if (scoped.length === 0) {
    const contributeOnly = types && types.length && types.every(t => t === 'contribute');
    return (
      <div className="flex flex-col items-center gap-2 rounded-3xl border border-dashed bg-card px-4 py-12 text-center">
        <span className="mb-1 flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <BellOff className="size-5" />
        </span>
        <p className="text-sm font-bold text-foreground">{contributeOnly ? 'No contribution updates yet' : 'No messages yet'}</p>
        <p className="max-w-64 text-xs leading-relaxed text-muted-foreground">{contributeOnly ? 'Submissions, approvals and review decisions land here.' : 'Nudges from study buddies, race results, and announcements land here.'}</p>
      </div>
    );
  }

  if (unreadShown.length === 0 && readShown.length === 0) {
    return <p className="py-10 text-center text-sm text-muted-foreground">No matches for “{query}”.</p>;
  }

  const sectionLabel = 'text-[11px] font-extrabold uppercase tracking-[0.14em] text-muted-foreground';
  return (
    <div className="space-y-5">
      {unreadShown.length > 0 && (
        <div>
          <div className="mb-2 flex items-center justify-between px-1">
            <h3 className={sectionLabel}>New</h3>
            <button onClick={markAllRead} className="inline-flex items-center gap-1 rounded-full bg-muted/70 px-2.5 py-1 text-[11px] font-extrabold text-muted-foreground transition-colors hover:text-foreground">
              <CheckCheck className="size-3.5" /> Mark all read
            </button>
          </div>
          <div className="divide-y divide-border overflow-hidden rounded-3xl border bg-card">
            {unreadShown.map((n) => (
              <NotificationItem key={n._id} notif={n} onRead={markRead} />
            ))}
          </div>
        </div>
      )}
      {readShown.length > 0 && (
        <div>
          <h3 className={`mb-2 px-1 ${sectionLabel}`}>Earlier</h3>
          <div className="divide-y divide-border overflow-hidden rounded-3xl border bg-card">
            {readShown.map((n) => (
              <NotificationItem key={n._id} notif={n} onRead={markRead} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
