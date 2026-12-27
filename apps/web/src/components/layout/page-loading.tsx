const BLOCK = 'animate-pulse rounded-2xl bg-muted motion-reduce:animate-none';

/** Shown in place of a page while the server gathers its data. */
export function PageLoading() {
  return (
    <div role="status" className="space-y-6">
      <span className="sr-only">Loading</span>
      <div aria-hidden="true" className="space-y-3">
        <div className={`${BLOCK} h-9 w-48`} />
        <div className={`${BLOCK} h-5 w-full max-w-prose`} />
      </div>
      <div aria-hidden="true" className={`${BLOCK} h-56`} />
      <div aria-hidden="true" className={`${BLOCK} h-40`} />
    </div>
  );
}
