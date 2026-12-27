import { Stage } from './stage';

const PULSE = 'animate-pulse rounded-2xl motion-reduce:animate-none';

/** Shown in place of a page while the server gathers its data. Shaped like the page to come. */
export function PageLoading() {
  return (
    <>
      <Stage>
        <div role="status">
          <span className="sr-only">Loading</span>
          <div aria-hidden="true" className="space-y-4">
            <div className={`${PULSE} h-11 w-56 bg-hub-foreground/10`} />
            <div className={`${PULSE} h-5 w-full max-w-md bg-hub-foreground/10`} />
          </div>
        </div>
      </Stage>
      <div aria-hidden="true" className={`${PULSE} h-56 bg-muted`} />
      <div aria-hidden="true" className={`${PULSE} h-40 bg-muted`} />
    </>
  );
}
