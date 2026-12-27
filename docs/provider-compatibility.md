# Provider compatibility

What our MCP server must offer so that each provider's client can use it. Checked on 2026-12-25.
On 2026-12-27 a real Muse and a real Claude chat signed in to the staging deployment with OAuth and ran
`ping`. That does not prove Claude Duet. ChatGPT has not been connected.
What the products themselves can do is in [provider-capabilities.md](provider-capabilities.md).

| Requirement                               | Muse AI                                       | Claude (Duet not confirmed)                                                     | ChatGPT (Dots not confirmed) | Our server                                         |
| ----------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------- | -------------------------------------------------- |
| Public HTTPS address                      | Yes, by reports [4] [7]                       | Yes [2]                                                                         | Yes, or OpenAI's tunnel [3]  | Staging only                                       |
| Streamable HTTP                           | Yes, by reports [4] [7]                       | Yes. SSE only for addresses ending in `/sse` [2]                                | Yes [3]                      | Built                                              |
| OAuth                                     | Yes, by two reports [7] [8]                   | Yes. Client ID metadata document recommended, dynamic registration accepted [2] | Yes [3]                      | Built, both kinds                                  |
| `offline_access` in metadata, for renewal | Unknown                                       | Not stated                                                                      | Yes [3]                      | Built                                              |
| Fixed token                               | Described in guides, no proof [1]             | Beta for some organizations [2]                                                 | Not stated                   | Built, but not meant for production connections    |
| Known sign-in address                     | Reported, two hosts of Meta [4] [8]           | Published                                                                       | Published                    | All three are recognised                           |
| Background work                           | Scheduled tasks [9], connector use not stated | Unknown                                                                         | Unknown                      | Not assumed. An agent sees new work when it calls. |

## What to expect from each client

- **Muse AI:** Meta says that you can ask Muse to create a custom connector, but does not name MCP
  there [10]. Several reports give the sign-in addresses `https://agent.meta.ai/api/hatch/oauth/callback`
  and `https://muse.ai/api/hatch/oauth/callback` [4] [8]. Module 03 accepts both as proof of Muse,
  because only Meta can receive a code sent to its own hosts. Muse is offered in selected countries, so
  check yours first. Details are in [integrations/muse-ai.md](integrations/muse-ai.md).
- **Claude:** each person can block a tool or always allow it, so a granted permission does not mean
  that Claude will call the tool. The connector pages do not mention Duet. See
  [integrations/claude.md](integrations/claude.md).
- **ChatGPT:** checked again on 2026-12-27, see [integrations/chatgpt.md](integrations/chatgpt.md). The full set of tools needs a Business, Enterprise or Edu workspace. Pro can only read,
  and custom servers work only on the web [3]. ChatGPT keeps a copy of the tool list until a workspace
  admin refreshes it, so refresh after changing permissions. It may ask before each write.
- **Any other MCP client:** it works if it supports Streamable HTTP and either OAuth with S256 PKCE or
  its own `Authorization` header. The server never behaves differently because of a provider's name.

## Sources

1. Third party, not official: https://anythingmcp.com/guides/clients/muse
2. Custom connectors (copy from 2026-10-31), https://claude.com/docs/connectors/custom/remote-mcp
3. Connecting custom MCP servers in ChatGPT, https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt
4. Third party, not official: https://github.com/koala73/worldmonitor/issues/9527
5. MCP specification 2026-07-28, https://modelcontextprotocol.io/specification/2026-07-28/changelog.md
6. MCP authorization, https://modelcontextprotocol.io/specification/latest/basic/authorization.md
7. First-hand report, not official: https://github.com/desktop-commander/remote-desktop-commander/issues/118
8. First-hand report, not official: https://github.com/memorysmithapp/memorysmithapp/issues/665
9. Meta, scheduled tasks: https://www.meta.com/help/superintelligence/1484325780075655/
10. Meta, custom connectors: https://www.meta.com/help/superintelligence/1687253048996149/
