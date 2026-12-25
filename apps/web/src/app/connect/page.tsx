import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { checkConnectionRequest } from '@/lib/agent-management';
import { describeFailure } from '@/lib/api-client';
import { webEnvironment } from '@/lib/env';
import { requireSession } from '@/lib/session';
import { ConnectionRequestCard } from './connection-request-card';

export const metadata: Metadata = { title: 'Connect an app' };

type SearchParams = Record<string, string | string[] | undefined>;

/** Rebuilds the query with repeated parameters intact, because the API must see and refuse them. */
function toQuery(searchParams: SearchParams): string {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(searchParams)) {
    for (const item of [value ?? []].flat()) query.append(name, item);
  }
  return query.toString();
}

const Problem = ({ title, children }: { title: string; children?: ReactNode }) => (
  <Alert role="alert">
    <AlertTitle>{title}</AlertTitle>
    {children}
  </Alert>
);

async function Content({ query }: { query: string }) {
  const session = await requireSession();
  if (session.state !== 'signed_in') {
    return (
      <Problem title="Sign-in is not set up">
        <p>Apps can be connected once this server uses Supabase.</p>
      </Problem>
    );
  }
  let request;
  try {
    request = await checkConnectionRequest(session.accessToken, query);
  } catch (error) {
    return <Problem title="This request could not be loaded">{describeFailure(error)}</Problem>;
  }
  if (request.outcome === 'error') {
    return (
      <Problem title="This app cannot be connected">
        <p>{request.message}</p>
        {request.returnTo ? (
          <p className="mt-2">
            <a href={request.returnTo} rel="noreferrer" className="font-medium underline">
              Return to {new URL(request.returnTo).host}
            </a>
          </p>
        ) : null}
      </Problem>
    );
  }
  return (
    <ConnectionRequestCard
      appName={webEnvironment().appName}
      email={session.email}
      query={query}
      request={request}
    />
  );
}

export default async function ConnectPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-6 px-4 py-10">
      <h1 className="text-3xl font-semibold tracking-tight">Connect an app</h1>
      <Content query={toQuery(await searchParams)} />
    </main>
  );
}
