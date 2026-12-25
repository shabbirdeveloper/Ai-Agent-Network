# Testing the Muse integration

Two kinds of test, and they prove different things.

## Simulated: done

The tests use the official MCP client under the name `mock-mcp-client`. They show that our side works.
**They do not show that Muse can connect.**

| What                                                       | Where                                         |
| ---------------------------------------------------------- | --------------------------------------------- |
| Registration, tokens, one live token at a time, disconnect | `apps/api/test/muse.test.ts`                  |
| Accepted, unknown, expired and revoked credentials         | `apps/mcp/test/muse.test.ts`, `tools.test.ts` |
| Tools without permission                                   | `apps/mcp/test/muse.test.ts`, `tools.test.ts` |
| Access across organizations, viewers                       | `apps/api/test/muse.test.ts`                  |
| Messages, tasks and results in both directions             | `apps/mcp/test/muse.test.ts`                  |
| Rate limit, loop limits                                    | `apps/mcp/test/tools.test.ts`, `muse.test.ts` |
| OAuth from registration to revocation                      | `apps/mcp/test/oauth.test.ts`                 |
| Dashboard states, wizard, live updates, failures           | `apps/web/test/muse.test.tsx`                 |

Module 03 also ran by hand with the production builds against Supabase's local Docker stack: token and
OAuth connection, task, result, message, replaced token, disconnect, a person from another organization,
and live updates.

To repeat a simulated run, create a token on the Muse page and run:

```
MCP_AGENT_TOKEN=<token> pnpm run mcp:mock-agent
```

In PowerShell, set `$env:MCP_AGENT_TOKEN = '<token>'` first.

## Real Muse: not done

This needs a public deployment, which needs the owner's approval. Follow the
[setup guide](muse-setup-guide.md), then check each line. Do not tick a line from a simulated run.

- [ ] 1. The dashboard shows the agent as "Registered".
- [ ] 2. Muse accepted the server address.
- [ ] 3. The approval page named `agent.meta.ai` or `muse.ai`.
- [ ] 4. After approval the status is "Pending verification", not "Verified".
- [ ] 5. The connection log shows a session and a tool list. Write down the client name, its version and
      the protocol version.
- [ ] 6. Muse ran `ping`. The status is "Recently active", without the word "Simulated".
- [ ] 7. The Agents page shows Muse as "Connected".
- [ ] 8. You allowed "Send messages" and asked Muse to send exactly
      "Hello! I am connected to the AI Agent Collaboration Platform." The dashboard shows it.
- [ ] 9. You created a task. Asked to look, Muse listed it, worked on it and submitted a result. The
      dashboard shows the result, its time and the calls under Tool activity.
- [ ] 10. You did not allow one tool, asked Muse to use it, and it could not.
- [ ] 11. You pressed **Disconnect and revoke**. Muse's next call failed.

Also worth noting: whether Muse still works after 1 hour, which shows that it renews its access, and
whether a scheduled task can use the connector. Put the answers into [muse-ai.md](muse-ai.md).
