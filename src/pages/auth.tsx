import Head from 'next/head';
import { useRouter } from 'next/router';
import React, { useEffect, useState } from 'react';
import type { ConfirmationResult } from 'firebase/auth';
import { Phone, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/lib/auth/AuthContext';
import { useI18n } from '@/lib/i18n';

export default function AuthPage() {
  const router = useRouter();
  const { t } = useI18n();
  const { profile, configured, signInWithGoogle, sendPhoneOtp, confirmPhoneOtp } = useAuth();

  const [tab, setTab] = useState<'google' | 'phone'>('google');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      void router.replace('/profile');
    }
  }, [profile, router]);

  const handleGoogle = async () => {
    setSubmitting(true);
    setLocalError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : t('common.errorGeneric'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setLocalError(null);
    try {
      const result = await sendPhoneOtp(phone.trim(), 'recaptcha-container');
      setConfirmation(result);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : t('common.errorGeneric'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmation) return;
    setSubmitting(true);
    setLocalError(null);
    try {
      await confirmPhoneOtp(confirmation, otp.trim());
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : t('common.errorGeneric'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Head>
        <title>{`${t('nav.signIn')} — ${t('app.name')}`}</title>
      </Head>

      <div className="mx-auto max-w-md py-8">
        <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mb-6 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-brand-100 text-brand-600 dark:bg-brand-600/20 dark:text-brand-500">
              <ShieldCheck className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="text-xl font-bold">{t('auth.title')}</h1>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{t('auth.subtitle')}</p>
          </div>

          {!configured ? (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
            >
              {t('auth.notConfigured')}
            </div>
          ) : null}

          <div
            role="tablist"
            className="mb-5 grid grid-cols-2 rounded-xl bg-zinc-100 p-1 dark:bg-zinc-800"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'google'}
              onClick={() => {
                setTab('google');
                setLocalError(null);
              }}
              className={`rounded-lg py-2 text-sm font-medium transition-colors ${
                tab === 'google'
                  ? 'bg-white text-zinc-950 shadow-sm dark:bg-zinc-950 dark:text-white'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              {t('auth.googleTab')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'phone'}
              onClick={() => {
                setTab('phone');
                setLocalError(null);
              }}
              className={`rounded-lg py-2 text-sm font-medium transition-colors ${
                tab === 'phone'
                  ? 'bg-white text-zinc-950 shadow-sm dark:bg-zinc-950 dark:text-white'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              {t('auth.phoneTab')}
            </button>
          </div>

          {localError ? (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
            >
              {localError}
            </div>
          ) : null}

          {tab === 'google' ? (
            <button
              type="button"
              disabled={!configured || submitting}
              onClick={() => void handleGoogle()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-3 text-sm font-semibold text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? t('common.loading') : t('auth.google')}
            </button>
          ) : !confirmation ? (
            <form onSubmit={(e) => void handleSendOtp(e)} className="space-y-4">
              <div>
                <label htmlFor="phone-input" className="mb-1 block text-sm font-medium">
                  {t('auth.phoneLabel')}
                </label>
                <div className="relative">
                  <Phone
                    className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-zinc-400"
                    aria-hidden="true"
                  />
                  <input
                    id="phone-input"
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder={t('auth.phonePlaceholder')}
                    className="w-full rounded-xl border border-zinc-300 bg-transparent py-2.5 pl-10 pr-3 text-sm dark:border-zinc-700"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={!configured || submitting}
                className="w-full rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? t('common.loading') : t('auth.sendOtp')}
              </button>
            </form>
          ) : (
            <form onSubmit={(e) => void handleVerifyOtp(e)} className="space-y-4">
              <div>
                <label htmlFor="otp-input" className="mb-1 block text-sm font-medium">
                  {t('auth.otpLabel')}
                </label>
                <input
                  id="otp-input"
                  type="text"
                  inputMode="numeric"
                  required
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  placeholder={t('auth.otpPlaceholder')}
                  className="w-full rounded-xl border border-zinc-300 bg-transparent px-3 py-2.5 text-sm tracking-widest dark:border-zinc-700"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
              >
                {submitting ? t('common.loading') : t('auth.verifyOtp')}
              </button>
            </form>
          )}

          <div id="recaptcha-container" />
        </div>
      </div>
    </>
  );
}
