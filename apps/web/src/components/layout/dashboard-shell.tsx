import type { ReactNode } from 'react';
import { signOut } from '@/app/sign-in/actions';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import type { Session } from '@/lib/session';
import { BrandLogo } from './brand-logo';
import { MainNav } from './main-nav';

interface DashboardShellProps {
  appName: string;
  appLogo: string | null;
  session: Session;
  children: ReactNode;
}

export function DashboardShell({ appName, appLogo, session, children }: DashboardShellProps) {
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_1fr]">
      <a
        href="#content"
        className="sr-only z-10 rounded-md bg-primary px-4 py-3 text-primary-foreground focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 bg-hub-to px-4 py-3 text-hub-foreground md:sticky md:top-0 md:h-dvh md:flex-col md:flex-nowrap md:items-stretch md:gap-8 md:overflow-y-auto md:px-3 md:py-6">
        <p className="flex min-w-0 flex-1 items-center gap-3 font-bold md:flex-none md:px-2">
          <BrandLogo appName={appName} appLogo={appLogo} />
          <span className="min-w-0 leading-tight wrap-anywhere">{appName}</span>
        </p>
        <div className="order-last -mx-4 w-[calc(100%+2rem)] md:order-none md:mx-0 md:w-auto md:flex-1">
          <MainNav />
        </div>
        {session.state === 'signed_in' ? (
          <form action={signOut} className="flex items-center gap-2 md:block md:space-y-2">
            {session.email ? (
              <p className="hidden px-3 text-sm wrap-anywhere text-hub-muted md:block">
                {session.email}
              </p>
            ) : null}
            <Button
              type="submit"
              variant="outline"
              size="sm"
              className="border-hub-foreground/25 bg-transparent hover:bg-hub-foreground/10 focus-visible:outline-gold md:w-full"
            >
              Sign out
            </Button>
          </form>
        ) : null}
      </header>
      <main
        id="content"
        tabIndex={-1}
        className="min-w-0 overflow-x-clip px-4 py-6 outline-none md:px-10 md:py-10"
      >
        <div className="mx-auto max-w-5xl space-y-6 has-[[data-stage=wide]]:max-w-7xl">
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
