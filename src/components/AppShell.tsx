import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  BarChart3,
  Flame,
  FolderHeart,
  Globe,
  Home,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Play,
  Search,
  Sun,
  Upload,
  User as UserIcon,
  Users,
} from 'lucide-react';
import { useAuth } from '@/lib/auth/AuthContext';
import { useI18n } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';
import { NotificationBell } from '@/components/NotificationBell';

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { t, locale, setLocale } = useI18n();
  const { resolvedTheme, setTheme } = useTheme();
  const { profile, loading, signOut } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  const navItems = [
    { href: '/', label: t('nav.home'), icon: Home },
    { href: '/trending', label: t('nav.trending'), icon: Flame },
    { href: '/subscriptions', label: t('nav.subscriptions'), icon: Users },
    { href: '/library', label: t('nav.library'), icon: FolderHeart },
  ];

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    void router.push(`/search?q=${encodeURIComponent(q)}`);
  };

  return (
    <div className="min-h-screen bg-white text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-brand-600 focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
      >
        {t('nav.skipToContent')}
      </a>

      {/* Top Header */}
      <header className="sticky top-0 z-40 flex h-14 items-center justify-between gap-3 border-b border-zinc-200 bg-white/95 px-3 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/95 sm:px-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            aria-label="Toggle navigation"
            className="hidden rounded-lg p-2 text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800 md:inline-flex"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          <Link
            href="/"
            className="flex items-center gap-2 rounded-lg px-1 py-1 font-bold tracking-tight"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-600 text-white">
              <Play className="h-4 w-4 fill-current" aria-hidden="true" />
            </span>
            <span className="text-base sm:text-lg">{t('app.name')}</span>
          </Link>
        </div>

        {/* Search Bar */}
        <form
          onSubmit={handleSearch}
          role="search"
          className="hidden max-w-xl flex-1 sm:flex"
        >
          <div className="flex w-full overflow-hidden rounded-full border border-zinc-300 bg-zinc-50 focus-within:border-brand-600 dark:border-zinc-700 dark:bg-zinc-900">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('nav.searchPlaceholder')}
              aria-label={t('nav.searchPlaceholder')}
              className="w-full bg-transparent px-4 py-1.5 text-sm outline-none"
            />
            <button
              type="submit"
              aria-label="Search"
              className="border-l border-zinc-300 bg-zinc-100 px-4 text-zinc-700 hover:bg-zinc-200 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </form>

        {/* Controls: Language, Theme, Auth */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => setLocale(locale === 'en' ? 'ta' : 'en')}
            aria-label={t('lang.label')}
            title={t('lang.label')}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <Globe className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{locale === 'en' ? 'தமிழ்' : 'EN'}</span>
          </button>

          <button
            type="button"
            onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
            aria-label={resolvedTheme === 'dark' ? t('theme.light') : t('theme.dark')}
            title={resolvedTheme === 'dark' ? t('theme.light') : t('theme.dark')}
            className="rounded-lg p-2 text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            {resolvedTheme === 'dark' ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          {loading ? (
            <div className="h-8 w-20 animate-pulse rounded-full bg-zinc-200 dark:bg-zinc-800" />
          ) : profile ? (
            <div className="flex items-center gap-1.5">
              <NotificationBell />
              <Link
                href="/profile"
                className="inline-flex items-center gap-2 rounded-full border border-zinc-200 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-800 dark:hover:bg-zinc-800"
              >
                <UserIcon className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="max-w-[96px] truncate">{profile.display_name}</span>
              </Link>
              <button
                type="button"
                onClick={() => void signOut()}
                aria-label={t('nav.signOut')}
                title={t('nav.signOut')}
                className="rounded-lg p-2 text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <Link
              href="/auth"
              className="inline-flex items-center gap-1.5 rounded-full bg-brand-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 sm:text-sm"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              <span>{t('nav.signIn')}</span>
            </Link>
          )}
        </div>
      </header>

      <div className="flex">
        {/* Desktop Sidebar */}
        <aside
          aria-label="Primary navigation"
          className={`hidden shrink-0 border-r border-zinc-200 dark:border-zinc-800 md:flex md:flex-col md:justify-between ${
            sidebarOpen ? 'w-56' : 'w-16'
          } min-h-[calc(100vh-3.5rem)] p-2 transition-all`}
        >
          <nav className="space-y-1">
            {navItems.map(({ href, label, icon: Icon }) => {
              const active = router.pathname === href;
              return (
                <Link
                  key={href}
                  href={href}
                  className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                    active
                      ? 'bg-zinc-100 text-zinc-950 dark:bg-zinc-800 dark:text-white'
                      : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900'
                  }`}
                >
                  <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                  {sidebarOpen ? <span className="truncate">{label}</span> : null}
                </Link>
              );
            })}

            <div className="my-3 border-t border-zinc-200 dark:border-zinc-800" />

            <Link
              href="/upload"
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${
                router.pathname === '/upload'
                  ? 'bg-zinc-100 text-zinc-950 dark:bg-zinc-800 dark:text-white'
                  : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900'
              }`}
            >
              <Upload className="h-5 w-5 shrink-0" aria-hidden="true" />
              {sidebarOpen ? <span className="truncate">{t('nav.upload')}</span> : null}
            </Link>

            <Link
              href="/studio"
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${
                router.pathname.startsWith('/studio')
                  ? 'bg-zinc-100 text-zinc-950 dark:bg-zinc-800 dark:text-white'
                  : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900'
              }`}
            >
              <BarChart3 className="h-5 w-5 shrink-0" aria-hidden="true" />
              {sidebarOpen ? <span className="truncate">{t('nav.studio')}</span> : null}
            </Link>

            <Link
              href="/profile"
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${
                router.pathname === '/profile'
                  ? 'bg-zinc-100 text-zinc-950 dark:bg-zinc-800 dark:text-white'
                  : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900'
              }`}
            >
              <UserIcon className="h-5 w-5 shrink-0" aria-hidden="true" />
              {sidebarOpen ? <span className="truncate">{t('nav.profile')}</span> : null}
            </Link>
          </nav>

          {sidebarOpen ? (
            <footer className="px-3 py-3 text-xs text-zinc-500 dark:text-zinc-400">
              <div className="flex flex-wrap gap-x-3 gap-y-1">
                <Link href="/legal/terms" className="hover:underline">
                  {t('legal.terms')}
                </Link>
                <Link href="/legal/privacy" className="hover:underline">
                  {t('legal.privacy')}
                </Link>
                <Link href="/legal/copyright" className="hover:underline">
                  {t('legal.copyright')}
                </Link>
              </div>
            </footer>
          ) : null}
        </aside>

        {/* Main Content */}
        <main
          id="main-content"
          className="min-w-0 flex-1 px-4 py-6 pb-20 sm:px-6 md:pb-8"
        >
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 flex h-14 items-center justify-around border-t border-zinc-200 bg-white/95 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/95 md:hidden"
      >
        {navItems.map(({ href, label, icon: Icon }) => {
          const active = router.pathname === href;
          return (
            <Link
              key={href}
              href={href}
              className={`flex flex-col items-center justify-center gap-0.5 px-2 py-1 text-[11px] font-medium ${
                active ? 'text-brand-600 dark:text-brand-500' : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span className="max-w-[68px] truncate">{label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
