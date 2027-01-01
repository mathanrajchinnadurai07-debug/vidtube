import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Bell, Check } from 'lucide-react';
import { useAuth } from '@/lib/auth/AuthContext';

interface NotificationItem {
  id: string;
  type: 'new_video' | 'comment_reply' | 'new_subscriber' | 'system';
  video_id: string | null;
  payload: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
}

export function NotificationBell() {
  const { profile, getIdToken } = useAuth();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const loadNotifications = useCallback(async () => {
    if (!profile) return;
    const token = await getIdToken();
    if (!token) return;
    const res = await fetch('/api/notifications', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      const data = (await res.json()) as {
        notifications: NotificationItem[];
        unreadCount: number;
      };
      setItems(data.notifications);
      setUnreadCount(data.unreadCount);
    }
  }, [profile, getIdToken]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const markAllRead = async () => {
    const token = await getIdToken();
    if (!token) return;
    const res = await fetch('/api/notifications', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ all: true }),
    });
    if (res.ok) {
      setUnreadCount(0);
      setItems((prev) =>
        prev.map((n) => ({ ...n, read_at: n.read_at || new Date().toISOString() }))
      );
    }
  };

  if (!profile) return null;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          if (!open) void loadNotifications();
        }}
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        aria-expanded={open}
        className="relative rounded-lg p-2 text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {unreadCount > 0 ? (
          <span className="absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-brand-600 px-1 text-[10px] font-bold text-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="absolute right-0 top-11 z-50 w-80 rounded-2xl border border-zinc-200 bg-white shadow-xl dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-2.5 dark:border-zinc-800">
            <span className="text-sm font-semibold">Notifications</span>
            {unreadCount > 0 ? (
              <button
                type="button"
                onClick={() => void markAllRead()}
                className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline"
              >
                <Check className="h-3.5 w-3.5" /> Mark all read
              </button>
            ) : null}
          </div>

          <div className="max-h-80 divide-y divide-zinc-100 overflow-y-auto dark:divide-zinc-800">
            {items.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-zinc-500">
                No notifications yet.
              </p>
            ) : (
              items.map((n) => (
                <div
                  key={n.id}
                  className={`px-4 py-3 text-xs ${
                    n.read_at ? 'opacity-75' : 'bg-brand-50/40 dark:bg-brand-600/10'
                  }`}
                >
                  <p className="font-medium">
                    {n.type === 'new_subscriber'
                      ? 'New subscriber joined your channel!'
                      : n.type === 'comment_reply'
                      ? 'Someone replied to your comment'
                      : n.type === 'new_video'
                      ? 'New video from a subscribed channel'
                      : 'Notification'}
                  </p>
                  {typeof n.payload?.preview === 'string' ? (
                    <p className="mt-1 line-clamp-2 text-zinc-600 dark:text-zinc-400">
                      {n.payload.preview}
                    </p>
                  ) : null}
                  {n.video_id ? (
                    <Link
                      href={`/watch/${n.video_id}`}
                      onClick={() => setOpen(false)}
                      className="mt-1 inline-block text-brand-600 hover:underline"
                    >
                      Open video
                    </Link>
                  ) : null}
                </div>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
