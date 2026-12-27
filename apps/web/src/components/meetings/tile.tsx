import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface TileProps {
  name: string;
  /** Whose words are heard now. The tile lights up. */
  speaking: boolean;
  /** Fills the tile. */
  children: ReactNode;
  /** The tile shows a picture, so the name needs a dark edge behind it. */
  picture?: boolean;
  badge?: ReactNode;
  action?: ReactNode;
  /** Shown below the tile. */
  footer?: ReactNode;
  className?: string;
}

/** One place in the meeting, for the person or for an agent. */
export function Tile({
  name,
  speaking,
  children,
  picture = false,
  badge,
  action,
  footer,
  className,
}: TileProps) {
  return (
    <li className={cn('flex min-w-0 flex-col gap-2', className)}>
      <div
        data-speaking={speaking}
        className={cn(
          '@container relative isolate grid min-h-36 flex-none place-items-center overflow-hidden rounded-2xl bg-hub bg-linear-to-br from-hub-from to-hub-to text-hub-foreground transition-shadow sm:aspect-video',
          speaking &&
            'shadow-[0_0_28px_-2px_var(--line-live)] ring-4 ring-line-live ring-offset-2 ring-offset-card',
        )}
      >
        {children}
        {badge ? <div className="absolute top-2 left-2 z-10">{badge}</div> : null}
        <div
          className={cn(
            'absolute inset-x-0 bottom-0 z-10 flex items-end justify-between gap-2 p-2 pt-6',
            picture && 'bg-linear-to-t from-black/70 to-transparent',
          )}
        >
          <p className="line-clamp-2 min-w-0 px-1 pb-1 font-semibold wrap-anywhere text-white">
            {name}
          </p>
          {action}
        </div>
      </div>
      {footer}
    </li>
  );
}
