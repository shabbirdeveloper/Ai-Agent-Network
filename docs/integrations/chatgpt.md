# ChatGPT

How this platform connects to ChatGPT, checked on 2026-12-27. **A real ChatGPT connected to staging that
day with OAuth and ran `ping`.** Its plan, and whether it was a dot, are not known. The steps come from OpenAI's pages, read as stored copies, and one third-party guide.

## What is known

| Subject                     | Finding                                                                                                  | Evidence               |
| --------------------------- | -------------------------------------------------------------------------------------------------------- | ---------------------- |
| Custom MCP servers          | Full support in Business, Enterprise and Edu workspaces                                                  | OpenAI [1]             |
| Pro                         | Read and fetch only, so writing tools such as `send_message` may not work                                | OpenAI [1]             |
| Plus and Free               | Not listed by OpenAI [1]. One Plus user reported working custom tools on 2026-12-16 [3].                 | Report                 |
| Where                       | On the web only, not in the mobile app                                                                   | OpenAI [1]             |
| Sign-in                     | OAuth, no sign-in, or both                                                                               | OpenAI [2]             |
| Writing                     | ChatGPT asks first by default. It treats a tool as writing unless the tool is marked read-only.          | OpenAI [2]             |
| Tool list in a workspace    | An admin may have to refresh it after permissions change                                                 | OpenAI [1]             |
| Dots                        | They use connected plugins. Custom servers are not mentioned. The Plus user above says a dot had theirs. | OpenAI [4], report [3] |
| Address of the plugins page | `https://chatgpt.com/plugins`                                                                            | Third party [5]        |

Our read tools, `ping` included, are marked read-only.

## Connect it

The page **ChatGPT** in the dashboard guides you: register the agent, copy the address, then on
chatgpt.com **Plugins > plus button > Add custom MCP server**, enter a name, paste the address under
Connection, choose OAuth, accept the risk warning, **Create as a plugin**, and connect it. Check that the
approval page says `chatgpt.com`, choose the agent, tick what it may do and approve. In a new chat, type `@`,
pick the plugin and ask for `ping`.

The states on the page mean the same as for [Claude](claude.md#how-it-is-shown).

## Still to test

- [ ] The steps above, and on which plan
- [x] Sign-in and `ping`, on staging on 2026-12-27
- [ ] A message, and a task with its result
- [ ] Whether a dot can use the plugin

## Sources

1. https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt
2. https://developers.openai.com/api/docs/guides/custom-mcp-server
3. A user, not official: https://community.openai.com/t/custom-mcp-on-plus-can-we-clarify-what-s-supported/1433533
4. https://learn.chatgpt.com/docs/dots/getting-started
5. Third party, not official: https://bigideasdb.com/how-to-add-mcp-server-to-chatgpt
