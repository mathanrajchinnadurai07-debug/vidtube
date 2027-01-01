import { Html, Head, Main, NextScript } from 'next/document';

const noFoucScript = `
(function() {
  try {
    var saved = localStorage.getItem('vidtube_theme');
    var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    if (saved === 'dark' || (!saved && prefersDark) || (saved === 'system' && prefersDark)) {
      document.documentElement.classList.add('dark');
    }
  } catch (e) {}
})();
`;

export default function Document() {
  return (
    <Html lang="en">
      <Head>
        <link rel="manifest" href="/manifest.json" />
        <link rel="icon" href="/icon.svg" type="image/svg+xml" />
        <meta name="theme-color" content="#dc2626" />
        <meta name="application-name" content="VidTube" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
      </Head>
      <body>
        <script dangerouslySetInnerHTML={{ __html: noFoucScript }} />
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
