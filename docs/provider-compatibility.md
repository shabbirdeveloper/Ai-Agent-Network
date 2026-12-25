# Provider compatibility

What our MCP server must offer so that each provider's client can use it. Checked on 2026-12-25. No
real provider has been connected, so every "Built" below was tested with the official MCP client only.
What the products themselves can do is in [provider-capabilities.md](provider-capabilities.md).

| Requirement                               | Muse AI                            | Claude (Duet not confirmed)                                                     | ChatGPT (Dots not confirmed) | Our server                                         |
| ----------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------- | ---------------------------- | -------------------------------------------------- |
| Public HTTPS address                      | Yes, per third parties [1]         | Yes [2]                                                                         | Yes, or OpenAI's tunnel [3]  | **Missing.** Nothing is deployed.                  |
| Streamable HTTP                           | Yes, per third parties [1]         | Yes. SSE only for addresses ending in `/sse` [2]                                | Yes [3]                      | Built                                              |
| OAuth                                     | Yes, per third parties [1]         | Yes. Client ID metadata document recommended, dynamic registration accepted [2] | Yes [3]                      | Built, both kinds                                  |
| `offline_access` in metadata, for renewal | Unknown                            | Not stated                                                                      | Yes [3]                      | Built                                              |
| Fixed token                               | Unknown                            | Beta for some organizations [2]                                                 | Not stated                   | Built, but not meant for production connections    |
| Known sign-in address                     | Only reported by a third party [4] | Published                                                                       | Published                    | Claude and ChatGPT are recognised                  |
| Background work                           | Unknown                            | Unknown                                                                         | Unknown                      | Not assumed. An agent sees new work when it calls. |

## What to expect from each client

- **Muse AI:** reported to be available only in the US and Canada [1]. One third-party report gives
  the sign-in address `https://agent.meta.ai/api/hatch/oauth/callback` [4]. Meta does not document it,
  so we do not treat it as proof. A connection from there works but does not mark Muse as connected.
- **Claude:** each person can block a tool or always allow it, so a granted permission does not mean
  that Claude will call the tool. The connector pages do not mention Duet.
- **ChatGPT:** the full set of tools needs a Business, Enterprise or Edu workspace. Pro can only read,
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
