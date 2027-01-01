import Head from 'next/head';
import Link from 'next/link';
import React, { useCallback, useEffect, useState } from 'react';
import { Clock, History, ListVideo, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '@/lib/auth/AuthContext';
import { useI18n } from '@/lib/i18n';
import { VideoCard } from '@/components/VideoCard';
import { EmptyState, ErrorState, VideoGridSkeleton } from '@/components/States';
import type { PlaylistRecord, VideoFeedItem, WatchHistoryItem } from '@/lib/types';

type TabKey = 'history' | 'watch_later' | 'playlists';

export default function LibraryPage() {
  const { t } = useI18n();
  const { profile, loading: authLoading, getIdToken } = useAuth();

  const [tab, setTab] = useState<TabKey>('history');
  const [history, setHistory] = useState<WatchHistoryItem[]>([]);
  const [playlists, setPlaylists] = useState<PlaylistRecord[]>([]);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [playlistItems, setPlaylistItems] = useState<VideoFeedItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [newTitle, setNewTitle] = useState('');
  const [creating, setCreating] = useState(false);

  const loadLibrary = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken();
      if (!token) return;
      const headers = { Authorization: `Bearer ${token}` };

      const [histRes, plRes] = await Promise.all([
        fetch('/api/library/history', { headers }),
        fetch('/api/playlists?ensureWatchLater=true', { headers }),
      ]);

      if (!histRes.ok || !plRes.ok) {
        throw new Error('Failed to load library');
      }

      const histData = (await histRes.json()) as { items: WatchHistoryItem[] };
      const plData = (await plRes.json()) as { playlists: PlaylistRecord[] };
      setHistory(histData.items);
      setPlaylists(plData.playlists);

      const watchLater = plData.playlists.find((p) => p.is_watch_later);
      if (watchLater && !selectedPlaylistId) {
        setSelectedPlaylistId(watchLater.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [profile, getIdToken, selectedPlaylistId, t]);

  const loadPlaylistItems = useCallback(
    async (playlistId: string) => {
      const token = await getIdToken();
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch(`/api/playlists/${playlistId}/items`, { headers });
      if (res.ok) {
        const data = (await res.json()) as { items: VideoFeedItem[] };
        setPlaylistItems(data.items);
      }
    },
    [getIdToken]
  );

  useEffect(() => {
    void loadLibrary();
  }, [loadLibrary]);

  useEffect(() => {
    if (tab === 'watch_later') {
      const wl = playlists.find((p) => p.is_watch_later);
      if (wl) void loadPlaylistItems(wl.id);
    } else if (tab === 'playlists' && selectedPlaylistId) {
      void loadPlaylistItems(selectedPlaylistId);
    }
  }, [tab, playlists, selectedPlaylistId, loadPlaylistItems]);

  const handleClearHistory = async () => {
    const token = await getIdToken();
    if (!token) return;
    const res = await fetch('/api/library/history', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) setHistory([]);
  };

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setCreating(true);
    try {
      const token = await getIdToken();
      if (!token) return;
      const res = await fetch('/api/playlists', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ title: newTitle.trim(), visibility: 'private' }),
      });
      if (res.ok) {
        const data = (await res.json()) as { playlist: PlaylistRecord };
        setPlaylists((prev) => [...prev, data.playlist]);
        setSelectedPlaylistId(data.playlist.id);
        setNewTitle('');
      }
    } finally {
      setCreating(false);
    }
  };

  if (authLoading) {
    return <VideoGridSkeleton count={4} />;
  }

  if (!profile) {
    return (
      <div className="mx-auto max-w-xl py-8">
        <EmptyState
          title={t('nav.library')}
          body="Sign in to access your watch history, Watch Later queue, and custom playlists."
          action={
            <Link
              href="/auth"
              className="rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
            >
              {t('nav.signIn')}
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <>
      <Head>
        <title>{`${t('nav.library')} — ${t('app.name')}`}</title>
      </Head>

      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold">{t('nav.library')}</h1>

          <div
            role="tablist"
            className="flex rounded-xl bg-zinc-100 p-1 dark:bg-zinc-800"
          >
            {(
              [
                { key: 'history', label: 'History', icon: History },
                { key: 'watch_later', label: 'Watch Later', icon: Clock },
                { key: 'playlists', label: 'Playlists', icon: ListVideo },
              ] as const
            ).map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium sm:text-sm ${
                  tab === key
                    ? 'bg-white text-zinc-950 shadow-sm dark:bg-zinc-950 dark:text-white'
                    : 'text-zinc-600 dark:text-zinc-400'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
        </div>

        {error ? <ErrorState message={error} onRetry={() => void loadLibrary()} /> : null}

        {loading ? (
          <VideoGridSkeleton count={4} />
        ) : tab === 'history' ? (
          history.length === 0 ? (
            <EmptyState
              title="No watch history yet"
              body="Videos you watch will show up here with automatic resume position."
            />
          ) : (
            <div className="space-y-4">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => void handleClearHistory()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-zinc-700 dark:hover:bg-red-950/30"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Clear history
                </button>
              </div>
              <div className="grid grid-cols-1 gap-x-4 gap-y-7 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {history.map((item) => (
                  <VideoCard
                    key={item.video_id}
                    video={item.video}
                    resumeSeconds={item.last_position_seconds}
                  />
                ))}
              </div>
            </div>
          )
        ) : tab === 'watch_later' ? (
          playlistItems.length === 0 ? (
            <EmptyState
              title="Watch Later is empty"
              body="Click Save to Watch Later on any video page to build your queue."
            />
          ) : (
            <div className="grid grid-cols-1 gap-x-4 gap-y-7 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {playlistItems.map((video) => (
                <VideoCard key={video.id} video={video} />
              ))}
            </div>
          )
        ) : (
          <div className="space-y-5">
            <form onSubmit={(e) => void handleCreatePlaylist(e)} className="flex max-w-md gap-2">
              <input
                type="text"
                required
                maxLength={120}
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="New playlist title..."
                className="flex-1 rounded-xl border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
              />
              <button
                type="submit"
                disabled={creating}
                className="inline-flex items-center gap-1 rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" /> Create
              </button>
            </form>

            <div className="flex flex-wrap gap-2">
              {playlists
                .filter((p) => !p.is_watch_later)
                .map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPlaylistId(p.id)}
                    className={`rounded-full px-4 py-1.5 text-xs font-medium ${
                      selectedPlaylistId === p.id
                        ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                        : 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                    }`}
                  >
                    {p.title}
                  </button>
                ))}
            </div>

            {playlistItems.length === 0 ? (
              <EmptyState
                title="No videos in this playlist"
                body="Create playlists to organize your favorite videos."
              />
            ) : (
              <div className="grid grid-cols-1 gap-x-4 gap-y-7 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {playlistItems.map((video) => (
                  <VideoCard key={video.id} video={video} />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}
