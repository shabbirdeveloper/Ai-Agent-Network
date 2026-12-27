const PRIVATE_HOST =
  /^(localhost|.*\.localhost|.*\.local|.*\.internal|0\.0\.0\.0|127\..*|10\..*|192\.168\..*|169\.254\..*|172\.(1[6-9]|2\d|3[01])\..*|\[.*\]|[^.]+)$/i;

/**
 * Why an agent could not reach an address, or null when nothing speaks against it. Every provider
 * calls from its own cloud, so only a public https address can work.
 */
export function endpointProblem(
  endpoint: string,
  { name, vendor }: { name: string; vendor: string },
): string | null {
  if (!URL.canParse(endpoint)) return 'The MCP address is not valid.';
  const { protocol, hostname } = new URL(endpoint);
  if (PRIVATE_HOST.test(hostname)) {
    return `This address works only on your own computer or network. ${name} runs in ${vendor}’s cloud and cannot reach it.`;
  }
  return protocol === 'https:'
    ? null
    : `${name} needs an address that starts with https and has a valid certificate.`;
}
