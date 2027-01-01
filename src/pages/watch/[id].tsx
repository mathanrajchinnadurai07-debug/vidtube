import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Clock, Flag, Lock, Share2, ThumbsDown, ThumbsUp } from 'lucide-react';
import { useAuth } from '@/lib/auth/AuthContext';
import { useI18n } from '@/lib/i18n';
import { VideoPlayer, type CaptionTrack } from '@/components/VideoPlayer';
import { CommentSection } from '@/components/CommentSection';
import { ErrorState } from '@/components/States';
import type { PlaylistRecord, VideoFeedItem, VideoWatchPayload } from '@/lib/types';

export default function WatchPage() {
  const router = useRouter();
  const { t } = useI18n();
  const { profile, getIdToken } = useAuth();

  const videoId = typeof router.query.id === 'string' ? router.query.id : '';
  const startParam = typeof router.query.t === 'string' ? Number(router.query.t) : undefined;
  const startSeconds =
    typeof startParam === 'number' && Number.isFinite(startParam) && startParam > 0
      ? Math.floor(startParam)
      : undefined;

  const [video, setVideo] = useState<VideoWatchPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [shareAtCurrentTime, setShareAtCurrentTime] = useState(false);
  const [savedWatchLater, setSavedWatchLater] = useState(false);

  const [userReaction, setUserReaction] = useState<number>(0);
  const [likeCount, setLikeCount] = useState<number>(0);
  const [dislikeCount, setDislikeCount] = useState<number>(0);
  const [subscribed, setSubscribed] = useState<boolean>(false);
  const [subCount, setSubCount] = useState<number>(0);
  const [related, setRelated] = useState<VideoFeedItem[]>([]);
  const [captions, setCaptions] = useState<CaptionTrack[]>([]);
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [reported, setReported] = useState(false);

  const lastPosRef = useRef<number>(0);

  const loadVideo = useCallback(async () => {
    if (!videoId) return;
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken();
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch(`/api/videos/${encodeURIComponent(videoId)}`, { headers });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Video could not be loaded.');
      }
      const data = (await res.json()) as { video: VideoWatchPayload };
      setVideo(data.video);
      setLikeCount(data.video.like_count);
      setDislikeCount(data.video.dislike_count);
      setSubCount(data.video.channel.subscriber_count);

      // Load recommendations and captions in parallel (non-blocking)
      void Promise.all([
        fetch(`/api/videos/${encodeURIComponent(videoId)}/related`, { headers })
          .then((r) => (r.ok ? r.json() : null))
          .then((d: { items?: VideoFeedItem[] } | null) => {
            if (d?.items) setRelated(d.items);
          }),
        fetch(`/api/videos/${encodeURIComponent(videoId)}/captions`, { headers })
          .then((r) => (r.ok ? r.json() : null))
          .then((d: { captions?: Array<{ language: string }> } | null) => {
            if (d?.captions) {
              setCaptions(
                d.captions.map((c) => ({
                  lang: c.language,
                  label: c.language === 'ta' ? 'தமிழ்' : c.language.toUpperCase(),
                  src: `/api/videos/${encodeURIComponent(videoId)}/captions?format=vtt&lang=${encodeURIComponent(c.language)}`,
                }))
              );
            }
          }),
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [videoId, getIdToken, t]);

  useEffect(() => {
    void loadVideo();
  }, [loadVideo]);

  const handleProgress = useCallback(
    (currentTime: number, totalDuration: number) => {
      lastPosRef.current = currentTime;
      if (!profile || !videoId) return;
      void (async () => {
        const token = await getIdToken();
        if (!token) return;
        await fetch('/api/library/history', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            video_id: videoId,
            last_position_seconds: currentTime,
            watch_duration_seconds: currentTime,
            completed: totalDuration > 0 && currentTime >= totalDuration - 5,
          }),
        });
      })();
    },
    [profile, videoId, getIdToken]
  );

  const handleReaction = async (reaction: 1 | -1) => {
    if (!profile || !videoId) return;
    const token = await getIdToken();
    if (!token) return;
    const res = await fetch(`/api/videos/${videoId}/reaction`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ reaction }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        userReaction: number;
        likeCount: number;
        dislikeCount: number;
      };
      setUserReaction(data.userReaction);
      setLikeCount(data.likeCount);
      setDislikeCount(data.dislikeCount);
    }
  };

  const handleSubscribe = async () => {
    if (!profile || !video) return;
    const token = await getIdToken();
    if (!token) return;
    const res = await fetch(`/api/channels/${encodeURIComponent(video.channel.handle)}/subscribe`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      const data = (await res.json()) as { subscribed: boolean; subscriberCount: number };
      setSubscribed(data.subscribed);
      setSubCount(data.subscriberCount);
    }
  };

  const handleWatchLater = async () => {
    if (!profile || !videoId) return;
    const token = await getIdToken();
    if (!token) return;
    const plRes = await fetch('/api/playlists?ensureWatchLater=true', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!plRes.ok) return;
    const plData = (await plRes.json()) as { playlists: PlaylistRecord[] };
    const wl = plData.playlists.find((p) => p.is_watch_later);
    if (!wl) return;
    const addRes = await fetch(`/api/playlists/${wl.id}/items`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ video_id: videoId }),
    });
    if (addRes.ok) setSavedWatchLater(true);
  };

  const handleShare = async () => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (shareAtCurrentTime && lastPosRef.current > 0) {
      url.searchParams.set('t', String(Math.floor(lastPosRef.current)));
    } else {
      url.searchParams.delete('t');
    }
    await navigator.clipboard?.writeText(url.toString());
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <>
      <Head>
        <title>{video ? `${video.title} — ${t('app.name')}` : t('app.name')}</title>
      </Head>

      <div className="mx-auto max-w-[1440px]">
        {loading ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
            <div className="animate-pulse space-y-4">
              <div className="aspect-video w-full rounded-2xl bg-zinc-200 dark:bg-zinc-800" />
              <div className="h-7 w-2/3 rounded bg-zinc-200 dark:bg-zinc-800" />
              <div className="h-4 w-1/3 rounded bg-zinc-200 dark:bg-zinc-800" />
            </div>
            <div className="animate-pulse space-y-3">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-24 rounded-xl bg-zinc-200 dark:bg-zinc-800" />
              ))}
            </div>
          </div>
        ) : error ? (
          <ErrorState message={error} onRetry={() => void loadVideo()} />
        ) : video ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
            <div className="min-w-0 space-y-4">
            {video.is_age_restricted && !ageConfirmed ? (
              <div className="flex aspect-video w-full flex-col items-center justify-center rounded-2xl border border-amber-300 bg-amber-50 p-6 text-center dark:border-amber-800 dark:bg-amber-950/30">
                <p className="text-base font-bold">Age-Restricted Content (18+)</p>
                <p className="mt-1 max-w-md text-sm text-zinc-600 dark:text-zinc-400">
                  This video has been marked age-restricted by creators or moderators.
                </p>
                <button
                  type="button"
                  onClick={() => setAgeConfirmed(true)}
                  className="mt-4 rounded-xl bg-brand-600 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-700"
                >
                  Confirm I am 18+ and Watch
                </button>
              </div>
            ) : video.playback_hls_url ? (
              <VideoPlayer
                videoId={video.id}
                src={video.playback_hls_url}
                poster={video.thumbnail_url}
                title={video.title}
                startSeconds={startSeconds}
                lowDataMode={profile?.low_data_mode ?? false}
                captions={captions}
                onProgress={handleProgress}
              />
            ) : (
              <div className="flex aspect-video w-full flex-col items-center justify-center rounded-2xl border border-zinc-200 bg-zinc-100 p-6 text-center dark:border-zinc-800 dark:bg-zinc-900">
                <p className="text-base font-semibold">
                  Video status: <span className="capitalize">{video.status.replace('_', ' ')}</span>
                </p>
                <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                  Refresh once encoding completes.
                </p>
                <button
                  type="button"
                  onClick={() => void loadVideo()}
                  className="mt-4 rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
                >
                  {t('common.retry')}
                </button>
              </div>
            )}

            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <h1 className="text-xl font-bold sm:text-2xl">{video.title}</h1>
                {video.visibility !== 'public' ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-3 py-1 text-xs font-medium capitalize dark:bg-zinc-800">
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    {video.visibility}
                  </span>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-4 dark:border-zinc-800">
                <div className="flex items-center gap-3">
                  <Link
                    href={`/channel/${video.channel.handle}`}
                    className="flex items-center gap-3 hover:opacity-90"
                  >
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-600 text-sm font-bold text-white">
                      {video.channel.name.slice(0, 1).toUpperCase()}
                    </div>
                    <div>
                      <p className="text-sm font-semibold">{video.channel.name}</p>
                      <p className="text-xs text-zinc-500">
                        @{video.channel.handle} · {subCount} {t('channel.subscribers')}
                      </p>
                    </div>
                  </Link>

                  {profile && !video.is_owner ? (
                    <button
                      type="button"
                      onClick={() => void handleSubscribe()}
                      className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                        subscribed
                          ? 'bg-zinc-200 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100'
                          : 'bg-brand-600 text-white hover:bg-brand-700'
                      }`}
                    >
                      {subscribed ? 'Subscribed' : 'Subscribe'}
                    </button>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex overflow-hidden rounded-full border border-zinc-300 dark:border-zinc-700">
                    <button
                      type="button"
                      disabled={!profile}
                      onClick={() => void handleReaction(1)}
                      aria-label="Like"
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium hover:bg-zinc-100 disabled:opacity-60 dark:hover:bg-zinc-800 ${
                        userReaction === 1 ? 'text-brand-600' : ''
                      }`}
                    >
                      <ThumbsUp className="h-3.5 w-3.5" /> {likeCount}
                    </button>
                    <button
                      type="button"
                      disabled={!profile}
                      onClick={() => void handleReaction(-1)}
                      aria-label="Dislike"
                      className={`inline-flex items-center gap-1.5 border-l border-zinc-300 px-3.5 py-1.5 text-xs font-medium hover:bg-zinc-100 disabled:opacity-60 dark:border-zinc-700 dark:hover:bg-zinc-800 ${
                        userReaction === -1 ? 'text-brand-600' : ''
                      }`}
                    >
                      <ThumbsDown className="h-3.5 w-3.5" /> {dislikeCount}
                    </button>
                  </div>

                  {profile ? (
                    <button
                      type="button"
                      onClick={() => void handleWatchLater()}
                      className="inline-flex items-center gap-1.5 rounded-full border border-zinc-300 px-3.5 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                    >
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      {savedWatchLater ? 'Saved' : 'Watch Later'}
                    </button>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => void handleShare()}
                    className="inline-flex items-center gap-1.5 rounded-full border border-zinc-300 px-3.5 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                  >
                    <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {copied ? 'Link copied' : 'Share'}
                  </button>

                  {profile ? (
                    <button
                      type="button"
                      disabled={reported}
                      onClick={() => {
                        void (async () => {
                          const token = await getIdToken();
                          if (!token) return;
                          const r = await fetch('/api/reports', {
                            method: 'POST',
                            headers: {
                              'Content-Type': 'application/json',
                              Authorization: `Bearer ${token}`,
                            },
                            body: JSON.stringify({
                              source: 'user_report',
                              target_type: 'video',
                              target_id: video.id,
                              reason: 'Reported by viewer for safety review',
                            }),
                          });
                          if (r.ok) setReported(true);
                        })();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-zinc-300 px-3.5 py-1.5 text-xs font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
                    >
                      <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                      {reported ? 'Reported' : 'Report'}
                    </button>
                  ) : null}

                  <label className="inline-flex items-center gap-1 text-xs text-zinc-500">
                    <input
                      type="checkbox"
                      checked={shareAtCurrentTime}
                      onChange={(e) => setShareAtCurrentTime(e.target.checked)}
                      className="rounded border-zinc-300"
                    />
                    Start at current time
                  </label>
                </div>
              </div>

              <p className="text-xs text-zinc-500">
                {video.view_count.toLocaleString()} views · <span className="capitalize">{video.category}</span>
              </p>

              {video.description ? (
                <div className="rounded-xl bg-zinc-50 p-4 text-sm whitespace-pre-line text-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
                  {video.description}
                </div>
              ) : null}

              {video.tags.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {video.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full bg-zinc-100 px-3 py-1 text-xs text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              ) : null}

              <CommentSection videoId={video.id} initialCount={video.comment_count} />
            </div>
            </div>

            {/* Right Rail: YouTube-style Up Next Sidebar */}
            <aside aria-label="Recommended videos" className="space-y-3">
              <h2 className="text-sm font-bold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                Up Next
              </h2>
              {related.length === 0 ? (
                <p className="rounded-xl border border-zinc-200 p-4 text-xs text-zinc-500 dark:border-zinc-800">
                  More videos will appear here as channels publish.
                </p>
              ) : (
                <div className="space-y-3">
                  {related.map((rec) => (
                    <Link
                      key={rec.id}
                      href={`/watch/${rec.id}`}
                      className="group flex gap-2.5 rounded-xl p-1.5 transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-900"
                    >
                      <div className="relative aspect-video w-40 shrink-0 overflow-hidden rounded-lg bg-zinc-200 dark:bg-zinc-800">
                        {rec.thumbnail_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={rec.thumbnail_url}
                            alt={rec.title}
                            loading="lazy"
                            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                          />
                        ) : null}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-xs font-semibold leading-snug group-hover:text-brand-600">
                          {rec.title}
                        </p>
                        <p className="mt-1 truncate text-[11px] text-zinc-500">
                          {rec.channel.name}
                        </p>
                        <p className="text-[11px] text-zinc-500">
                          {rec.view_count.toLocaleString()} views
                        </p>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </aside>
          </div>
        ) : null}
      </div>
    </>
  );
}
