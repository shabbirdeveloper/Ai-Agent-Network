import type { AgentProvider, MeetingParticipant } from '@platform/contracts';

type Agent = Pick<MeetingParticipant, 'agentId' | 'name' | 'provider'>;

/** An agent, everyone in so many words, or nobody in particular. */
export type Addressee = { agentId: string } | 'everyone' | null;

const words = (list: string): ReadonlySet<string> => new Set(list.split(' '));
const names = (list: string): readonly string[] => list.split(', ');

/** What people call each provider's agent, in the scripts that speech recognition writes. */
const CALLED: Readonly<Record<AgentProvider, readonly string[]>> = {
  meta_muse: names('muse, muze, mews, myuz, miuz, میوز, میوس, میوزی, म्यूज, म्यूस'),
  anthropic_claude_duet: names(
    'claude, claud, klaud, klod, clod, duet, کلاڈ, کلاؤڈ, کلوڈ, کلود, क्लाउड, क्लॉड, क्लोड',
  ),
  openai_chatgpt_dots: names(
    'chatgpt, chat gpt, gpt, dot, dots, چیٹ جی پی ٹی, ڈاٹ, ڈاٹس, चैटजीपीटी, चैट जीपीटी, चैट जी पी टी, डॉट, डॉट्स',
  ),
};
/** Ordinary words that recognition writes for a name. They count only when somebody is called. */
const MISHEARD: Readonly<Record<AgentProvider, readonly string[]>> = {
  meta_muse: names('news, muses, mus, نیوز, न्यूज'),
  anthropic_claude_duet: names('cloud, clouds, clawed'),
  openai_chatgpt_dots: names('dart, doubt'),
};

/** Parts of a display name that nobody uses alone to call an agent. */
const FILLERS = words('my mera meri agent ai the');
const CALLS = words(
  'hey hi hello ok okay so and acha achha accha oye oy ay aray arey are suno sunao sunein han haan ji dear bhai yes no now ہیلو ہائے ہے اوکے اچھا اوئے ارے سنو سنیں ہاں جی بھائی हेलो हैलो हाय हे ओके अच्छा ओए अरे सुनो हाँ हां जी भाई',
);
/** After a name these make it something that is talked about. */
const PARTICLES = words(
  's ka ki ke k ko kay sy se ne nay ny pe per has had was said says کا کی کے کو سے نے پر का की के को से ने पर',
);
const AND = words('and aur or ya اور یا और या');
/** Before a name at the end these make it something that is talked about. */
const ABOUT = words(
  'about with of from to for by like use using than in on is was the a my and aur or ya not mean called named yani اور یا یعنی और या यानी',
);
const YOU = words(
  'you your yours tum tumhara tumhari tumhare tumhain aap ap apka apki aapka aapki aapke batao batao btao batain bolo tell please تم تمہارا تمہاری تمہارے آپ بتاؤ بتائیں بتائیے بولو तुम तुम्हारा तुम्हारी तुम्हारे आप बताओ बताइए बोलो',
);
const QUESTION_STARTS = words('can could would will do did are what how why which kya kaise');
const ALL = names(
  'everyone, everybody, all of you, you all, aap sab, ap sab, tum sab, sab log, آپ سب, تم سب, سب لوگ, आप सब, तुम सब, सब लोग',
);

interface Token {
  word: string;
  /** Whether punctuation follows, which typed text has and spoken text mostly lacks. */
  pause: boolean;
}

/** Writes the same sound the same way, whatever keyboard or speech service it came from. */
const plain = (text: string) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u064b-\u0652]/g, '')
    .normalize('NFD')
    .replace(/\u093c/g, '')
    .normalize('NFC')
    .replaceAll('ي', 'ی')
    .replaceAll('ك', 'ک');

const tokensOf = (text: string): Token[] =>
  Array.from(plain(text).matchAll(/([\p{L}\p{M}\p{N}]+)(\s*[,،:;.!?؟।])?/gu), (match) => ({
    word: match[1] ?? '',
    pause: match[2] !== undefined,
  }));

interface Name {
  parts: readonly string[];
  agentIds: ReadonlySet<string>;
  misheard: boolean;
}

