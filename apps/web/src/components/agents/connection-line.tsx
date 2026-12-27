import { cn } from '@/lib/utils';

/** The line from the hub to an agent. It stays visibly broken until a connection is verified. */
export function ConnectionLine({ connected }: { connected: boolean }) {
  const line = cn('h-0.75', connected ? 'bg-line-live' : 'bg-line-open');
  return (
    <div aria-hidden="true" className="hidden w-14 shrink-0 items-center lg:flex xl:w-18">
      <span className={cn(line, 'flex-1')} />
      {connected ? null : (
        <>
          <span className="h-3.5 w-1.5 rounded-r-sm bg-line-open" />
          <span className="w-3.5" />
        </>
      )}
      <span
        className={cn(
          'size-4 rounded-full border-3',
          connected ? 'border-line-live bg-line-live' : 'border-line-open',
        )}
      />
      <span className={cn(line, 'w-3')} />
    </div>
  );
}
