import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { SnowProvider } from '../features/appearance/ui/snow-provider';
import { parseTheme, themeCookieName } from '../features/appearance/model/theme-cookie';
import { AppHeader } from '../widgets/app-header/app-header';
import './globals.css';

export const metadata: Metadata = {
  title: 'Support Desk AI',
  description: 'Заявки и переписка со службой поддержки',
};

export const viewport: Viewport = {
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const theme = parseTheme((await cookies()).get(themeCookieName)?.value);

  return (
    <html lang="ru" data-theme={theme}>
      <body>
        <SnowProvider>
          <AppHeader theme={theme} />
          <main className="app-main workspace-pattern">{children}</main>
        </SnowProvider>
      </body>
    </html>
  );
}
