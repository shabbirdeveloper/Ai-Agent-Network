import { cn } from '@/lib/utils';

/** The line from the hub to an agent. It stays visibly broken until a connection is verified. */
export function ConnectionLine({ connected }: { connected: boolean }) {
  return (
    <div aria-hidden="true" className="hidden w-24 shrink-0 items-center lg:flex">
      <span className={cn('h-1 flex-1', connected ? 'bg-line-live' : 'bg-line-open')} />
      {connected ? null : (
        <>
          <span className="h-4 w-2 rounded-r-sm bg-line-open" />
          <span className="w-6" />
        </>
      )}
      <span
        className={cn(
          'size-4 rounded-full border-4',
          connected ? 'border-line-live bg-line-live' : 'border-line-open bg-background',
        )}
      />
      <span className={cn('h-1 w-3', connected ? 'bg-line-live' : 'bg-line-open')} />
    </div>
  );
}
