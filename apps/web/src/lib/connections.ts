import 'server-only';
import {
  agentCredentialSchema,
  agentGrantSchema,
  agentLinkSchema,
  approvalRequestSchema,
  issuedCredentialSchema,
  readinessSchema,
  securityEventSchema,
  toolActivitySchema,
  type AgentCredentialSummary,
  type AgentGrant,
  type AgentLink,
  type ApprovalRequest,
  type IssueCredentialInput,
  type SecurityEvent,
  type ToolActivity,
} from '@platform/contracts';
import { z } from 'zod';
import { callApi } from './api-client';
import { webEnvironment } from './env';

const TIMEOUT_MS = 4_000;
const anything = z.unknown();

const linksResponse = z.object({ links: z.array(agentLinkSchema) });
const approvalsResponse = z.object({ requests: z.array(approvalRequestSchema) });
const credentialsResponse = z.object({ credentials: z.array(agentCredentialSchema) });
const grantsResponse = z.object({ grants: z.array(agentGrantSchema) });
const eventsResponse = z.object({ events: z.array(securityEventSchema) });
const activityResponse = z.object({
  activity: z.array(toolActivitySchema),
  nextBefore: z.uuid().nullable(),
});

export interface AgentReference {
  organizationId: string;
  agentId: string;
}

export const agentPath = ({ organizationId, agentId }: AgentReference) =>
  `/organizations/${organizationId}/agents/${agentId}`;

/** The address that agents connect to. */
export const mcpEndpoint = () => `${webEnvironment().mcpUrl}/mcp`;

export async function loadAgentLinks(accessToken: string): Promise<AgentLink[]> {
  return (await callApi(accessToken, linksResponse, 'GET', '/agent-links')).links;
}

export async function loadApprovalRequests(accessToken: string): Promise<ApprovalRequest[]> {
  return (await callApi(accessToken, approvalsResponse, 'GET', '/approval-requests')).requests;
}

export interface AgentAccess {
  credentials: AgentCredentialSummary[];
  grants: AgentGrant[];
  events: SecurityEvent[];
  activity: ToolActivity[];
  /** Pass this back as `before` to read the next older page. */
  nextBefore: string | null;
}

/** Everything an owner or admin can see about one agent's access. No secret is part of it. */
export async function loadAgentAccess(
  accessToken: string,
  agent: AgentReference,
  before: string | null,
): Promise<AgentAccess> {
  const path = agentPath(agent);
  const page = before ? `?before=${encodeURIComponent(before)}` : '';
  const [{ credentials }, { grants }, { events }, { activity, nextBefore }] = await Promise.all([
    callApi(accessToken, credentialsResponse, 'GET', `${path}/credentials`),
    callApi(accessToken, grantsResponse, 'GET', `${path}/grants`),
    callApi(accessToken, eventsResponse, 'GET', `${path}/security-events`),
    callApi(accessToken, activityResponse, 'GET', `${path}/activity${page}`),
  ]);
  return { credentials, grants, events, activity, nextBefore };
}

/** Returns the token. The platform keeps only its hash, so it cannot be read again. */
export async function issueCredential(
  accessToken: string,
  agent: AgentReference,
  input: IssueCredentialInput,
): Promise<string> {
  const path = `${agentPath(agent)}/credentials`;
  return (await callApi(accessToken, issuedCredentialSchema, 'POST', path, input)).token;
}

export const revokeAccess = (
  accessToken: string,
  agent: AgentReference,
  kind: 'credentials' | 'grants',
  id: string,
) => callApi(accessToken, anything, 'DELETE', `${agentPath(agent)}/${kind}/${id}`);

export const decideApproval = (
  accessToken: string,
  organizationId: string,
  requestId: string,
  decision: 'approve' | 'deny',
) =>
  callApi(
    accessToken,
    anything,
    'POST',
    `/organizations/${organizationId}/approval-requests/${requestId}/decision`,
    { decision },
  );

export interface EndpointCheck {
  name: string;
  passed: boolean;
  detail: string;
}

const resourceMetadata = z.object({
  resource: z.string(),
  authorization_servers: z.array(z.string()).min(1),
});

async function check(
  name: string,
  work: (signal: AbortSignal) => Promise<Omit<EndpointCheck, 'name'>>,
): Promise<EndpointCheck> {
  try {
    return { name, ...(await work(AbortSignal.timeout(TIMEOUT_MS))) };
  } catch {
    return { name, passed: false, detail: 'The server gave no usable answer.' };
  }
}

/**
 * Checks the MCP server from this dashboard's own server, without any credential. It shows that
 * the server is set up, not that a provider's cloud can reach it.
 */
export async function testEndpoint(): Promise<EndpointCheck[]> {
  const { mcpUrl } = webEnvironment();
  const endpoint = mcpEndpoint();
  return Promise.all([
    check('Server is ready', async (signal) => {
      const response = await fetch(`${mcpUrl}/health/ready`, { cache: 'no-store', signal });
      const { status } = readinessSchema.parse(await response.json());
      return status === 'ready'
        ? { passed: true, detail: 'The server and its database are working.' }
        : {
            passed: false,
            detail: 'The server runs, but part of it is not set up or not working.',
          };
    }),
    check('Sign-in can be found', async (signal) => {
      const response = await fetch(`${mcpUrl}/.well-known/oauth-protected-resource/mcp`, {
        cache: 'no-store',
        signal,
      });
      const { resource } = resourceMetadata.parse(await response.json());
      return resource === endpoint
        ? { passed: true, detail: 'Agents are told where to sign in.' }
        : { passed: false, detail: `The server calls itself ${resource}, not ${endpoint}.` };
    }),
    check('Callers without access are refused', async (signal) => {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
        cache: 'no-store',
        signal,
      });
      return response.status === 401 && response.headers.has('www-authenticate')
        ? { passed: true, detail: 'A request without a credential was turned away.' }
        : { passed: false, detail: `Expected a refusal, but the answer was ${response.status}.` };
    }),
  ]);
}
