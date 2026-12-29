import { AGENT_TOOLS, type AgentToolName } from '@platform/contracts';
import { getContext, requestApproval } from './context.js';
import type { ToolDefinition } from './definition.js';
import { getAgentProfile, listAgents, ping, reportStatus } from './identity.js';
import { speakInMeeting, waitForTurn } from './meetings.js';
import { readMessages, sendMessage } from './messages.js';
import { assignTask, getTasks, submitResult, updateTaskStatus } from './tasks.js';
import { shareWork } from './work.js';

/** Every tool, always in this order, so that clients can cache the list. */
export const TOOLS: readonly ToolDefinition[] = [
  ping,
  getAgentProfile,
  reportStatus,
  listAgents,
  sendMessage,
  readMessages,
  getTasks,
  assignTask,
  updateTaskStatus,
  submitResult,
  shareWork,
  getContext,
  requestApproval,
  waitForTurn,
  speakInMeeting,
];

/** The tools that a caller may see and use. Without a database only ping can work. */
export const toolsFor = (scopes: readonly string[], hasDatabase: boolean) =>
  TOOLS.filter(
    ({ name }) => scopes.includes(AGENT_TOOLS[name]) && (hasDatabase || name === 'ping'),
  );

export const scopeOf = (name: AgentToolName) => AGENT_TOOLS[name];
