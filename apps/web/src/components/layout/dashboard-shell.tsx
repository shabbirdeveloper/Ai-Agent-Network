import type { ReactNode } from 'react';
import { signOut } from '@/app/sign-in/actions';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import type { Session } from '@/lib/session';
import { MainNav } from './main-nav';

interface DashboardShellProps {
  appName: string;
  session: Session;
  children: ReactNode;
}

export function DashboardShell({ appName, session, children }: DashboardShellProps) {
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_1fr]">
      <a
        href="#content"
        className="sr-only z-10 rounded-md bg-primary px-4 py-3 text-primary-foreground focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <header className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b bg-card px-4 py-3 md:sticky md:top-0 md:h-dvh md:flex-col md:flex-nowrap md:items-stretch md:gap-6 md:border-r md:border-b-0 md:py-6">
        <p className="flex-1 font-semibold wrap-anywhere md:flex-none md:px-3">{appName}</p>
        <div className="order-last w-full md:order-none md:flex-1">
          <MainNav />
        </div>
        {session.state === 'signed_in' ? (
          <form action={signOut} className="flex items-center gap-2 md:block md:space-y-2">
            {session.email ? (
              <p className="hidden px-3 text-sm wrap-anywhere text-muted-foreground md:block">
                {session.email}
              </p>
            ) : null}
            <Button type="submit" variant="outline" size="sm" className="md:w-full">
              Sign out
            </Button>
          </form>
        ) : null}
      </header>
      <main id="content" tabIndex={-1} className="min-w-0 px-4 py-6 outline-none md:px-10 md:py-10">
        <div className="mx-auto max-w-5xl space-y-6">
          {session.state === 'preview' ? (
            <Alert role="note">
              <AlertTitle>Sign-in is not set up</AlertTitle>
              <p>
                This is a local preview without an account, so no saved data is shown. Add your
                Supabase URL and publishable key to apps/web/.env.local to turn on sign-in.
              </p>
            </Alert>
          ) : null}
          {children}
        </div>
      </main>
    </div>
  );
}
