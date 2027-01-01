import Link from 'next/link';
import { Play } from 'lucide-react';
import type { VideoFeedItem } from '@/lib/types';

function formatDuration(seconds: number | null): string {
  if (!seconds || seconds <= 0) return '';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatViews(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M views`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}K views`;
  return `${count} views`;
}

export function VideoCard({
  video,
  resumeSeconds,
  badge,
}: {
  video: VideoFeedItem;
  resumeSeconds?: number;
  badge?: string;
}) {
  const href =
    resumeSeconds && resumeSeconds > 3
      ? `/watch/${video.id}?t=${Math.floor(resumeSeconds)}`
      : `/watch/${video.id}`;
  const durationLabel = formatDuration(video.duration_seconds);

  return (
    <article className="group flex flex-col">
      <Link
        href={href}
        className="relative block aspect-video w-full overflow-hidden rounded-xl bg-zinc-200 dark:bg-zinc-800"
      >
        {video.thumbnail_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={video.thumbnail_url}
            alt={video.title}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-zinc-400">
            <Play className="h-10 w-10" aria-hidden="true" />
          </div>
        )}
        {badge ? (
          <span className="absolute left-2 top-2 rounded-md bg-brand-600 px-2 py-0.5 text-[11px] font-bold text-white">
            {badge}
          </span>
        ) : null}
        {durationLabel ? (
          <span className="absolute bottom-2 right-2 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[11px] font-medium text-white">
            {durationLabel}
          </span>
        ) : null}
      </Link>

      <div className="mt-3 flex gap-3">
        <Link
          href={`/channel/${video.channel.handle}`}
          aria-label={video.channel.name}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white"
        >
          {video.channel.name.slice(0, 1).toUpperCase()}
        </Link>
        <div className="min-w-0 flex-1">
          <Link
            href={href}
            className="line-clamp-2 text-sm font-semibold leading-snug text-zinc-900 group-hover:text-brand-600 dark:text-zinc-100 dark:group-hover:text-brand-500"
          >
            {video.title}
          </Link>
          <Link
            href={`/channel/${video.channel.handle}`}
            className="mt-1 block truncate text-xs text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
          >
            {video.channel.name}
          </Link>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {formatViews(video.view_count)} · <span className="capitalize">{video.category}</span>
          </p>
        </div>
      </div>
    </article>
  );
}
