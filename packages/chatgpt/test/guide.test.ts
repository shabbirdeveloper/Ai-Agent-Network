import { AGENT_TOOLS, PROVIDER_CATALOG, isProviderCallback } from '@platform/contracts';
import { expect, it } from 'vitest';
import { CHATGPT_GUIDE } from '../src/index.js';

it('names a sign-in host that the server recognises', () => {
  const { provider, signInHost } = CHATGPT_GUIDE;
  expect(provider).toBe('openai_chatgpt_dots');
  const [callback = ''] = PROVIDER_CATALOG[provider].signInCallbacks;
  expect(isProviderCallback(provider, callback)).toBe(true);
  expect(new URL(callback).host).toBe(signInHost);
});

it('asks only for tools that exist, with the permissions they need', () => {
  for (const { prompt, scopes } of CHATGPT_GUIDE.prompts) {
    const named = Object.entries(AGENT_TOOLS).filter(([tool]) =>
      new RegExp(`\\b${tool}\\b`).test(prompt),
    );
    expect(named.map(([, scope]) => scope).sort()).toEqual([...scopes].sort());
  }
});
