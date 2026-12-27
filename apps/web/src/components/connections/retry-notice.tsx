import { AutoRefresh } from './auto-refresh';
import { REFRESH_SECONDS } from './labels';

/** For a page whose data could not be loaded, for example while a sleeping server wakes up. */
export function RetryNotice() {
  return (
    <p>
      <AutoRefresh />
      This page tries again every {REFRESH_SECONDS} seconds.
    </p>
  );
}
