import Head from 'next/head';
import { useRouter } from 'next/router';
import React, { useCallback, useEffect, useState } from 'react';
import { Search as SearchIcon } from 'lucide-react';
import { useI18n } from '@/lib/i18n';
import { CategoryPills } from '@/components/CategoryPills';
import { VideoCard } from '@/components/VideoCard';
import { EmptyState, ErrorState, VideoGridSkeleton } from '@/components/States';
import type { VideoFeedItem } from '@/lib/types';

export default function SearchPage() {
  const router = useRouter();
  const { t } = useI18n();

  const urlQ = typeof router.query.q === 'string' ? router.query.q : '';
  const [input, setInput] = useState(urlQ);
  const [category, setCategory] = useState('');
  const [items, setItems] = useState<VideoFeedItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setInput(urlQ);
  }, [urlQ]);

  const runSearch = useCallback(
    async (query: string, cat: string) => {
      const trimmed = query.trim();
      if (!trimmed) {
        setItems([]);
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ q: trimmed, limit: '24' });
        if (cat) params.set('category', cat);
        const res = await fetch(`/api/search?${params.toString()}`);
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || t('common.errorGeneric'));
        }
        const data = (await res.json()) as { items: VideoFeedItem[] };
        setItems(data.items);
      } catch (err) {
        setError(err instanceof Error ? err.message : t('common.errorGeneric'));
      } finally {
        setLoading(false);
      }
    },
    [t]
  );

  useEffect(() => {
    if (!router.isReady) return;
    void runSearch(urlQ, category);
  }, [router.isReady, urlQ, category, runSearch]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed) return;
    void router.push(`/search?q=${encodeURIComponent(trimmed)}`);
  };

  return (
    <>
      <Head>
        <title>{urlQ ? `"${urlQ}" — ${t('app.name')}` : `Search — ${t('app.name')}`}</title>
      </Head>

      <div className="mx-auto max-w-7xl space-y-5">
        <form onSubmit={handleSubmit} role="search" className="flex gap-2">
          <div className="flex flex-1 overflow-hidden rounded-xl border border-zinc-300 bg-white dark:border-zinc-700 dark:bg-zinc-900">
            <input
              type="search"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t('nav.searchPlaceholder')}
              aria-label={t('nav.searchPlaceholder')}
              className="w-full bg-transparent px-4 py-2.5 text-sm outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 bg-brand-600 px-5 text-sm font-semibold text-white hover:bg-brand-700"
            >
              <SearchIcon className="h-4 w-4" aria-hidden="true" />
              Search
            </button>
          </div>
        </form>

        <CategoryPills selected={category} onSelect={setCategory} />

        {!urlQ.trim() ? (
          <EmptyState
            title="Search VidTube"
            body="Enter keywords, titles, or tags to search across all published videos."
          />
        ) : error ? (
          <ErrorState message={error} onRetry={() => void runSearch(urlQ, category)} />
        ) : loading ? (
          <VideoGridSkeleton count={8} />
        ) : items.length === 0 ? (
          <EmptyState
            title={`No results for "${urlQ}"`}
            body="Try different keywords or clear the category filter."
          />
        ) : (
          <div className="grid grid-cols-1 gap-x-4 gap-y-7 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {items.map((video) => (
              <VideoCard key={video.id} video={video} />
            ))}
          </div>
        )}
      </div>
    </>
  );
}
