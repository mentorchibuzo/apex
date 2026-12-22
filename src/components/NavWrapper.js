'use client';

import { useState, useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import NavBar from '@/components/NavBar';
import TopBar from '@/components/TopBar';
import SideDrawer from '@/components/SideDrawer';
import { getUser, getToken, refreshStoredUser, viewAsEditor, viewAsAdmin, isViewingAsEditor } from '@/lib/auth';
import { fetchJson, TTL } from '@/lib/fetch-json';

const HIDDEN_ROUTES = ['/auth'];

// Single-segment static routes — anything else single-segment that looks
// like a course code (cyb201, gss212) is a centralized course page.
const STATIC_FIRST = new Set(['plan', 'games', 'practice', 'alex', 'auth', 'contribute', 'contributors', 'courses', 'departments', 'dm', 'feed', 'folders', 'groups', 'leaderboard', 'logout', 'messages', 'notifications', 'profile', 'races', 'read', 'search', 'settings', 'streak', 'wallet', 'admin', '__']);

function isCoursePath(pathname) {
  const segs = String(pathname || '').split('/').filter(Boolean)
  if (!segs.length || STATIC_FIRST.has(segs[0])) return false
  if (!/^[a-z]{2,12}\d{1,4}$/i.test(segs[0])) return false
  return segs.length <= 2
}
const routeMap = {
  '/': '/',
  '/plan': '/',
  '/practice': '/practice',
  '/games': '/practice',
  '/alex': '/alex',
  '/groups': '/groups',
  '/spaces': '/groups',
  '/search': '/search',
  '/folders': '/folders',
  '/messages': '/groups',
  '/notifications': '/groups',
  '/courses': '/courses',
  '/departments': '/departments',
  '/leaderboard': '/leaderboard',
  '/profile': '/profile',
  '/dm': '/groups',
  '/races': '/practice',
  '/wallet': '/wallet',
  '/streak': '/streak',
  '/contribute': '/contribute',
  '/contributors': '/contributors',
  '/settings': '/settings',
  '/admin': '/admin',
};

// Tab roots keep the plain brand header (no back button).
const TAB_ROOTS = new Set(['/', '/practice', '/alex', '/search', '/folders']);

// Detail pages get back + contextual title. Parent = where back lands when
// history is empty (fresh deep link).
const DETAIL_TITLES = {
  '/courses': ['Course', '/courses'],
  '/departments': ['Departments', '/'],
  '/alex': ['AI Tutor', '/'],
  '/practice': ['Practice', '/'],
  '/leaderboard': ['Rankings', '/practice'],
  '/profile': ['Profile', '/'],
  '/games': ['Practice', '/practice'],
  '/dm': ['Chat', '/groups?tab=inbox'],
  '/races': ['Races', '/practice'],
  '/wallet': ['Wallet', '/'],
  '/streak': ['Streak', '/'],
  '/contribute': ['Contributor', '/'],
  '/contributors': ['Contributors', '/'],
  '/settings': ['Settings', '/'],
  '/admin': ['Admin', '/'],
  '/notifications': ['Notifications', '/'],
  '/messages': ['Messages', '/'],
  '/logout': ['Logout', '/'],
};

function detailFor(pathname) {
  for (const [route, [title, parent]] of Object.entries(DETAIL_TITLES)) {
    if (pathname === route || pathname.startsWith(route + '/')) return { title, parent };
  }
  const seg = (pathname || '').split('/').filter(Boolean)[0] || '';
  const pretty = seg.replace(/[-_]/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) || 'Page';
  return { title: pretty, parent: '/' };
}

export default function NavWrapper() {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [drawer, setDrawer] = useState(false);
  const [unread, setUnread] = useState(0);
  const [coins, setCoins] = useState(null);

  useEffect(() => {
    setUser(getUser());
    // Keep the stored admin/role honest (throttled inside) so sync gates
    // on admin/contributor pages don't bounce signed-in admins to /auth.
    refreshStoredUser().catch(() => {});
  }, [pathname]);

  // Secret view switcher for testing contributor/reviewer flows:
  // Ctrl+Alt+E drops to editor view, Ctrl+Alt+A restores the real
  // session (server role only — never grants what the server denies).
  useEffect(() => {
    function onKey(e) {
      if (!e.ctrlKey || !e.altKey) return;
      const k = String(e.key || '').toLowerCase();
      if (k === 'e') {
        if (isViewingAsEditor() || !getUser()?.admin) return;
        if (viewAsEditor()) window.location.reload();
      } else if (k === 'a') {
        if (viewAsAdmin()) window.location.reload();
        else refreshStoredUser(true).then(() => window.location.reload());
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const u = getUser();
    if (!u) return;
    const loadUnread = (fresh) => fetchJson('/api/notifications?limit=1', { token: getToken(), ttl: fresh ? TTL.fresh : TTL.shell })
      .then(d => setUnread(d.unreadCount || 0))
      .catch(() => {});
    // Shell data cached 60s: navigating tabs doesn't refetch the world.
    loadUnread(false);
    // Inbox marks things read — refresh the badge immediately instead of
    // waiting out the shell cache.
    const onRead = () => loadUnread(true);
    try { window.addEventListener('notifications-read', onRead) } catch {}
    fetchJson('/api/wallet?email=' + encodeURIComponent(u.email), { ttl: TTL.shell })
      .then(d => { if (typeof d.spendable === 'number') setCoins(d.spendable); })
      .catch(() => {});
    return () => { try { window.removeEventListener('notifications-read', onRead) } catch {} };
  }, [pathname]);

  if (HIDDEN_ROUTES.some(r => pathname === r || pathname.startsWith(r + '/'))) {
    return null;
  }

  let active = '/';
  for (const [route, value] of Object.entries(routeMap)) {
    if (pathname === route || pathname.startsWith(route + '/')) {
      active = value;
      break;
    }
  }

  // Group pages, course pages (/[course], /[course]/[topic]), deep plan
  // pages, course info pages, the AI hub and the profile bring their own
  // chrome — no global bar there. The plan index itself has no header of its
  // own, so it keeps the global one. Contributor task sub-pages (bulk/start)
  // likewise carry their own back row — a global bar would duplicate it.
  const hideTop = pathname === '/groups' || pathname.startsWith('/groups/') || pathname.startsWith('/plan/') || pathname.startsWith('/courses/') || pathname === '/profile' || pathname.startsWith('/profile/') || pathname === '/read' || pathname === '/alex' || pathname.startsWith('/contributors/bulk') || pathname.startsWith('/contributors/start') || pathname.startsWith('/contributors/history') || pathname.startsWith('/contributors/review') || pathname.startsWith('/apex-go') || pathname.startsWith('/practice/live') || isCoursePath(pathname);
  // Inside a group detail/settings, a DM thread, or a live session: no bottom tabs either (the room takes the screen).
  const hideNav = /^\/groups\/[^/]+/.test(pathname || '') || (pathname || '').startsWith('/dm/') || pathname === '/read' || pathname === '/alex' || (pathname || '').startsWith('/practice/live');

  const isTabRoot = TAB_ROOTS.has(active) && (pathname === active || (active === '/' && pathname === '/'));
  const detail = !hideTop && !isTabRoot ? detailFor(pathname) : null;

  function goBack(fallback) {
    try {
      if (typeof window !== 'undefined' && window.history.length > 1) router.back();
      else router.push(fallback || '/');
    } catch {
      router.push(fallback || '/');
    }
  }

  return (
    <>
      {!hideTop && (
        <TopBar
          user={user}
          unread={unread}
          onAvatar={() => setDrawer(true)}
          title={detail ? detail.title : 'Apex'}
          showBack={!!detail}
          onBack={detail ? () => goBack(detail.parent) : undefined}
        />
      )}
      <SideDrawer open={drawer} user={user} coins={coins} onClose={() => setDrawer(false)} />
      {!hideNav && <NavBar active={active} />}
    </>
  );
}
