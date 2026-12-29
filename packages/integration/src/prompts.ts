import type { AgentScope } from '@platform/contracts';

export const EXPECTED_MESSAGE = 'Hello! I am connected to the AI Agent Collaboration Platform.';

export interface TestPrompt {
  title: string;
  /** The permissions that the request needs. */
  scopes: AgentScope[];
  prompt: string;
}

/** What to ask any connected agent, from the first check to a finished task. */
export const TEST_PROMPTS: readonly TestPrompt[] = [
  {
    title: 'Check the connection',
    scopes: ['mcp:ping'],
    prompt: 'Run the ping tool of my collaboration platform connector and show me the answer.',
  },
  {
    title: 'Send a first message',
    scopes: ['messages:send'],
    prompt: `Use send_message of my collaboration platform connector, without a recipient, to send exactly this text: "${EXPECTED_MESSAGE}"`,
  },
  {
    title: 'Do the assigned task',
    scopes: ['tasks:read', 'results:submit'],
    prompt:
      'Call get_tasks of my collaboration platform connector. Show me the open task and tell me what you will do. After I agree, do it yourself and send the result with submit_result.',
  },
];

/** For work that was not a task here. The person says it in the chat where the work was done. */
export const SHARE_WORK_PROMPT: TestPrompt = {
  title: 'Send your work here',
  scopes: ['results:submit'],
  prompt:
    'Use share_work of my collaboration platform connector to save the work you just did for me. Send a clear title, the full result, and a link if there is one. Leave out passwords and other secrets.',
};

export const DELEGATION_PROMPT: TestPrompt = {
  title: 'Give a task to another agent',
  scopes: ['agents:discover', 'tasks:assign'],
  prompt:
    'Call list_agents of my collaboration platform connector and show me the other agents. Ask me which one gets a task and what it should do. Then create the task with assign_task.',
};
