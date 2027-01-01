import Head from 'next/head';
import { useCallback, useEffect, useState } from 'react';
import { Flame } from 'lucide-react';
import { useI18n } from '@/lib/i18n';
import { CategoryPills } from '@/components/CategoryPills';
import { VideoCard } from '@/components/VideoCard';
import { EmptyState, ErrorState, VideoGridSkeleton } from '@/components/States';
import type { VideoFeedItem } from '@/lib/types';

export default function TrendingPage() {
  const { t } = useI18n();
  const [category, setCategory] = useState('');
  const [items, setItems] = useState<VideoFeedItem[]>([]);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadTrending = useCallback(
    async (cat: string, offset: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);

      try {
        const params = new URLSearchParams({ limit: '24', offset: String(offset) });
        if (cat) params.set('category', cat);
        const res = await fetch(`/api/feed/trending?${params.toString()}`);
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || t('common.errorGeneric'));
        }
        const data = (await res.json()) as {
          items: VideoFeedItem[];
          nextOffset: number | null;
        };
        setItems((prev) => (append ? [...prev, ...data.items] : data.items));
        setNextOffset(data.nextOffset);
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
    void loadTrending(category, 0, false);
  }, [category, loadTrending]);

  return (
    <>
      <Head>
        <title>{`${t('nav.trending')} — ${t('app.name')}`}</title>
      </Head>

      <div className="mx-auto max-w-7xl space-y-5">
        <div className="flex items-center gap-2">
          <Flame className="h-6 w-6 text-brand-600" aria-hidden="true" />
          <h1 className="text-2xl font-bold">{t('nav.trending')}</h1>
        </div>

        <CategoryPills selected={category} onSelect={setCategory} />

        {error ? (
          <ErrorState message={error} onRetry={() => void loadTrending(category, 0, false)} />
        ) : loading ? (
          <VideoGridSkeleton count={8} />
        ) : items.length === 0 ? (
          <EmptyState
            title="No trending videos yet"
            body="Once creators publish public videos, the most watched videos will appear here."
          />
        ) : (
          <>
            <div className="grid grid-cols-1 gap-x-4 gap-y-7 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {items.map((video, idx) => (
                <VideoCard key={video.id} video={video} badge={`#${idx + 1}`} />
              ))}
            </div>

            {nextOffset !== null ? (
              <div className="flex justify-center pt-4">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => void loadTrending(category, nextOffset, true)}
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
