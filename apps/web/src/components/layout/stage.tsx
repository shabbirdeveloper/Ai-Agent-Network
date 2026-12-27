import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface StageProps {
  children: ReactNode;
  /** Gives the whole page more width. For a page that is mostly its stage. */
  wide?: boolean;
}

/** A dark surface over the full width of the page. It joins the sidebar into one shape. */
export function Stage({ children, wide = false }: StageProps) {
  return (
    <div
      data-stage={wide ? 'wide' : 'normal'}
      className={cn(
        'relative isolate text-hub-foreground first:-mt-6 md:first:-mt-10',
        wide ? 'pt-8 pb-10 md:pt-12 md:pb-14' : 'py-8 md:py-10',
      )}
    >
      {/* Wider than the page on purpose. The main area cuts it off. */}
      <div
        aria-hidden="true"
        className="absolute inset-y-0 left-1/2 -z-10 w-screen -translate-x-1/2 bg-hub-to"
      />
      <div
        aria-hidden="true"
        className="absolute inset-y-0 left-1/2 -z-10 w-screen -translate-x-1/2 bg-hub-light [--light-x:20%] [--light-y:20%] lg:[--light-x:calc(50%-28rem)] lg:[--light-y:55%]"
      />
      {children}
    </div>
  );
}
