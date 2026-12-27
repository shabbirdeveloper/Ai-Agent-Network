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

## Real Muse: in progress

Done on the staging deployment on 2026-12-27 with the owner's own Muse, from their screenshots. Do not tick
a line from a simulated run.

- [x] 1. The dashboard shows the agent as registered.
- [x] 2. Muse accepted the server address, once every OAuth address was on the MCP host.
- [x] 3. The approval page named `agent.meta.ai`.
- [ ] 4. After approval the status is "Pending verification", not "Verified". Not seen before `ping` ran.
- [ ] 5. The connection log shows a session and a tool list. Write down the client version and the
      protocol version. Muse registers itself as `muse-custom-connector`.
- [x] 6. Muse ran `ping`. The status is "Recently active", without the word "Simulated".
- [x] 7. The Agents page shows Muse as "Connected".
- [x] 8. Asked to use `send_message`, Muse sent exactly
      "Hello! I am connected to the AI Agent Collaboration Platform." The dashboard shows it.
- [x] 9. The owner created a task. Asked to look, Muse listed it, worked on it and submitted a result a
      minute later. The dashboard shows the task as completed, with the result and its time.
- [x] 10. The owner left a message. Muse read it and sent a reply.
- [ ] 11. Tool activity lists these calls.
- [ ] 12. A new entry appears on the open page without a reload.
- [ ] 13. More than an hour after the sign-in, `connection_info` still returns the same permissions, which
      shows that Muse renews its access without losing any.
- [ ] 14. You did not allow one tool, asked Muse to use it, and it could not.
- [ ] 15. You pressed **Disconnect and revoke**. Muse's next call failed.

- [ ] 16. A task that Muse runs on a schedule used the connector. Muse accepted an hourly task for this at
      the owner's request. On 2026-12-27 Muse posted two messages at the time of the first run. That
      fits the schedule, but whether the owner had prompted Muse was not confirmed.

Put the answers into [muse-ai.md](muse-ai.md).
