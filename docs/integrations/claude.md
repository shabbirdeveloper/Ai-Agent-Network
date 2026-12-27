# Claude

How this platform connects to Claude, checked on 2026-12-27. **A real Claude chat connected on
2026-12-27** on the staging deployment: it signed in with OAuth, ran `ping` and assigned a task to a Muse
agent. **Claude Duet has not been tested.**

## What is known

| Subject                    | Finding                                                                                   | Evidence                |
| -------------------------- | ----------------------------------------------------------------------------------------- | ----------------------- |
| Custom connectors          | Free, Pro, Max, Ultra, Team and Enterprise. Free allows one.                              | Anthropic [1]           |
| Team and Enterprise        | An owner adds the connector, then each member connects                                    | Anthropic [1]           |
| Sign-in                    | OAuth with Claude's published client (CIMD). Automatic registration (DCR) is the fallback | Anthropic [1], our test |
| Sign-in address            | `https://claude.ai/api/mcp/auth_callback`                                                 | Anthropic [2]           |
| Which Claude app signed in | Cannot be told. The hosted apps share that address.                                       | Follows from [2]        |
| Duet                       | Uses the apps connected in Claude. Its page does not mention custom connectors.           | Anthropic [3]           |

So the page is called Claude, not Claude Duet, and says that a connection does not prove Duet.

## Connect it

The page **Claude** in the dashboard guides you: register the agent, copy the address, then in Claude
**Connectors > Add > Add custom connector**, paste the address, **Continue**, enter a name, keep OAuth and
"Claude's OAuth client (CIMD)", **Add**, **Connect**. Check that the approval page says `claude.ai`, choose
the agent, tick what it may do and approve. Then ask Claude to run `ping`.

An agent that was connected before this page existed appears there by itself. It need not reconnect.

## How it is shown

| Shown                     | Means                                                                               |
| ------------------------- | ----------------------------------------------------------------------------------- |
| Pending verification      | Access exists, but no ping has succeeded                                            |
| Verified, Recently active | The sign-in went to Claude's own address, and a ping succeeded                      |
| Other app signed in       | Some client signed in as this agent through an address we cannot tie to Claude      |
| Verified by token         | A client with a fixed credential ran the ping. That proves nothing about who it is. |

## Still to test

- [ ] Whether Duet can use this connector
- [ ] Renewal after an hour, a refused tool, and **Disconnect** with the real Claude

## Sources

1. https://claude.com/docs/connectors/custom/remote-mcp
2. https://claude.com/docs/connectors/building/authentication
3. https://support.claude.com/en/articles/17631495-get-started-with-claude-duet
