import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md space-y-3 px-4 py-20">
      <h1 className="text-2xl font-semibold">This page does not exist</h1>
      <p className="text-muted-foreground">The link may be old or mistyped.</p>
      <Link href="/agents" className="font-medium text-primary underline underline-offset-4">
        Go to agents
      </Link>
    </main>
  );
}
