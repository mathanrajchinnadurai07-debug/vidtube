import Head from 'next/head';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth/AuthContext';
import { useI18n } from '@/lib/i18n';
import { CategoryPills } from '@/components/CategoryPills';
import { VideoCard } from '@/components/VideoCard';
import { EmptyState, ErrorState, VideoGridSkeleton } from '@/components/States';
import type { VideoFeedItem } from '@/lib/types';

export default function HomePage() {
  const { t } = useI18n();
  const { profile, channel } = useAuth();

  const [category, setCategory] = useState('');
  const [items, setItems] = useState<VideoFeedItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadFeed = useCallback(
    async (cat: string, cursor: string | null, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);

      try {
        const params = new URLSearchParams({ limit: '24' });
        if (cat) params.set('category', cat);
        if (cursor) params.set('cursor', cursor);

        const res = await fetch(`/api/feed/home?${params.toString()}`);
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || t('common.errorGeneric'));
        }
        const data = (await res.json()) as {
          items: VideoFeedItem[];
          nextCursor: string | null;
        };
        setItems((prev) => (append ? [...prev, ...data.items] : data.items));
        setNextCursor(data.nextCursor);
      } catch (err) {
        setError(err instanceof Error ? err.message : t('common.errorGeneric'));
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [t]
  );

  useEffect(() => {
    void loadFeed(category, null, false);
  }, [category, loadFeed]);

  return (
    <>
      <Head>
        <title>{`${t('app.name')} — ${t('nav.home')}`}</title>
        <meta name="description" content={t('app.tagline')} />
      </Head>

      <div className="mx-auto max-w-7xl space-y-5">
        <CategoryPills selected={category} onSelect={setCategory} />

        {error ? (
          <ErrorState message={error} onRetry={() => void loadFeed(category, null, false)} />
        ) : loading ? (
          <VideoGridSkeleton count={8} />
        ) : items.length === 0 ? (
          <EmptyState
            title={t('home.emptyTitle')}
            body={t('app.tagline')}
            action={
              <Link
                href={profile ? (channel ? '/upload' : '/profile') : '/auth'}
                className="inline-flex items-center rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
              >
                {profile ? (channel ? t('nav.upload') : t('home.createChannelCta')) : t('nav.signIn')}
              </Link>
            }
          />
        ) : (
          <>
            <div className="grid grid-cols-1 gap-x-4 gap-y-7 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {items.map((video) => (
                <VideoCard key={video.id} video={video} />
              ))}
            </div>

            {nextCursor ? (
              <div className="flex justify-center pt-4">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => void loadFeed(category, nextCursor, true)}
                  className="rounded-full border border-zinc-300 px-6 py-2 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
                >
                  {loadingMore ? t('common.loading') : 'Load more'}
                </button>
              </div>
            ) : null}
          </>
        )}
      </div>
    </>
  );
}
