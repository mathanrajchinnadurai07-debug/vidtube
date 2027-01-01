import Head from 'next/head';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth/AuthContext';
import { useI18n } from '@/lib/i18n';
import { VideoCard } from '@/components/VideoCard';
import { EmptyState, ErrorState, VideoGridSkeleton } from '@/components/States';
import type { VideoFeedItem } from '@/lib/types';

interface SubChannel {
  id: string;
  handle: string;
  name: string;
  subscriber_count: number;
}

export default function SubscriptionsPage() {
  const { t } = useI18n();
  const { profile, loading: authLoading, getIdToken } = useAuth();
  const [channels, setChannels] = useState<SubChannel[]>([]);
  const [videos, setVideos] = useState<VideoFeedItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSubs = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken();
      if (!token) return;
      const res = await fetch('/api/subscriptions', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Failed to load subscriptions');
      const data = (await res.json()) as { channels: SubChannel[]; videos: VideoFeedItem[] };
      setChannels(data.channels);
      setVideos(data.videos);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [profile, getIdToken, t]);

  useEffect(() => {
    void loadSubs();
  }, [loadSubs]);

  if (authLoading) return <VideoGridSkeleton count={4} />;

  if (!profile) {
    return (
      <div className="mx-auto max-w-xl py-8">
        <EmptyState
          title={t('nav.subscriptions')}
          body="Sign in to follow creators and see their latest uploads here."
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
        <title>{`${t('nav.subscriptions')} — ${t('app.name')}`}</title>
      </Head>

      <div className="mx-auto max-w-7xl space-y-6">
        <h1 className="text-2xl font-bold">{t('nav.subscriptions')}</h1>

        {error ? <ErrorState message={error} onRetry={() => void loadSubs()} /> : null}

        {loading ? (
          <VideoGridSkeleton count={4} />
        ) : channels.length === 0 ? (
          <EmptyState
            title="No subscriptions yet"
            body="Subscribe to channels on any watch or channel page to see their new videos here."
          />
        ) : (
          <>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {channels.map((ch) => (
                <Link
                  key={ch.id}
                  href={`/channel/${ch.handle}`}
                  className="shrink-0 rounded-full border border-zinc-200 px-3.5 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-800 dark:hover:bg-zinc-800"
                >
                  {ch.name}
                </Link>
              ))}
            </div>

            {videos.length === 0 ? (
              <EmptyState
                title="No new videos"
                body="Your subscribed channels haven't published public videos yet."
              />
            ) : (
              <div className="grid grid-cols-1 gap-x-4 gap-y-7 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {videos.map((video) => (
                  <VideoCard key={video.id} video={video} />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
