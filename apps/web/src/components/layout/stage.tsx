import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type StageTone = 'hub' | 'light' | 'white' | 'navy';

const SURFACE: Readonly<Record<StageTone, string>> = {
  hub: 'bg-hub-to',
  light: 'bg-background',
  white: 'bg-card',
  navy: 'bg-[#171b38]',
};

const LIGHT: Partial<Readonly<Record<StageTone, string>>> = {
  hub: 'bg-hub-light [--light-x:20%] [--light-y:20%] lg:[--light-x:calc(50%-28rem)] lg:[--light-y:55%]',
  navy: 'bg-radial-[ellipse_at_0%_45%] from-[#262b58] to-transparent to-60%',
};

interface StageProps {
  children: ReactNode;
  /** Gives the whole page more width. For a page that is mostly its stage. */
  wide?: boolean;
  tone?: StageTone;
}

/** A surface over the full width of the page. The dark one joins the sidebar into one shape. */
export function Stage({ children, wide = false, tone = 'hub' }: StageProps) {
  return (
    <div
      data-stage={wide ? 'wide' : 'normal'}
      className={cn(
        'relative isolate first:-mt-6 md:first:-mt-10',
        tone === 'hub' && 'text-hub-foreground',
        wide ? 'pt-6 pb-10 md:pt-8 md:pb-14' : 'py-8 md:py-10',
      )}
    >
      {/* Wider than the page on purpose. The main area cuts it off. */}
      <div
        aria-hidden="true"
        className={cn('absolute inset-y-0 left-1/2 -z-10 w-screen -translate-x-1/2', SURFACE[tone])}
      />
      {LIGHT[tone] ? (
        <div
          aria-hidden="true"
          className={cn('absolute inset-y-0 left-1/2 -z-10 w-screen -translate-x-1/2', LIGHT[tone])}
        />
      ) : null}
      {children}
    </div>
  );
}
