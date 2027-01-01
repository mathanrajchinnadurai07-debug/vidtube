import type { AppProps } from 'next/app';
import { useEffect } from 'react';
import '@/styles/globals.css';
import { AuthProvider } from '@/lib/auth/AuthContext';
import { I18nProvider } from '@/lib/i18n';
import { ThemeProvider } from '@/lib/theme';
import { AppShell } from '@/components/AppShell';

export default function App({ Component, pageProps }: AppProps) {
  useEffect(() => {
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch((err) => {
        console.warn('[PWA] Service worker registration failed:', err);
      });
    }
  }, []);

  return (
    <ThemeProvider>
      <I18nProvider>
        <AuthProvider>
          <AppShell>
            <Component {...pageProps} />
          </AppShell>
        </AuthProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}
