import Head from 'next/head';
import Link from 'next/link';
import React, { useRef, useState } from 'react';
import * as tus from 'tus-js-client';
import { CheckCircle2, Pause, Play, Upload as UploadIcon, X } from 'lucide-react';
import { useAuth } from '@/lib/auth/AuthContext';
import { useI18n } from '@/lib/i18n';
import { EmptyState, ErrorState } from '@/components/States';
import {
  ALLOWED_VIDEO_MIMES,
  MAX_VIDEO_SIZE_BYTES,
  VIDEO_CATEGORIES,
} from '@/lib/security/schemas';
import type { VideoCategory, VideoVisibility } from '@/lib/types';

export default function UploadPage() {
  const { t } = useI18n();
  const { profile, channel, loading, getIdToken } = useAuth();

  const [file, setFile] = useState<File | null>(null);
  const [thumbFile, setThumbFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [category, setCategory] = useState<VideoCategory>('general');
  const [visibility, setVisibility] = useState<VideoVisibility>('private');

  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<'idle' | 'uploading' | 'paused' | 'processing' | 'done'>('idle');
  const [videoId, setVideoId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const tusUploadRef = useRef<tus.Upload | null>(null);

  const handleFileSelect = (selected: File | null) => {
    setError(null);
    if (!selected) return;
    if (!(ALLOWED_VIDEO_MIMES as readonly string[]).includes(selected.type)) {
      setError('Unsupported file type. Please choose MP4, WebM, MOV, or MKV.');
      return;
    }
    if (selected.size > MAX_VIDEO_SIZE_BYTES) {
      setError('File exceeds the 2 GB maximum upload limit.');
      return;
    }
    setFile(selected);
    if (!title) {
      setTitle(selected.name.replace(/\.[^/.]+$/, '').slice(0, 150));
    }
  };

  const uploadCustomThumbnail = async (id: string, token: string) => {
    if (!thumbFile) return;
    const res = await fetch(`/api/videos/${id}/thumbnail`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        mime_type: thumbFile.type,
        file_size: thumbFile.size,
      }),
    });
    if (!res.ok) return;
    const data = (await res.json()) as { uploadUrl: string };
    await fetch(data.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': thumbFile.type },
      body: thumbFile,
    });
  };

  const handleStartUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError('Please select a video file first.');
      return;
    }
    setError(null);
    setProgress(0);

    try {
      const token = await getIdToken();
      if (!token) throw new Error('Please sign in first.');

      const tags = tagsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 15);

      const res = await fetch('/api/videos/upload-url', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          category,
          tags,
          visibility,
          file_size: file.size,
          mime_type: file.type,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to initialize upload');
      }

      const { video, uploadUrl } = (await res.json()) as {
        video: { id: string };
        uploadUrl: string;
      };
      setVideoId(video.id);
      setPhase('uploading');

      if (thumbFile) {
        void uploadCustomThumbnail(video.id, token);
      }

      const upload = new tus.Upload(file, {
        uploadUrl,
        retryDelays: [0, 2000, 5000, 10000],
        chunkSize: 5 * 1024 * 1024,
        onError: (err) => {
          setError(err.message || 'Upload interrupted. Click Resume to continue.');
          setPhase('paused');
        },
        onProgress: (bytesUploaded, bytesTotal) => {
          setProgress(Math.round((bytesUploaded / bytesTotal) * 100));
        },
        onSuccess: () => {
          setProgress(100);
          setPhase('processing');
        },
      });

      tusUploadRef.current = upload;
      upload.start();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.errorGeneric'));
      setPhase('idle');
    }
  };

  const handlePause = () => {
    void tusUploadRef.current?.abort();
    setPhase('paused');
  };

  const handleResume = () => {
    setError(null);
    setPhase('uploading');
    tusUploadRef.current?.start();
  };

  const handleCancel = () => {
    void tusUploadRef.current?.abort(true);
    tusUploadRef.current = null;
    setPhase('idle');
    setProgress(0);
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl animate-pulse space-y-4">
        <div className="h-8 w-48 rounded bg-zinc-200 dark:bg-zinc-800" />
        <div className="h-64 rounded-2xl bg-zinc-200 dark:bg-zinc-800" />
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="mx-auto max-w-xl py-8">
        <EmptyState
          title={t('auth.title')}
          body={t('auth.subtitle')}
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

  if (!channel) {
    return (
      <div className="mx-auto max-w-xl py-8">
        <EmptyState
          title={t('channel.createTitle')}
          body={t('channel.createSubtitle')}
          action={
            <Link
              href="/profile"
              className="rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
            >
              {t('channel.createCta')}
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <>
      <Head>
        <title>{`${t('nav.upload')} — ${t('app.name')}`}</title>
      </Head>

      <div className="mx-auto max-w-3xl space-y-6">
        <h1 className="text-2xl font-bold">{t('nav.upload')}</h1>

        {error ? <ErrorState message={error} /> : null}

        {phase === 'processing' || phase === 'done' ? (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center dark:border-emerald-900 dark:bg-emerald-950/30">
            <CheckCircle2 className="mx-auto mb-3 h-10 w-10 text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-lg font-semibold">Upload complete — encoding in progress</h2>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              Your video is being transcoded into adaptive HLS streams. You can open its watch page
              now.
            </p>
            {videoId ? (
              <Link
                href={`/watch/${videoId}`}
                className="mt-4 inline-flex rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
              >
                Open Watch Page
              </Link>
            ) : null}
          </div>
        ) : (
          <form
            onSubmit={(e) => void handleStartUpload(e)}
            className="space-y-5 rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900"
          >
            <div>
              <label
                htmlFor="video-file"
                className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-zinc-300 px-6 py-10 text-center hover:border-brand-500 dark:border-zinc-700"
              >
                <UploadIcon className="mb-2 h-8 w-8 text-zinc-400" aria-hidden="true" />
                <span className="text-sm font-medium">
                  {file ? file.name : 'Select a video file (MP4, WebM, MOV, MKV — up to 2 GB)'}
                </span>
                {file ? (
                  <span className="mt-1 text-xs text-zinc-500">
                    {(file.size / (1024 * 1024)).toFixed(1)} MB
                  </span>
                ) : null}
                <input
                  id="video-file"
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime,video/x-matroska"
                  disabled={phase === 'uploading'}
                  onChange={(e) => handleFileSelect(e.target.files?.[0] ?? null)}
                  className="sr-only"
                />
              </label>
            </div>

            <div>
              <label htmlFor="vid-title" className="mb-1 block text-sm font-medium">
                Title
              </label>
              <input
                id="vid-title"
                type="text"
                required
                maxLength={150}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-xl border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
              />
            </div>

            <div>
              <label htmlFor="vid-desc" className="mb-1 block text-sm font-medium">
                Description
              </label>
              <textarea
                id="vid-desc"
                rows={4}
                maxLength={5000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-xl border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="vid-category" className="mb-1 block text-sm font-medium">
                  Category
                </label>
                <select
                  id="vid-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as VideoCategory)}
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm capitalize dark:border-zinc-700 dark:bg-zinc-950"
                >
                  {VIDEO_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="vid-visibility" className="mb-1 block text-sm font-medium">
                  Visibility
                </label>
                <select
                  id="vid-visibility"
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as VideoVisibility)}
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                >
                  <option value="private">Private (only you)</option>
                  <option value="unlisted">Unlisted (anyone with link, signed)</option>
                  <option value="public">Public (listed everywhere)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="vid-tags" className="mb-1 block text-sm font-medium">
                  Tags (comma separated)
                </label>
                <input
                  id="vid-tags"
                  type="text"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="coding, tamil, tutorial"
                  className="w-full rounded-xl border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
                />
              </div>

              <div>
                <label htmlFor="vid-thumb" className="mb-1 block text-sm font-medium">
                  Custom Thumbnail (optional, JPEG/PNG/WebP ≤ 5 MB)
                </label>
                <input
                  id="vid-thumb"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => setThumbFile(e.target.files?.[0] ?? null)}
                  className="w-full text-xs text-zinc-600 dark:text-zinc-400"
                />
              </div>
            </div>

            {phase === 'uploading' || phase === 'paused' ? (
              <div className="space-y-3 rounded-xl bg-zinc-100 p-4 dark:bg-zinc-800">
                <div className="flex items-center justify-between text-sm font-medium">
                  <span>{phase === 'paused' ? 'Paused' : 'Uploading...'}</span>
                  <span>{progress}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-300 dark:bg-zinc-700">
                  <div
                    className="h-full bg-brand-600 transition-all"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <div className="flex gap-2">
                  {phase === 'uploading' ? (
                    <button
                      type="button"
                      onClick={handlePause}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium dark:border-zinc-600"
                    >
                      <Pause className="h-3.5 w-3.5" /> Pause
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleResume}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-medium text-white"
                    >
                      <Play className="h-3.5 w-3.5" /> Resume
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleCancel}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-red-600 dark:border-zinc-600"
                  >
                    <X className="h-3.5 w-3.5" /> Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="submit"
                disabled={!file || !title.trim()}
                className="w-full rounded-xl bg-brand-600 px-5 py-3 text-sm font-semibold text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Start Upload
              </button>
            )}
          </form>
        )}
      </div>
    </>
  );
}
