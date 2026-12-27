import type {
  OAuthClientProvider,
  OAuthDiscoveryState,
  StoredOAuthClientInformation,
  StoredOAuthTokens,
} from '@modelcontextprotocol/client';

/** Keeps everything in memory, for the local test client and the automated tests. */
export class LocalOAuthProvider implements OAuthClientProvider {
  readonly clientMetadata;
  /** The sign-in page to open. Set once the server has asked for sign-in. */
  authorizationUrl: URL | undefined;
  #client: StoredOAuthClientInformation | undefined;
  #tokens: StoredOAuthTokens | undefined;
  #verifier = '';
  #discovery: OAuthDiscoveryState | undefined;
  readonly #state = crypto.randomUUID();

  constructor(readonly redirectUrl: string) {
    this.clientMetadata = {
      client_name: 'Local test client',
      redirect_uris: [redirectUrl],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    };
  }

  state = () => this.#state;
  clientInformation = () => this.#client;
  tokens = () => this.#tokens;
  codeVerifier = () => this.#verifier;
  discoveryState = () => this.#discovery;
  saveDiscoveryState(state: OAuthDiscoveryState) {
    this.#discovery = state;
  }
  /** Called when the server rejects something stored here, so that sign-in starts afresh. */
  invalidateCredentials() {
    this.#tokens = undefined;
  }
  saveClientInformation(client: StoredOAuthClientInformation) {
    this.#client = client;
  }
  saveTokens(tokens: StoredOAuthTokens) {
    this.#tokens = tokens;
  }
  saveCodeVerifier(verifier: string) {
    this.#verifier = verifier;
  }
  redirectToAuthorization(url: URL) {
    this.authorizationUrl = url;
  }
}
