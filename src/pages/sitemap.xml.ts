import type { GetServerSideProps } from 'next';
import { getSupabaseAnon } from '@/lib/db/supabaseServer';

export const getServerSideProps: GetServerSideProps = async ({ res }) => {
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/$/, '');
  const staticPaths = ['/', '/trending', '/search', '/legal/terms', '/legal/privacy', '/legal/copyright'];

  let videoUrls: Array<{ id: string; updated_at: string }> = [];
  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    try {
      const { data } = await getSupabaseAnon()
        .from('videos')
        .select('id, updated_at')
        .eq('visibility', 'public')
        .eq('status', 'ready')
        .order('published_at', { ascending: false })
        .limit(500);
      videoUrls = data ?? [];
    } catch {
      // Fallback to static paths only if DB unavailable at sitemap request time
    }
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${staticPaths
  .map((p) => `  <url><loc>${baseUrl}${p}</loc><changefreq>daily</changefreq></url>`)
  .join('\n')}
${videoUrls
  .map(
    (v) =>
      `  <url><loc>${baseUrl}/watch/${v.id}</loc><lastmod>${new Date(v.updated_at).toISOString()}</lastmod></url>`
  )
  .join('\n')}
</urlset>`;

  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
  res.write(xml);
  res.end();

  return { props: {} };
};

export default function SitemapXml() {
  return null;
}
