import Head from 'next/head';
import React, { useState } from 'react';
import { useAuth } from '@/lib/auth/AuthContext';
import { useI18n } from '@/lib/i18n';

export default function CopyrightPage() {
  const { t } = useI18n();
  const { profile, getIdToken } = useAuth();
  const [videoId, setVideoId] = useState('');
  const [proofUrl, setProofUrl] = useState('');
  const [reason, setReason] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const token = await getIdToken();
    if (!token) {
      setError('Please sign in to submit a verified copyright takedown notice.');
      return;
    }
    const res = await fetch('/api/reports', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        source: 'copyright',
        target_type: 'video',
        target_id: videoId.trim(),
        reason: reason.trim(),
        details: { proof_url: proofUrl.trim() },
      }),
    });
    if (res.ok) {
      setSubmitted(true);
    } else {
      const data = await res.json().catch(() => ({}));
      setError(data.error || 'Failed to submit takedown request');
    }
  };

  return (
    <>
      <Head>
        <title>{`${t('legal.copyright')} — ${t('app.name')}`}</title>
      </Head>
      <article className="mx-auto max-w-2xl space-y-6">
        <div>
          <h1 className="text-2xl font-bold">Copyright & Takedown Policy</h1>
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
            VidTube respects intellectual property rights and does not host or serve unauthorized
            content. Submit a takedown notice below; verified claims result in immediate stream
            revocation and audit-logged removal.
          </p>
        </div>

        {submitted ? (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
            Your copyright takedown notice has been queued for moderator review.
          </div>
        ) : (
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900"
          >
            <h2 className="text-base font-semibold">Submit Copyright Takedown Request</h2>
            {error ? <p className="text-xs text-red-600">{error}</p> : null}
            <div>
              <label htmlFor="cp-vid" className="mb-1 block text-xs font-medium">Video UUID</label>
              <input
                id="cp-vid"
                type="text"
                required
                value={videoId}
                onChange={(e) => setVideoId(e.target.value)}
                placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                className="w-full rounded-xl border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
              />
            </div>
            <div>
              <label htmlFor="cp-proof" className="mb-1 block text-xs font-medium">Proof of Ownership URL</label>
              <input
                id="cp-proof"
                type="url"
                required
                value={proofUrl}
                onChange={(e) => setProofUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-xl border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
              />
            </div>
            <div>
              <label htmlFor="cp-reason" className="mb-1 block text-xs font-medium">Claim Description</label>
              <textarea
                id="cp-reason"
                required
                minLength={3}
                maxLength={200}
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full rounded-xl border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
              />
            </div>
            <button
              type="submit"
              disabled={!profile}
              className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
            >
              {profile ? 'Submit Takedown Notice' : 'Sign in to Submit'}
            </button>
          </form>
        )}
      </article>
    </>
  );
}
