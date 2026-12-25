import type { Readiness } from '@platform/contracts';

export const SERVICE_LABELS: Readonly<Record<Readiness['status'], string>> = {
  ready: 'Working',
  degraded: 'Setup incomplete',
  not_ready: 'Not working',
};
