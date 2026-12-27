import type { ReactNode } from 'react';
import { DashboardShell } from '@/components/layout/dashboard-shell';
import { webEnvironment } from '@/lib/env';
import { requireSession } from '@/lib/session';

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const session = await requireSession();
  const { appName, appLogo } = webEnvironment();
  return (
    <DashboardShell appName={appName} appLogo={appLogo} session={session}>
      {children}
    </DashboardShell>
  );
}
