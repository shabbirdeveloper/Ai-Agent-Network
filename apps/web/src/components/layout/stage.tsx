import type { ReactNode } from 'react';

/** A dark surface over the full width of the page. It joins the sidebar into one shape. */
export function Stage({ children }: { children: ReactNode }) {
  return (
    <div
      data-stage
      className="relative isolate pt-8 pb-10 text-hub-foreground first:-mt-6 md:pt-12 md:pb-14 md:first:-mt-10"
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
