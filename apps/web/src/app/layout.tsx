import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { SnowProvider } from '../features/appearance/ui/snow-provider';
import { parseTheme, themeCookieName } from '../features/appearance/model/theme-cookie';
import { AppHeader } from '../widgets/app-header/app-header';
import { getServerSession } from '../entities/session/api/get-me.server';
import './globals.css';

export const metadata: Metadata = {
  title: 'Рядом — поддержка',
  description: 'Заявки и переписка со службой поддержки',
};

export const viewport: Viewport = {
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Route boundaries handle API failures. Keep the shell usable during an outage.
  const [jar, user] = await Promise.all([cookies(), getServerSession().catch(() => null)]);
  const theme = parseTheme(jar.get(themeCookieName)?.value);

  return (
    <html lang="ru" data-theme={theme}>
      <head>
        <link rel="preload" href="/fonts/onest-cyrillic-wght-normal.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href="/fonts/onest-latin-wght-normal.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </head>
      <body>
        <SnowProvider>
          <AppHeader theme={theme} user={user} />
          <main className="app-main" id="main" tabIndex={-1}>{children}</main>
        </SnowProvider>
      </body>
    </html>
  );
}
