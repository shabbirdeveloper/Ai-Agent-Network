import { cn } from '@/lib/utils';

/** How far down the hub each line ends, in the middle of its agent's row. */
const rowMiddle = (index: number, count: number) => ((index + 0.5) / count) * 600;

/**
 * The lines from the hub to each agent. A line stays visibly broken until that connection is
 * verified. Decorative: every agent's card says the same in words.
 */
export function ConnectionLines({ connected }: { connected: boolean[] }) {
  return (
    <div aria-hidden="true" className="relative z-10 hidden w-28 shrink-0 lg:block xl:w-40">
      <svg
        viewBox="0 0 100 600"
        preserveAspectRatio="none"
        focusable="false"
        className="absolute inset-0 size-full motion-safe:animate-draw"
      >
        {connected.map((live, index) => {
          const y = rowMiddle(index, connected.length);
          return (
            <path
              key={y}
              d={`M0 300 C55 300 45 ${y} 100 ${y}`}
              fill="none"
              strokeWidth="2.5"
              vectorEffect="non-scaling-stroke"
              strokeDasharray={live ? undefined : '7 9'}
              className={live ? 'stroke-hub-orbit' : 'stroke-line-open-bright'}
            />
          );
        })}
      </svg>
      <div className="absolute inset-y-0 -right-2 flex flex-col">
        {connected.map((live, index) => (
          <span key={index} className="grid flex-1 place-items-center">
            <span
              className={cn(
                'size-4 rounded-full border-3 motion-safe:animate-arrive',
                live ? 'border-hub-orbit bg-hub-orbit' : 'border-line-open-bright bg-hub-to',
              )}
            />
          </span>
        ))}
      </div>
    </div>
  );
}
