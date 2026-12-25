import { lookup as dnsLookup } from 'node:dns';
import { request } from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';

const TIMEOUT_MS = 5_000;
const MAX_BYTES = 32 * 1024;

const reservedV4 = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 3],
] as const) {
  reservedV4.addSubnet(network, prefix, 'ipv4');
}

// For IPv6 only global unicast is accepted, without the ranges that embed IPv4 addresses.
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');
const reservedV6 = new BlockList();
reservedV6.addSubnet('2001::', 23, 'ipv6');
reservedV6.addSubnet('2001:db8::', 32, 'ipv6');
reservedV6.addSubnet('2002::', 16, 'ipv6');
reservedV6.addSubnet('3fff::', 20, 'ipv6');

export function isPublicAddress(address: string): boolean {
  switch (isIP(address)) {
    case 4:
      return !reservedV4.check(address, 'ipv4');
    case 6:
      return globalV6.check(address, 'ipv6') && !reservedV6.check(address, 'ipv6');
    default:
      return false;
  }
}

/**
 * Resolves a name and refuses it when any of its addresses is not public. The connection uses the
 * addresses checked here, so a second DNS answer cannot point it somewhere else.
 */
export const publicLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (error, addresses) => {
    const [first] = addresses;
    if (error) {
      callback(error, []);
    } else if (!first || !addresses.every(({ address }) => isPublicAddress(address))) {
      callback(new Error('host does not resolve to a public address'), []);
    } else if (options.all) {
      callback(null, addresses);
    } else {
      callback(null, first.address, first.family);
    }
  });
};

export interface FetchedDocument {
  body: string;
  cacheControl: string | undefined;
}

/**
 * Downloads a small JSON document from an address chosen by someone else. No redirects, no private
 * networks, and limits on time and size. The caller must have validated the URL's form.
 */
export function fetchPublicJson(url: URL): Promise<FetchedDocument> {
  return new Promise((resolve, reject) => {
    const req = request(
      url,
      {
        agent: false,
        headers: { accept: 'application/json' },
        lookup: publicLookup,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
      (res) => {
        const fail = (message: string) => {
          reject(new Error(message));
          res.destroy();
        };
        if (res.statusCode !== 200) {
          fail(`answered with status ${res.statusCode ?? 0}`);
          return;
        }
        if (!/^application\/([\w.+-]+\+)?json\b/i.test(res.headers['content-type'] ?? '')) {
          fail('did not answer with JSON');
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_BYTES) fail('document is too large');
          else chunks.push(chunk);
        });
        res.on('error', reject);
        res.on('end', () => {
          resolve({
            body: Buffer.concat(chunks).toString('utf8'),
            cacheControl: res.headers['cache-control'],
          });
        });
      },
    );
    req.on('error', reject);
    req.end();
  });
}
