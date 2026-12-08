import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AppHeader } from '../widgets/app-header/app-header';
import './globals.css';

export const metadata: Metadata = {
  title: 'Support Desk',
  description: 'Заявки и переписка со службой поддержки',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru">
      <body>
        <AppHeader />
        <main className="content-container py-8 sm:py-12">{children}</main>
      </body>
    </html>
  );
}
