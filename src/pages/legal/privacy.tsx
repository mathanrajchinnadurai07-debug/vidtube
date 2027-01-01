import Head from 'next/head';
import { useI18n } from '@/lib/i18n';

export default function PrivacyPage() {
  const { t } = useI18n();
  return (
    <>
      <Head>
        <title>{`${t('legal.privacy')} — ${t('app.name')}`}</title>
      </Head>
      <article className="mx-auto max-w-3xl space-y-4">
        <h1 className="text-2xl font-bold">Privacy Policy</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          VidTube collects only the account details required for authentication (Google or Phone
          OTP), channel display, and user preferences. Private account data is protected with
          database Row Level Security and is never exposed to other users.
        </p>
      </article>
    </>
  );
}
