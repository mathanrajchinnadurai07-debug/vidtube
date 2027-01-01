import Head from 'next/head';
import Link from 'next/link';
import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, Clock, Eye, Film, MessageSquare, Trash2, Users } from 'lucide-react';
import { useAuth } from '@/lib/auth/AuthContext';
import { useI18n } from '@/lib/i18n';
import { EmptyState, ErrorState } from '@/components/States';
import type { VideoVisibility } from '@/lib/types';

interface StudioVideo {
  id: string;
  title: string;
  visibility: VideoVisibility;
  status: string;
  view_count: number;
  like_count: number;
  comment_count: number;
  created_at: string;
}

interface AnalyticsData {
  range: string;
  summary: {
    views: number;
    watchSeconds: number;
    subscribers: number;
    publishedVideos: number;
  };
  daily: Array<{ day: string; views: number; watchSeconds: number }>;
  topVideos: Array<{
    id: string;
    title: string;
    view_count: number;
    like_count: number;
    comment_count: number;
  }>;
}

interface StudioComment {
  id: string;
  body: string;
  like_count: number;
  created_at: string;
  authorName: string;
  video: { id: string; title: string };
}

function formatHours(seconds: number): string {
  const hrs = seconds / 3600;
  if (hrs >= 1) return `${hrs.toFixed(1)}h`;
  return `${Math.round(seconds / 60)}m`;
}

