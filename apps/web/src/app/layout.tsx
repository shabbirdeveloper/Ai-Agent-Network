import '@fontsource-variable/lora/index.css';
import '@fontsource-variable/lora/wght-italic.css';
import '@fontsource-variable/schibsted-grotesk/index.css';
import './globals.css';
import type { Metadata, Viewport } from 'next';
import { connection } from 'next/server';
import type { ReactNode } from 'react';
import { brandIcon } from '@/lib/brand-icon';
import { webEnvironment } from '@/lib/env';

export async function generateMetadata(): Promise<Metadata> {
  await connection();
  const { appName, appLogo } = webEnvironment();
  return {
    title: { default: appName, template: `%s | ${appName}` },
    description: 'Connect the personal AI agents you already use and manage their access.',
    icons: { icon: brandIcon(appLogo), apple: brandIcon(appLogo) },
    robots: { index: false, follow: false },
  };
}

export const viewport: Viewport = { themeColor: '#143f3a' };

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Pages carry a per-request security nonce, so they are always rendered on request.
  await connection();
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
