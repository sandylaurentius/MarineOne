import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { Bell, CheckCheck } from 'lucide-react';
import type { AppKey, Notification, User } from '@/data/types';
import { isRead, markNotificationsRead, notificationsFor } from '@/api/system';
import { useStore } from '@/store/db';
import { fmtRelative } from '@/lib/format';

const levelDot: Record<Notification['level'], string> = {
  info: 'bg-ocean',
  success: 'bg-teal-500',
  warning: 'bg-amber-500',
  critical: 'bg-red-500',
};

/** Translate a notification link to a route inside the current app. */
export function linkForApp(link: string | undefined, app: AppKey): string | undefined {
  if (!link) return undefined;
  if (link.startsWith(`/${app}`)) return link;
  return undefined;
}

export function NotificationBell({ user, app, dark }: { user: User; app: AppKey; dark?: boolean }) {
  const all = useStore((s) => s.db?.notifications);
  const list = useMemo(() => notificationsFor(all ?? {}, user).slice(0, 60), [all, user]);
  const unread = list.filter((n) => !isRead(n, user.id));
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const nav = useNavigate();
  useEffect(() => {
    if (!open) return;
    const fn = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', fn);
    return () => window.removeEventListener('mousedown', fn);
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button className={clsx('icon-btn relative h-9 w-9', dark && 'text-white/80 hover:bg-white/10 hover:text-white')} onClick={() => setOpen((o) => !o)} aria-label={`Notifications (${unread.length} unread)`}>
        <Bell className="h-[18px] w-[18px]" />
        {unread.length > 0 && <span className="absolute right-1 top-1 inline-flex min-w-[16px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-4 text-white">{unread.length > 99 ? '99+' : unread.length}</span>}
      </button>
      {open && (
        <div className="absolute right-0 z-[60] mt-2 w-[min(380px,calc(100vw-24px))] overflow-hidden rounded-lg border border-line bg-white shadow-pop">
          <div className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
            <p className="font-heading text-sm font-semibold text-navy">Notifications</p>
            <button className="btn btn-ghost btn-sm" disabled={!unread.length} onClick={() => markNotificationsRead(user.id, unread.map((n) => n.id))}>
              <CheckCheck className="h-3.5 w-3.5" /> Mark all read
            </button>
          </div>
          <div className="scroll-thin max-h-[420px] overflow-y-auto">
            {list.length === 0 && <p className="px-4 py-8 text-center text-xs text-ink-muted">No notifications</p>}
            {list.map((n) => {
              const target = linkForApp(n.link, app);
              const read = isRead(n, user.id);
              return (
                <button
                  key={n.id}
                  className={clsx('flex w-full items-start gap-2.5 border-b border-line/60 px-3.5 py-2.5 text-left hover:bg-canvas', !read && 'bg-ocean-50/40')}
                  onClick={() => {
                    markNotificationsRead(user.id, [n.id]);
                    if (target) {
                      nav(target);
                      setOpen(false);
                    }
                  }}
                >
                  <span className={clsx('mt-1.5 h-2 w-2 shrink-0 rounded-full', levelDot[n.level], read && 'opacity-30')} />
                  <span className="min-w-0 flex-1">
                    <span className={clsx('block text-[13px] leading-snug', read ? 'text-ink-soft' : 'font-semibold text-ink')}>{n.title}</span>
                    <span className="mt-0.5 block text-xs leading-snug text-ink-muted">{n.body}</span>
                    <span className="mt-1 block text-2xs text-ink-muted">{fmtRelative(n.at)}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
