import { Stage } from '@/components/layout/stage';

const BLOCK = 'animate-pulse rounded-3xl bg-hub-foreground/10 motion-reduce:animate-none';

/** The same dark surface as the page, so that opening it does not flash. */
export default function AgentsLoading() {
  return (
    <Stage wide>
      <div role="status">
        <span className="sr-only">Loading</span>
        <div aria-hidden="true" className={`${BLOCK} h-12 w-52`} />
        <div aria-hidden="true" className="mt-10 grid gap-5 lg:ml-84 xl:ml-112">
          <div className={`${BLOCK} h-36`} />
          <div className={`${BLOCK} h-36`} />
          <div className={`${BLOCK} h-36`} />
        </div>
      </div>
    </Stage>
  );
}
