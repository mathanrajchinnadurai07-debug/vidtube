import Head from 'next/head';
import Link from 'next/link';
import React, { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth/AuthContext';
import { useI18n } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';
import { EmptyState, ErrorState } from '@/components/States';
import type { Locale, ThemeMode } from '@/lib/types';

export default function ProfilePage() {
  const { t, locale, setLocale } = useI18n();
  const { theme, setTheme } = useTheme();
  const { profile, channel, loading, getIdToken, refreshProfile } = useAuth();

  const [displayName, setDisplayName] = useState('');
  const [lowData, setLowData] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);

  const [handle, setHandle] = useState('');
  const [channelName, setChannelName] = useState('');
  const [channelDesc, setChannelDesc] = useState('');
  const [creatingChannel, setCreatingChannel] = useState(false);
  const [channelErr, setChannelErr] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.display_name);
      setLowData(profile.low_data_mode);
    }
  }, [profile]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileMsg(null);
    setProfileErr(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Not signed in');
      const res = await fetch('/api/users/me', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          display_name: displayName.trim(),
          locale,
          theme,
          low_data_mode: lowData,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || t('common.errorGeneric'));
      }
      await refreshProfile();
      setProfileMsg(t('profile.saved'));
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : t('common.errorGeneric'));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingChannel(true);
    setChannelErr(null);
    try {
      const token = await getIdToken(true);
      if (!token) throw new Error('Not signed in');
      const res = await fetch('/api/channels', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          handle: handle.trim().toLowerCase(),
          name: channelName.trim(),
          description: channelDesc.trim(),
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || t('common.errorGeneric'));
      }
      await refreshProfile();
    } catch (err) {
      setChannelErr(err instanceof Error ? err.message : t('common.errorGeneric'));
    } finally {
      setCreatingChannel(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl animate-pulse space-y-4">
        <div className="h-8 w-56 rounded bg-zinc-200 dark:bg-zinc-800" />
        <div className="h-48 rounded-2xl bg-zinc-200 dark:bg-zinc-800" />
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

  return (
    <>
      <Head>
        <title>{`${t('nav.profile')} — ${t('app.name')}`}</title>
      </Head>

      <div className="mx-auto max-w-3xl space-y-6">
        <section className="rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-xl font-bold">{t('profile.title')}</h1>
            <div className="flex items-center gap-2 text-xs">
              <span className="rounded-full bg-zinc-100 px-2.5 py-1 font-medium capitalize dark:bg-zinc-800">
                {t('profile.role')}: {profile.role}
              </span>
              <span className="rounded-full bg-emerald-100 px-2.5 py-1 font-medium capitalize text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                {profile.status}
              </span>
            </div>
          </div>

          {profileErr ? <ErrorState message={profileErr} /> : null}
          {profileMsg ? (
            <p className="mb-4 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
              {profileMsg}
            </p>
          ) : null}

          <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-4">
            <div>
              <label htmlFor="display-name" className="mb-1 block text-sm font-medium">
                {t('profile.displayName')}
              </label>
              <input
                id="display-name"
                type="text"
                required
                maxLength={80}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-xl border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="locale-select" className="mb-1 block text-sm font-medium">
                  {t('lang.label')}
                </label>
                <select
                  id="locale-select"
                  value={locale}
                  onChange={(e) => setLocale(e.target.value as Locale)}
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                >
                  <option value="en">{t('lang.en')}</option>
                  <option value="ta">{t('lang.ta')}</option>
                </select>
              </div>
              <div>
                <label htmlFor="theme-select" className="mb-1 block text-sm font-medium">
                  Theme
                </label>
                <select
                  id="theme-select"
                  value={theme}
                  onChange={(e) => setTheme(e.target.value as ThemeMode)}
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                >
                  <option value="system">{t('theme.system')}</option>
                  <option value="light">{t('theme.light')}</option>
                  <option value="dark">{t('theme.dark')}</option>
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-sm">
              <input
                type="checkbox"
                checked={lowData}
                onChange={(e) => setLowData(e.target.checked)}
                className="h-4 w-4 rounded border-zinc-300 text-brand-600"
              />
              <span>{t('profile.lowData')}</span>
            </label>

            <button
              type="submit"
              disabled={savingProfile}
              className="rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
            >
              {savingProfile ? t('common.loading') : t('profile.save')}
            </button>
          </form>
        </section>

        <section className="rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
          {channel ? (
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-lg font-bold">{channel.name}</h2>
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  @{channel.handle} · {channel.subscriber_count} {t('channel.subscribers')} ·{' '}
                  {channel.video_count} {t('channel.videos')}
                </p>
              </div>
              <Link
                href={`/channel/${channel.handle}`}
                className="inline-flex items-center justify-center rounded-xl border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
              >
                {t('channel.title')}
              </Link>
            </div>
          ) : (
            <div>
              <h2 className="text-lg font-bold">{t('channel.createTitle')}</h2>
              <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                {t('channel.createSubtitle')}
              </p>

              {channelErr ? (
                <div className="mt-4">
                  <ErrorState message={channelErr} />
                </div>
              ) : null}

              <form onSubmit={(e) => void handleCreateChannel(e)} className="mt-4 space-y-4">
                <div>
                  <label htmlFor="ch-handle" className="mb-1 block text-sm font-medium">
                    {t('channel.handle')}
                  </label>
                  <input
                    id="ch-handle"
                    type="text"
                    required
                    pattern="^[a-z0-9][a-z0-9_-]{2,29}$"
                    value={handle}
                    onChange={(e) => setHandle(e.target.value.toLowerCase())}
                    placeholder="my_channel"
                    className="w-full rounded-xl border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
                  />
                  <p className="mt-1 text-xs text-zinc-500">{t('channel.handleHint')}</p>
                </div>

                <div>
                  <label htmlFor="ch-name" className="mb-1 block text-sm font-medium">
                    {t('channel.name')}
                  </label>
                  <input
                    id="ch-name"
                    type="text"
                    required
                    maxLength={80}
                    value={channelName}
                    onChange={(e) => setChannelName(e.target.value)}
                    className="w-full rounded-xl border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
                  />
                </div>

                <div>
                  <label htmlFor="ch-desc" className="mb-1 block text-sm font-medium">
                    {t('channel.description')}
                  </label>
                  <textarea
                    id="ch-desc"
                    rows={3}
                    maxLength={2000}
                    value={channelDesc}
                    onChange={(e) => setChannelDesc(e.target.value)}
                    className="w-full rounded-xl border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
                  />
                </div>

                <button
                  type="submit"
                  disabled={creatingChannel}
                  className="rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
                >
                  {creatingChannel ? t('common.loading') : t('channel.createCta')}
                </button>
              </form>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
