# Provider capabilities

Checked on 2026-12-25 against public pages. Some pages were read as stored copies, dated where
known. These products change quickly, so check again before building an integration.

**No integration exists.** This page records what would need to be true to build one. What our server
must offer each client is in [provider-compatibility.md](provider-compatibility.md).

## Summary

| Question                                          | Muse AI (Meta)                           | Claude Duet (Anthropic)                              | ChatGPT Dots (OpenAI)                                        |
| ------------------------------------------------- | ---------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------ |
| Can it use MCP servers?                           | Yes, listed in the connector terms [1]   | Uses your Claude connectors [3]                      | Uses connected plugins, which can hold MCP servers [6][7]    |
| Can it use a custom server, not only listed ones? | Third-party reports say yes [2]          | Yes for Claude [4]. Not stated for Duet.             | Yes for ChatGPT on the web [8]. Not stated for dots.         |
| Transport                                         | Third-party reports: Streamable HTTP [2] | Public HTTPS on port 443 [4]                         | Public HTTPS, or OpenAI's tunnel [8]                         |
| Sign-in to our server                             | OAuth, per a third party [11]            | OAuth, or no sign-in. Fixed headers are in beta. [5] | OAuth and OpenID Connect are covered [8]                     |
| Documented sign-in address                        | None                                     | `https://claude.ai/api/mcp/auth_callback` [5]        | `https://chatgpt.com/connector_platform_oauth_redirect` [10] |
| Can we call the agent from outside?               | Nothing documented                       | Nothing documented                                   | Nothing documented                                           |

## What this means

- **OAuth is built (Module 01).** It covers what Anthropic and OpenAI document: S256 PKCE, client ID
  metadata documents, dynamic registration, resource indicators and issuer identification.
- **A public HTTPS address is required.** None of the vendors' clouds can reach `localhost`.
- **Plans and regions limit access.** Duet needs a paid plan and is not available in the UK,
  Switzerland or the EEA [3]. Custom servers in ChatGPT depend on plan, and Pro is limited to read
  and fetch actions [8]. Check that your own accounts qualify before starting.

## Could not be confirmed

1. **Muse:** Meta's page on custom connectors does not mention MCP. That a custom MCP server works comes
   from users' reports. The current state is in [integrations/muse-ai.md](integrations/muse-ai.md).
2. **Duet:** Anthropic's Duet pages do not mention custom connectors or MCP.
3. **Dots:** OpenAI's dot guides do not mention custom MCP servers. One user reported on
   2026-12-16 that theirs worked in a dot [9]. OpenAI had not replied when we read the thread.

The way to settle all three is a manual test: deploy the MCP server, add it in each product by its
official settings, and record what happens.

## Sources

1. Muse Connector Terms, https://platform.muse.ai/terms
2. Third party, not official: https://dev.to/balaji_seenivasan_654eac4/meta-muse-vs-meta-ai-how-to-connect-an-mcp-server-1dap
   and https://mcptower.com/blog/muse-connectors-growth-channel
3. Get started with Claude Duet, https://support.claude.com/en/articles/17631495-get-started-with-claude-duet
4. Custom connectors using remote MCP, https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp
5. Authentication for connectors (copy from 2026-10-27), https://claude.com/docs/connectors/building/authentication
6. Get started with your dot (copy from 2026-12-11), https://learn.chatgpt.com/docs/dots/getting-started
7. Plugins, https://learn.chatgpt.com/docs/plugins
8. Connecting custom MCP servers in ChatGPT, https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt
9. Forum post by a user, https://community.openai.com/t/custom-mcp-on-plus-can-we-clarify-what-s-supported/1433533
10. Authentication for plugins, https://developers.openai.com/plugins/build/auth.md
11. Third party, not official: https://www.arcade.dev/blog/connect-meta-muse-mcp-gateway/