function namesOf(agents: readonly Agent[]): Name[] {
  const found = new Map<string, { agentIds: Set<string>; misheard: boolean }>();
  const add = (name: string, agentId: string, misheard: boolean) => {
    const key = tokensOf(name)
      .map(({ word }) => word)
      .join(' ');
    if (!key) return;
    const known = found.get(key);
    if (known) known.agentIds.add(agentId);
    else found.set(key, { agentIds: new Set([agentId]), misheard });
  };
  for (const { agentId, name } of agents) {
    add(name, agentId, false);
    const short = tokensOf(name).filter(({ word }) => !FILLERS.has(word));
    add(short.map(({ word }) => word).join(' '), agentId, false);
  }
  // What an agent is really called goes before what others call its provider.
  const own = new Set(found.keys());
  for (const { agentId, provider } of agents) {
    for (const name of CALLED[provider]) if (!own.has(plain(name))) add(name, agentId, false);
    for (const name of MISHEARD[provider]) if (!own.has(plain(name))) add(name, agentId, true);
  }
  return Array.from(found, ([key, value]) => ({ parts: key.split(' '), ...value })).sort(
    (a, b) => b.parts.length - a.parts.length,
  );
}

const sameAgents = (one: Name, other: Name) =>
  one.agentIds.size === other.agentIds.size &&
  [...one.agentIds].every((id) => other.agentIds.has(id));

const startsAt = (tokens: readonly Token[], parts: readonly string[], start: number) =>
  start >= 0 && parts.every((part, index) => tokens[start + index]?.word === part);

/** "Muse se poochna hai" is said to Muse, "Muse se acha" is not. */
const asksAfter = (tokens: readonly Token[], next: number) => {
  if (!/^(se|sy|سے|से)$/.test(tokens[next]?.word ?? '')) return false;
  const [verb = '', helper = ''] = tokens.slice(next + 1, next + 3).map(({ word }) => word);
  return (
    /^(sawal|sawaal|question|pooch|puch|poch|سوال|پوچھ|सवाल|पूछ)/.test(verb) ||
    (/^(baat|bat|بات|बात)$/.test(verb) && /^(kar|kr|کر|कर)/.test(helper))
  );
};

/** Whether the words after a name speak to somebody. */
function speaksToYou(tokens: readonly Token[], next: number) {
  let position = next;
  while (QUESTION_STARTS.has(tokens[position]?.word ?? '')) position += 1;
  return YOU.has(tokens[position]?.word ?? '');
}

/**
 * Finds out whom a sentence is said to, so that calling an agent by name is enough to talk to it.
 * Only a name at the start or the end calls somebody. In the middle it is talked about. Two names, or
 * a name that two agents share, mean everyone.
 */
export function addresseeOf(text: string, agents: readonly Agent[]): Addressee {
  const tokens = tokensOf(text);
  const known = namesOf(agents);
  const nameAt = (start: number) => known.find(({ parts }) => startsAt(tokens, parts, start));
  const one = ({ agentIds }: Name): Addressee => {
    const [agentId, ...others] = agentIds;
    return agentId && others.length === 0 ? { agentId } : 'everyone';
  };

  let start = 0;
  while (CALLS.has(tokens[start]?.word ?? '') && !nameAt(start)) start += 1;
  const calledOut = start > 0;
  // "My Dot" also when the agent is only called "Dots".
  if (FILLERS.has(tokens[start]?.word ?? '') && !nameAt(start)) start += 1;
  const first = nameAt(start);
  if (first) {
    const next = start + first.parts.length;
    const paused = tokens[next - 1]?.pause ?? false;
    const following = tokens[next]?.word ?? '';
    const called = calledOut || paused || next >= tokens.length || speaksToYou(tokens, next);
    const talkedAbout = !paused && PARTICLES.has(following) && !asksAfter(tokens, next);
    if (!talkedAbout && (called || !first.misheard)) {
      const second = nameAt(AND.has(following) ? next + 1 : next);
      const all =
        AND.has(following) && ALL.some((name) => startsAt(tokens, name.split(' '), next + 1));
      return all || (second && !sameAgents(first, second)) ? 'everyone' : one(first);
    }
  }

  if (ALL.some((name) => tokens.some((_, index) => startsAt(tokens, name.split(' '), index)))) {
    return 'everyone';
  }

  // "What do you think, Muse?"
  const last = known.find(
    ({ parts, misheard }) => !misheard && startsAt(tokens, parts, tokens.length - parts.length),
  );
  if (last) {
    const before = tokens[tokens.length - last.parts.length - 1];
    const toSomebody = before?.pause === true || tokens.some(({ word }) => YOU.has(word));
    if (before && toSomebody && !ABOUT.has(before.word)) return one(last);
  }

  // "I want to ask Muse", "Mujhe Muse se poochna hai"
  for (const index of tokens.keys()) {
    const name = nameAt(index);
    if (!name || name.misheard) continue;
    const before = tokens[index - 1]?.word;
    if (before === 'ask' || asksAfter(tokens, index + name.parts.length)) return one(name);
    if (before === 'for' && tokens[index - 2]?.word === 'question') return one(name);
  }
  return null;
}
