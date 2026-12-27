'use client';

import { useState, type ReactNode } from 'react';

interface StepDetailsProps {
  current: boolean;
  summary: ReactNode;
  children: ReactNode;
}

/**
 * Opens when its step becomes the current one. It never closes by itself: creating a token moves
 * the wizard on, while the token is still on screen and is shown only once.
 */
export function StepDetails({ current, summary, children }: StepDetailsProps) {
  const [open, setOpen] = useState(current);
  const [wasCurrent, setWasCurrent] = useState(current);
  if (current !== wasCurrent) {
    setWasCurrent(current);
    if (current) setOpen(true);
  }
  return (
    <details
      open={open}
      onToggle={(event) => {
        setOpen(event.currentTarget.open);
      }}
    >
      <summary className="flex cursor-pointer flex-wrap items-center gap-3 px-5 py-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
        {summary}
      </summary>
      <div className="space-y-4 px-5 pb-5 text-sm">{children}</div>
    </details>
  );
}
