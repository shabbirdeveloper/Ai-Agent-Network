'use client';

import { Button } from '@/components/ui/button';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto max-w-md space-y-4 px-4 py-20">
      <h1 className="text-2xl font-semibold">This page could not load</h1>
      <p className="text-muted-foreground">
        The details are in the server log. Trying again often fixes a brief outage.
      </p>
      <Button onClick={reset}>Try again</Button>
    </main>
  );
}
