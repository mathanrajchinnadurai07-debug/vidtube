import Head from 'next/head';
import { useRouter } from 'next/router';
import { useCallback, useEffect, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { VideoCard } from '@/components/VideoCard';
import { EmptyState, ErrorState } from '@/components/States';
import type { Channel, VideoFeedItem } from '@/lib/types';

export default function ChannelPage() {
  const router = useRouter();
  const { t } = useI18n();
  const handle = typeof router.query.handle === 'string' ? router.query.handle : '';

  const [channel, setChannel] = useState<Channel | null>(null);
  const [videos, setVideos] = useState<VideoFeedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadChannel = useCallback(async () => {
    if (!handle) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/channels/${encodeURIComponent(handle)}`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Channel not found');
      }
      const data = (await res.json()) as { channel: Channel; videos?: VideoFeedItem[] };
      setChannel(data.channel);
      setVideos(data.videos ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [handle, t]);

  useEffect(() => {
    void loadChannel();
  }, [loadChannel]);

  return (
    <>
      <Head>
        <title>{channel ? `${channel.name} — ${t('app.name')}` : t('app.name')}</title>
      </Head>

      <div className="mx-auto max-w-6xl space-y-6">
        {loading ? (
          <div className="animate-pulse space-y-4">
            <div className="h-36 w-full rounded-2xl bg-zinc-200 dark:bg-zinc-800" />
            <div className="h-6 w-48 rounded bg-zinc-200 dark:bg-zinc-800" />
          </div>
        ) : error ? (
          <ErrorState message={error} onRetry={() => void loadChannel()} />
        ) : channel ? (
          <>
            <section className="rounded-2xl border border-zinc-200 bg-zinc-50 p-6 dark:border-zinc-800 dark:bg-zinc-900/60">
              <h1 className="text-2xl font-bold">{channel.name}</h1>
              <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                @{channel.handle} · {channel.subscriber_count} {t('channel.subscribers')} ·{' '}
                {channel.video_count} {t('channel.videos')}
              </p>
              {channel.description ? (
                <p className="mt-3 whitespace-pre-line text-sm text-zinc-700 dark:text-zinc-300">
                  {channel.description}
                </p>
              ) : null}
            </section>

            {videos.length === 0 ? (
              <EmptyState title={t('home.emptyTitle')} body="This channel has not published any public videos yet." />
            ) : (
              <div className="grid grid-cols-1 gap-x-4 gap-y-7 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {videos.map((video) => (
                  <VideoCard key={video.id} video={video} />
                ))}
              </div>
            )}
          </>
        ) : null}
      </div>
    </>
  );
}
