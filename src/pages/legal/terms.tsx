import Head from 'next/head';
import { useI18n } from '@/lib/i18n';

export default function TermsPage() {
  const { t } = useI18n();
  return (
    <>
      <Head>
        <title>{`${t('legal.terms')} — ${t('app.name')}`}</title>
      </Head>
      <article className="prose prose-zinc mx-auto max-w-3xl dark:prose-invert">
        <h1 className="text-2xl font-bold">Terms of Service</h1>
        <p className="mt-4 text-sm text-zinc-600 dark:text-zinc-400">
          By using VidTube, you agree to upload and share only content you own or have legal
          permission to distribute. Violations of copyright, safety, or community policies may
          result in content removal, account suspension, or permanent ban.
        </p>
      </article>
    </>
  );
}