export default function StudioPage() {
  const { t } = useI18n();
  const { profile, channel, loading: authLoading, getIdToken } = useAuth();

  const [tab, setTab] = useState<'analytics' | 'content' | 'comments'>('analytics');
  const [range, setRange] = useState<'7d' | '30d' | '90d'>('30d');
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [videos, setVideos] = useState<StudioVideo[]>([]);
  const [comments, setComments] = useState<StudioComment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadStudio = useCallback(async () => {
    if (!profile || !channel) return;
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken();
      if (!token) return;
      const headers = { Authorization: `Bearer ${token}` };

      const [anRes, vidRes, comRes] = await Promise.all([
        fetch(`/api/studio/analytics?range=${range}`, { headers }),
        fetch('/api/studio/videos', { headers }),
        fetch('/api/studio/comments', { headers }),
      ]);

      if (!anRes.ok || !vidRes.ok || !comRes.ok) {
        throw new Error('Failed to load Creator Studio data');
      }

      setAnalytics((await anRes.json()) as AnalyticsData);
      setVideos(((await vidRes.json()) as { videos: StudioVideo[] }).videos);
      setComments(((await comRes.json()) as { comments: StudioComment[] }).comments);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [profile, channel, range, getIdToken, t]);

  useEffect(() => {
    void loadStudio();
  }, [loadStudio]);

  const handleVisibilityChange = async (videoId: string, visibility: VideoVisibility) => {
    const token = await getIdToken();
    if (!token) return;
    const res = await fetch(`/api/videos/${videoId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ visibility }),
    });
    if (res.ok) {
      setVideos((prev) => prev.map((v) => (v.id === videoId ? { ...v, visibility } : v)));
    }
  };

  const handleDeleteVideo = async (videoId: string) => {
    const token = await getIdToken(true);
    if (!token) return;
    const res = await fetch(`/api/videos/${videoId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setVideos((prev) => prev.filter((v) => v.id !== videoId));
    }
  };

  const handleRemoveComment = async (commentId: string) => {
    const token = await getIdToken();
    if (!token) return;
    const res = await fetch(`/api/studio/comments?commentId=${encodeURIComponent(commentId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setComments((prev) => prev.filter((c) => c.id !== commentId));
    }
  };

  if (authLoading) {
    return <div className="mx-auto max-w-6xl animate-pulse h-64 rounded-2xl bg-zinc-200 dark:bg-zinc-800" />;
  }

  if (!profile) {
    return (
      <div className="mx-auto max-w-xl py-8">
        <EmptyState
          title={t('nav.studio')}
          body="Sign in to manage your videos, view channel analytics, and moderate comments."
          action={
            <Link href="/auth" className="rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white">
              {t('nav.signIn')}
            </Link>
          }
        />
      </div>
    );
  }

  if (!channel) {
    return (
      <div className="mx-auto max-w-xl py-8">
        <EmptyState
          title={t('channel.createTitle')}
          body={t('channel.createSubtitle')}
          action={
            <Link href="/profile" className="rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white">
              {t('channel.createCta')}
            </Link>
          }
        />
      </div>
    );
  }

  const maxDailyViews = Math.max(...(analytics?.daily.map((d) => d.views) ?? [1]), 1);

  return (
    <>
      <Head>
        <title>{`${t('nav.studio')} — ${t('app.name')}`}</title>
      </Head>

      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">{t('nav.studio')}</h1>
            <p className="text-xs text-zinc-500">@{channel.handle}</p>
          </div>

          <div role="tablist" className="flex rounded-xl bg-zinc-100 p-1 dark:bg-zinc-800">
            {(
              [
                { key: 'analytics', label: 'Analytics', icon: BarChart3 },
                { key: 'content', label: 'Videos', icon: Film },
                { key: 'comments', label: 'Comments', icon: MessageSquare },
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

        {error ? <ErrorState message={error} onRetry={() => void loadStudio()} /> : null}

        {loading ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 animate-pulse">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-24 rounded-2xl bg-zinc-200 dark:bg-zinc-800" />
            ))}
          </div>
        ) : tab === 'analytics' && analytics ? (
          <div className="space-y-6">
            <div className="flex justify-end gap-1 text-xs">
              {(['7d', '30d', '90d'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRange(r)}
                  className={`rounded-lg px-3 py-1 font-medium ${
                    range === r
                      ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                      : 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                  }`}
                >
                  Last {r}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {[
                { label: 'Views', value: analytics.summary.views.toLocaleString(), icon: Eye },
                { label: 'Watch time', value: formatHours(analytics.summary.watchSeconds), icon: Clock },
                { label: 'Subscribers', value: analytics.summary.subscribers.toLocaleString(), icon: Users },
                { label: 'Published videos', value: analytics.summary.publishedVideos.toLocaleString(), icon: Film },
              ].map(({ label, value, icon: Icon }) => (
                <div
                  key={label}
                  className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
                >
                  <div className="flex items-center justify-between text-xs text-zinc-500">
                    <span>{label}</span>
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <p className="mt-2 text-2xl font-bold">{value}</p>
                </div>
              ))}
            </div>

            {/* Simple Accessible Daily Views Bar Chart */}
            <section className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
              <h2 className="mb-4 text-sm font-semibold">Daily Views ({range})</h2>
              {analytics.daily.length === 0 ? (
                <p className="py-8 text-center text-xs text-zinc-500">No view events in this range yet.</p>
              ) : (
                <div className="flex h-40 items-end gap-1.5 overflow-x-auto pt-4" role="img" aria-label="Daily views chart">
                  {analytics.daily.map((d) => {
                    const pct = Math.max(4, Math.round((d.views / maxDailyViews) * 100));
                    return (
                      <div key={d.day} className="flex min-w-[20px] flex-1 flex-col items-center gap-1">
                        <div
                          title={`${d.day}: ${d.views} views`}
                          style={{ height: `${pct}%` }}
                          className="w-full max-w-[32px] rounded-t bg-brand-600"
                        />
                        <span className="text-[10px] text-zinc-500">{d.day.slice(5)}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Top Videos */}
            <section className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
              <h2 className="mb-3 text-sm font-semibold">Top Videos</h2>
              {analytics.topVideos.length === 0 ? (
                <p className="text-xs text-zinc-500">Upload videos to see top performers.</p>
              ) : (
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {analytics.topVideos.map((v) => (
                    <div key={v.id} className="flex items-center justify-between py-2.5 text-sm">
                      <Link href={`/watch/${v.id}`} className="truncate font-medium hover:text-brand-600">
                        {v.title}
                      </Link>
                      <span className="shrink-0 text-xs text-zinc-500">
                        {v.view_count.toLocaleString()} views · {v.like_count} likes
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : tab === 'content' ? (
          videos.length === 0 ? (
            <EmptyState
              title="No videos uploaded yet"
              body="Upload your first video to manage it here."
              action={
                <Link href="/upload" className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white">
                  {t('nav.upload')}
                </Link>
              }
            />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-zinc-200 dark:border-zinc-800">
              <table className="w-full text-left text-sm">
                <thead className="bg-zinc-50 text-xs uppercase text-zinc-500 dark:bg-zinc-900">
                  <tr>
                    <th className="px-4 py-3">Video</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Visibility</th>
                    <th className="px-4 py-3">Views</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {videos.map((v) => (
                    <tr key={v.id}>
                      <td className="px-4 py-3 font-medium">
                        <Link href={`/watch/${v.id}`} className="hover:text-brand-600">
                          {v.title}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-xs capitalize text-zinc-500">
                        {v.status.replace('_', ' ')}
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={v.visibility}
                          aria-label={`Visibility for ${v.title}`}
                          onChange={(e) =>
                            void handleVisibilityChange(v.id, e.target.value as VideoVisibility)
                          }
                          className="rounded-lg border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                        >
                          <option value="private">Private</option>
                          <option value="unlisted">Unlisted</option>
                          <option value="public">Public</option>
                        </select>
                      </td>
                      <td className="px-4 py-3 text-xs">{v.view_count.toLocaleString()}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => void handleDeleteVideo(v.id)}
                          aria-label={`Delete ${v.title}`}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : comments.length === 0 ? (
          <EmptyState title="No comments yet" body="Viewer comments on your videos will appear here." />
        ) : (
          <div className="space-y-3">
            {comments.map((c) => (
              <div
                key={c.id}
                className="flex items-start justify-between gap-4 rounded-2xl border border-zinc-200 p-4 dark:border-zinc-800"
              >
                <div className="min-w-0">
                  <p className="text-xs text-zinc-500">
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100">{c.authorName}</span>{' '}
                    on{' '}
                    <Link href={`/watch/${c.video.id}`} className="text-brand-600 hover:underline">
                      {c.video.title}
                    </Link>
                  </p>
                  <p className="mt-1 text-sm">{c.body}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRemoveComment(c.id)}
                  className="shrink-0 rounded-lg border border-red-200 px-3 py-1 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-red-900 dark:hover:bg-red-950/30"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
