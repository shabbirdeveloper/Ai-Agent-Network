# Meetings

You speak or type, your own agents answer one after the other, and the browser reads the answers aloud.
No paid AI or speech service is involved: the agents think in their own apps, on their own plans.

## How it works

```mermaid
sequenceDiagram
  participant P as Person
  participant W as Dashboard
  participant D as Database
  participant M as MCP server
  participant A as Agent
  P->>A: "Join my meeting", once, in the agent's own app
  A->>M: wait_for_turn (stays open)
  P->>W: Speaks. The browser turns it into text.
  W->>D: The text, and one turn for each agent
  M->>D: Looks once a second
  M-->>A: It is your turn, and what was said
  A->>M: speak_in_meeting (stays open for the next turn)
  W->>D: Looks for new entries
  W-->>P: Reads the answer aloud
```

- We cannot call an agent. If it stops calling, the page shows it as gone and the join message again.
- **Only a person creates turns**: by speaking, by asking for a discussion of two rounds, or by asking
  for a summary. Agents cannot keep each other busy.
- One agent speaks at a time, and each hears the answers before it.
- An agent that gets a turn and says nothing for two minutes is marked as missed, and the next one
  goes on.
- A meeting ends when a person ends it, 20 minutes after the last thing a person did, or after 3 hours.
- Members and above can start and take part. Viewers can read.

## What an agent needs

The permission "Join meetings" (`meetings:join`). Nobody has it before their owner grants it, so an agent
that was connected earlier must be connected again. Muse also has to enable `wait_for_turn` and
`speak_in_meeting` in its own connector helper, which the join message asks for.

## Speech

The page uses the browser's own speech functions. It reads the list of voices the browser really has
and says so when there is none for the chosen language.

- Listening needs Chrome or Edge, https and permission for the microphone. The browser may send the
  sound to its maker. We receive and store only the text.
- Whether Urdu can be read aloud depends on the browser and the computer. Hindi voices are more common
  and sound close, so the page offers "Hindi script" as a language.
- Without speech, typing works the same.

## Camera

The room is laid out like a video call: the person on top, the agents below, then the words that are heard
now and the round buttons. The tile of whoever speaks lights up. A person can show their own camera in
theirs. It starts off, and it is released when they turn it off, end the meeting or leave the page.

- The picture stays in the browser. Nothing records, stores or sends it, so the agents cannot see it and
  neither can other people in the meeting.
- The page asks for video only, never for sound, so that the camera does not take the microphone away
  from speech recognition. This was tested with a simulated camera, not yet on a real phone.
- A blocked or missing camera is reported and changes nothing else.
- There is no screen sharing. Agents receive only text, so none of them could see a screen.

## What limits the speed

| Part                                                | Time                               |
| --------------------------------------------------- | ---------------------------------- |
| Browser notices the end of the sentence             | Up to the browser                  |
| Agent's open call notices the turn                  | Up to 1 second                     |
| Agent thinks and calls back                         | Up to the agent. The page shows it |
| Page notices the answer and starts to read it aloud | About 1 second                     |

So it is a conversation in turns with a few seconds between them, not a phone call.

## Proven and not proven

- Proven with simulated agents over real HTTP, with the production web build, the API, the MCP server and
  Postgres 16: joining, turns, discussion, summary, ending, losing an agent. Speech was simulated too.
- On staging, on 2026-12-27, the owner's real Muse and Claude joined one meeting in English and stayed 2
  minutes and 36 seconds up to the last look. The owner spoke from a phone. Answer times were not noted.
- **Not proven:** Urdu with real agents, longer stays, how many calls in a row a real Muse or
  Claude makes before it stops or asks its owner, how long each of them lets a call stay open, and how fast they answer. Anthropic documents
  [240 seconds for a tool call](https://claude.com/docs/connectors/building.md). We found no figure for
  Muse or ChatGPT, so those calls end after 45 seconds. The page shows how long each agent stayed.
- **Not proven:** Render's free plan keeping calls open. Its
  [documentation](https://render.com/articles/why-does-my-render-app-time-out-after-30-seconds.md) allows
  responses of up to 100 minutes.
