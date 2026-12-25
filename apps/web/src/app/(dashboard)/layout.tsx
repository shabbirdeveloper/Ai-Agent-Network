import type { ReactNode } from 'react';
import { DashboardShell } from '@/components/layout/dashboard-shell';
import { webEnvironment } from '@/lib/env';
import { requireSession } from '@/lib/session';

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const session = await requireSession();
  return (
    <DashboardShell appName={webEnvironment().appName} session={session}>
      {children}
    </DashboardShell>
  );
}
