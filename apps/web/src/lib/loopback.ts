const LOOPBACK = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/;

/** True for an address that only this computer can reach. */
export const isLoopback = (url: string) => LOOPBACK.test(url);
