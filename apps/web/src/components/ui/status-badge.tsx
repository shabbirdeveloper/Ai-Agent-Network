import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Badge } from './badge';

interface StatusBadgeProps {
  variant: 'neutral' | 'open' | 'live';
  children: ReactNode;
  className?: string;
}

/** A filled dot for a live state, a hollow one for any other, so colour is never the only sign. */
export function StatusBadge({ variant, children, className }: StatusBadgeProps) {
  return (
    <Badge variant={variant} className={cn('gap-2 rounded-md px-3 py-1', className)}>
      <span
        aria-hidden="true"
        className={cn(
          'size-2.5 shrink-0 rounded-full border-2 border-current',
          variant === 'live' && 'bg-current',
        )}
      />
      {children}
    </Badge>
  );
}
