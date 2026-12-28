import {
  splitForSpeech,
  type Meeting,
  type MeetingEntry,
  type MeetingMemory,
} from '@platform/contracts';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { actInMeetingAction, endMeetingAction } from '@/app/(dashboard)/meetings/actions';
import { LastMinutes } from '@/components/meetings/last-minutes';
import { MeetingMemorySection } from '@/components/meetings/meeting-memory';
import { MeetingRoom } from '@/components/meetings/meeting-room';
import { voicesFor } from '@/lib/speech/speaker';

vi.mock('@/app/(dashboard)/meetings/actions', () => ({
  actInMeetingAction: vi.fn(() => Promise.resolve({ error: null, asked: 1 })),
  endMeetingAction: vi.fn(() => Promise.resolve({ error: null })),
}));
vi.mock('@/app/(dashboard)/integrations/actions', () => ({ createTaskAction: vi.fn() }));

const ORGANIZATION = '00000000-0000-4000-8000-000000000001';
const MUSE = '00000000-0000-4000-8000-000000000002';
const CLAUDE = '00000000-0000-4000-8000-000000000003';

const participant = {
  provider: 'meta_muse',
  state: 'listening',
  waitingTurn: null,
  stayedSeconds: 125,
  answers: 2,
  missed: 0,
  averageAnswerMs: 6_200,
} as const;
const meeting: Meeting = {
  id: '00000000-0000-4000-8000-000000000004',
  organizationId: ORGANIZATION,
  topic: 'Naam',
  language: 'ur-PK',
  live: true,
  createdAt: '2026-12-27T09:00:00Z',
  canSpeak: true,
  maxRounds: 5,
  naturalVoices: false,
  minutesBy: null,
  participants: [
    { ...participant, agentId: MUSE, name: 'My Muse' },
    {
      ...participant,
      agentId: CLAUDE,
      name: 'My Claude',
      provider: 'anthropic_claude_duet',
      state: 'not_joined',
      stayedSeconds: null,
      answers: 0,
      averageAnswerMs: null,
    },
  ],
  entries: [],
};
const entry = (sequence: number, body: string): MeetingEntry => ({
  id: `00000000-0000-4000-8000-0000000001${String(sequence).padStart(2, '0')}`,
  sequence,
  fromAgent: true,
  agentId: MUSE,
  speaker: 'My Muse',
  body,
  createdAt: '2026-12-27T09:01:00Z',
  kind: 'answer',
  isMinutes: false,
  answerMs: 5_400,
});

/** Stands in for the browser's voices. Tests decide when sound starts and ends. */
class FakeUtterance {
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  constructor(readonly text: string) {}
}
const synthesis = {
  spoken: [] as FakeUtterance[],
  voices: [] as { name: string; lang: string; voiceURI: string }[],
  getVoices: () => synthesis.voices,
  speak: (utterance: FakeUtterance) => synthesis.spoken.push(utterance),
  cancel: vi.fn(),
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
};
class FakeRecognition {
  static current: FakeRecognition | null = null;
  lang = '';
  onresult: ((event: unknown) => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  abort = vi.fn(() => this.onend?.());
  start() {
    FakeRecognition.current = this;
  }
  stop() {
    this.onend?.();
  }
  hear(...parts: string[]) {
    this.onresult?.({ results: parts.map((transcript) => [{ transcript }]) });
  }
}

const answerWith = (next: Partial<Meeting>) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(Response.json({ ...meeting, ...next }))),
  );
const passes = (milliseconds: number) => act(() => vi.advanceTimersByTimeAsync(milliseconds));
const row = (name: string) => {
  const [first] = within(screen.getByRole('list', { name: 'In this meeting' }))
    .getAllByRole('listitem')
    .filter((item) => within(item).queryByText(name));
  if (!first) throw new Error(`no tile for ${name}`);
  return within(first);
};
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  vi.useFakeTimers();
  synthesis.spoken = [];
  synthesis.voices = [{ name: 'Microsoft Uzma Online (Natural)', lang: 'ur-PK', voiceURI: 'uzma' }];
  vi.stubGlobal('speechSynthesis', synthesis);
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  vi.stubGlobal('webkitSpeechRecognition', FakeRecognition);
  answerWith({});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  localStorage.clear();
});

describe('speech text', () => {
  it('is split at sentence ends, also in Urdu and Hindi, into short pieces', () => {
    expect(splitForSpeech('Pehla.  Doosra?')).toEqual(['Pehla.', 'Doosra?']);
    expect(splitForSpeech('یہ پہلا ہے۔ کیا یہ دوسرا ہے؟')).toHaveLength(2);
    expect(splitForSpeech('एक है। दो है।')).toHaveLength(2);
    const long = 'word '.repeat(100).trim();
    const pieces = splitForSpeech(long);
    expect(pieces.every((piece) => piece.length <= 160)).toBe(true);
    expect(pieces.join(' ')).toBe(long);
    expect(splitForSpeech('x'.repeat(400)).join('')).toBe('x'.repeat(400));
  });

  it('uses only voices of the same language, natural ones first', () => {
    const voice = (name: string, lang: string) => ({ name, lang, voiceURI: name });
    const found = voicesFor(
      [voice('Kalpana', 'hi-IN'), voice('Salman', 'ur_IN'), voice('Uzma Natural', 'ur-PK')],
      'ur-PK',
    );
    expect(found.map(({ name }) => name)).toEqual(['Uzma Natural', 'Salman']);
  });
});

describe('camera', () => {
  const track = Object.assign(new EventTarget(), { stop: vi.fn(), muted: false });
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
  const withCamera = (getUserMedia: () => Promise<unknown>) => {
    const spy = vi.fn(getUserMedia);
    vi.stubGlobal('navigator', { userAgent: 'test', mediaDevices: { getUserMedia: spy } });
    return spy;
  };

  it('starts only when asked, without sound, and is released when turned off', async () => {
    const getUserMedia = withCamera(() => Promise.resolve(stream));
    render(<MeetingRoom initial={meeting} withoutPermission={[]} />);
    expect(getUserMedia).not.toHaveBeenCalled();
    press('More');
    expect(screen.getByText(/not recorded, saved or sent anywhere/)).toBeVisible();
    press('Turn camera on');
    await passes(0);
    expect(getUserMedia).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ audio: false }));
    expect(screen.getByLabelText('Your camera')).toBeVisible();
    press('Speak');
    expect(row('You').getByText('Microphone on')).toBeVisible();
    expect(track.stop).not.toHaveBeenCalled();
    press('Turn camera off');
    await passes(0);
    expect(track.stop).toHaveBeenCalledOnce();
    expect(screen.queryByLabelText('Your camera')).toBeNull();
  });

  it('is released when the person leaves or the meeting ends', async () => {
    withCamera(() => Promise.resolve(stream));
    const { unmount } = render(<MeetingRoom initial={meeting} withoutPermission={[]} />);
    press('Turn camera on');
    await passes(0);
    unmount();
    expect(track.stop).toHaveBeenCalledOnce();
    render(<MeetingRoom initial={meeting} withoutPermission={[]} />);
    press('Turn camera on');
    await passes(0);
    answerWith({ live: false });
    await passes(3_100);
    expect(track.stop).toHaveBeenCalledTimes(2);
  });

  it('is released when permission comes after it was turned off again', async () => {
    let allow: ((given: unknown) => void) | undefined;
    withCamera(
      () =>
        new Promise((resolve) => {
          allow = resolve;
        }),
    );
    render(<MeetingRoom initial={meeting} withoutPermission={[]} />);
    press('Turn camera on');
    await passes(0);
    press('Turn camera off');
    await passes(0);
    allow?.(stream);
    await passes(0);
    expect(track.stop).toHaveBeenCalledOnce();
    expect(screen.queryByLabelText('Your camera')).toBeNull();
  });

  it('says when it is blocked, and the meeting goes on', async () => {
    withCamera(() => Promise.reject(Object.assign(new Error('no'), { name: 'NotAllowedError' })));
    render(<MeetingRoom initial={meeting} withoutPermission={[]} />);
    press('Turn camera on');
    await passes(0);
    expect(screen.getByText(/The camera is blocked/)).toBeVisible();
    press('Speak');
    expect(screen.getByRole('button', { name: 'Done, send' })).toBeVisible();
  });
});

describe('meeting room', () => {
  it('sends what the person said after a pause, to the chosen agent', async () => {
    render(<MeetingRoom initial={meeting} withoutPermission={[]} />);
    press('More');
    fireEvent.change(screen.getByLabelText('Who should answer?'), { target: { value: MUSE } });
    press('Close More');
    expect(screen.getByText('Press Speak. Only My Muse answers.')).toBeVisible();
    press('Speak');
    const recognition = FakeRecognition.current;
    expect(recognition?.lang).toBe('ur-PK');
    act(() => recognition?.hear('sab se', 'acha naam?'));
    expect(screen.getByText('sab se acha naam?')).toBeVisible();
    expect(actInMeetingAction).not.toHaveBeenCalled();
    await passes(1_600);
    expect(actInMeetingAction).toHaveBeenCalledExactlyOnceWith(
      { organizationId: ORGANIZATION, meetingId: meeting.id },
      { action: 'say', text: 'sab se acha naam?', agentId: MUSE },
    );
  });

  it('sends sooner once the browser is sure that the words are final', async () => {
    render(<MeetingRoom initial={meeting} withoutPermission={[]} />);
    press('Speak');
    const final = Object.assign([{ transcript: 'kaunsa naam?' }], { isFinal: true });
    act(() => FakeRecognition.current?.onresult?.({ results: [final] }));
    await passes(600);
    expect(actInMeetingAction).not.toHaveBeenCalled();
    await passes(200);
    expect(actInMeetingAction).toHaveBeenCalledOnce();
  });

  it('asks only the agent that is called by name, and everyone when nobody is', async () => {
    render(<MeetingRoom initial={meeting} withoutPermission={[]} />);
    expect(
      screen.getByText('Press Speak. Begin with a name to ask only that agent.'),
    ).toBeVisible();
    press('Speak');
    act(() => FakeRecognition.current?.hear('Claude aap batao'));
    expect(screen.getByText('You, only to My Claude')).toBeVisible();
    await passes(1_600);
    expect(actInMeetingAction).toHaveBeenLastCalledWith(expect.anything(), {
      action: 'say',
      text: 'Claude aap batao',
      agentId: CLAUDE,
    });
    press('Speak');
    act(() => FakeRecognition.current?.hear('sab se acha naam?'));
    expect(screen.getByText('sab se acha naam?')).toBeVisible();
    expect(screen.queryByText(/only to/)).toBeNull();
    await passes(1_600);
    expect(actInMeetingAction).toHaveBeenLastCalledWith(expect.anything(), {
      action: 'say',
      text: 'sab se acha naam?',
      agentId: null,
      rounds: 3,
    });
  });

  it('lets the person choose five rounds, and asks an older API for nothing it does not know', async () => {
    const { unmount } = render(<MeetingRoom initial={meeting} withoutPermission={[]} />);
    expect(screen.getByRole('radio', { name: '3' })).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: '5' }));
    expect(screen.getByText('5 answers')).toBeVisible();
    press('Speak');
    act(() => FakeRecognition.current?.hear('kaunsa naam?'));
    await passes(1_600);
    const said = { action: 'say', text: 'kaunsa naam?', agentId: null };
    expect(actInMeetingAction).toHaveBeenLastCalledWith(expect.anything(), { ...said, rounds: 5 });
    unmount();

    answerWith({ maxRounds: 0 });
    render(<MeetingRoom initial={{ ...meeting, maxRounds: 0 }} withoutPermission={[]} />);
    expect(screen.getByText(/The server is older than this page/)).toBeVisible();
    expect(screen.queryByRole('radio')).toBeNull();
    press('Speak');
    act(() => FakeRecognition.current?.hear('kaunsa naam?'));
    await passes(1_600);
    expect(actInMeetingAction).toHaveBeenLastCalledWith(expect.anything(), said);
  });

  it('asks for one answer each when the agents should not discuss, also for typed words', async () => {
    render(<MeetingRoom initial={meeting} withoutPermission={[]} />);
    fireEvent.click(screen.getByRole('radio', { name: '1' }));
    press('More');
    fireEvent.change(screen.getByLabelText('Who should answer?'), { target: { value: MUSE } });
    expect(screen.queryByRole('radio')).toBeNull();
    press('Chat');
    fireEvent.change(screen.getByLabelText('Or type'), { target: { value: 'Everyone, why?' } });
    press('Send');
    await passes(0);
    expect(actInMeetingAction).toHaveBeenLastCalledWith(expect.anything(), {
      action: 'say',
      text: 'Everyone, why?',
      agentId: null,
      rounds: 1,
    });
  });

  it('can stop a discussion, and lets the person cut in while agents go on', async () => {
    const [first, second] = meeting.participants;
    if (!first || !second) throw new Error('missing participant');
    const discussing = {
      participants: [
        { ...first, waitingTurn: 'open' as const },
        { ...second, state: 'listening' as const, waitingTurn: 'queued' as const },
      ],
    };
    answerWith(discussing);
    render(<MeetingRoom initial={{ ...meeting, ...discussing }} withoutPermission={[]} />);
    press('Speak');
    const recognition = FakeRecognition.current;
    answerWith({ ...discussing, entries: [entry(5, 'Orbit.')] });
    await passes(1_100);
    // The answer that comes meanwhile neither closes the microphone nor talks over the person.
    expect(recognition?.abort).not.toHaveBeenCalled();
    expect(synthesis.spoken).toEqual([]);
    act(() => recognition?.onend?.());
    press('Stop here');
    await passes(0);
    expect(actInMeetingAction).toHaveBeenLastCalledWith(expect.anything(), { action: 'stop' });
  });

  describe('with non-stop', () => {
    const both = meeting.participants.map((agent) => ({ ...agent, state: 'listening' as const }));
    const rounds = () =>
      vi.mocked(actInMeetingAction).mock.calls.filter(([, { action }]) => action === 'discuss');
    const answers = (from: number, count: number) =>
      Array.from({ length: count }, (_, index) => entry(from + index, `Point ${from + index}`));
    /** Gives these answers once, as the server does. */
    const answerOnce = (entries: MeetingEntry[]) => {
      answerWith({ participants: both, entries });
    };
    /** The round that was asked for is under way. */
    const thinking = () => {
      answerWith({
        participants: both.map((agent) => ({ ...agent, waitingTurn: 'open' as const })),
      });
    };
    const ask = async (words: string) => {
      press('Speak');
      act(() => FakeRecognition.current?.hear(words));
      await passes(1_500);
    };
    beforeEach(() => {
      synthesis.voices = [];
      answerOnce(answers(1, 2));
      render(<MeetingRoom initial={{ ...meeting, participants: both }} withoutPermission={[]} />);
      fireEvent.click(screen.getByRole('radio', { name: 'Non-stop' }));
    });

    it('asks for one round after the other until the person stops it', async () => {
      await ask('kaunsa naam?');
      expect(actInMeetingAction).toHaveBeenLastCalledWith(
        expect.anything(),
        expect.objectContaining({ action: 'say', rounds: 2 }),
      );
      thinking();
      await passes(300);
      expect(rounds()).toHaveLength(1);
      expect(rounds()[0]?.[1]).toEqual({ action: 'discuss', rounds: 1 });
      expect(screen.getByText('2 of 30 answers')).toBeVisible();
      answerOnce(answers(3, 2));
      await passes(600);
      thinking();
      await passes(300);
      expect(rounds()).toHaveLength(2);

      press('Stop here');
      answerOnce(answers(5, 2));
      await passes(10_000);
      expect(rounds()).toHaveLength(2);
      press('Keep talking');
      await passes(0);
      expect(rounds()).toHaveLength(3);
    });

    it('stops after 30 answers, and when a round brings none', async () => {
      answerOnce(answers(1, 30));
      await ask('kaunsa naam?');
      await passes(10_000);
      expect(rounds()).toHaveLength(0);
      expect(screen.getByRole('alert')).toHaveTextContent('have given 30 answers');

      answerOnce(answers(31, 2));
      await ask('aur?');
      await passes(20_000);
      expect(rounds()).toHaveLength(1);
    });

    it('waits while the person speaks, and leaves the floor to an agent that is called', async () => {
      await ask('kaunsa naam?');
      thinking();
      await passes(300);
      press('Speak');
      answerOnce(answers(3, 2));
      await passes(8_000);
      expect(rounds()).toHaveLength(1);
      act(() => FakeRecognition.current?.hear('Muse aap batao'));
      await passes(1_500);
      answerOnce(answers(5, 1));
      await passes(10_000);
      expect(rounds()).toHaveLength(1);
      expect(localStorage.getItem('meeting-rounds')).toBe('non-stop');
    });
  });

  it('reads a new answer aloud once and shows speaking only while it is heard', async () => {
    render(<MeetingRoom initial={meeting} withoutPermission={[]} />);
    answerWith({ entries: [entry(5, 'Orbit acha hai. Chhota hai.')] });
    await passes(3_100);
    expect(synthesis.spoken.map(({ text }) => text)).toEqual(['Orbit acha hai.']);
    expect(row('My Muse').queryByText('Speaking…')).toBeNull();
    act(() => synthesis.spoken[0]?.onstart?.());
    expect(row('My Muse').getByText('Speaking…')).toBeVisible();
    expect(screen.getByText('Orbit acha hai.')).toBeVisible();
    act(() => synthesis.spoken[0]?.onend?.());
    act(() => synthesis.spoken[1]?.onend?.());
    expect(row('My Muse').queryByText('Speaking…')).toBeNull();
    // The same entry in a later answer is neither shown nor read again.
    await passes(3_100);
    expect(synthesis.spoken).toHaveLength(2);
    press('Chat');
    expect(
      within(screen.getByRole('log')).getAllByText('Orbit acha hai. Chhota hai.'),
    ).toHaveLength(1);
    expect(screen.getByText('after 5.4 s')).toBeVisible();
  });

  it('does not read what was said before the page was opened', async () => {
    render(
      <MeetingRoom initial={{ ...meeting, entries: [entry(1, 'Old')] }} withoutPermission={[]} />,
    );
    await passes(3_100);
    expect(synthesis.spoken).toEqual([]);
  });

  it('closes the microphone while an agent speaks and opens it again when asked to', async () => {
    render(<MeetingRoom initial={meeting} withoutPermission={[]} />);
    press('More');
    fireEvent.click(screen.getByLabelText('Open the microphone again after each answer'));
    await passes(500);
    const first = FakeRecognition.current;
    expect(screen.getByRole('button', { name: 'Done, send' })).toBeVisible();
    answerWith({ entries: [entry(5, 'Orbit.')] });
    await passes(3_100);
    expect(first?.abort).toHaveBeenCalled();
    act(() => synthesis.spoken[0]?.onstart?.());
    await passes(2_000);
    expect(FakeRecognition.current).toBe(first);
    act(() => synthesis.spoken[0]?.onend?.());
    await passes(500);
    expect(FakeRecognition.current).not.toBe(first);
    expect(actInMeetingAction).not.toHaveBeenCalled();
  });

  describe('with natural voices', () => {
    const sources: { onended: (() => void) | null; start: () => void; stop: () => void }[] = [];
    const load = vi.fn<(address: string, init: RequestInit) => Promise<Response>>();
    const wanted = () =>
      load.mock.calls.map(([, init]) => JSON.parse(init.body as string) as unknown);

    beforeEach(() => {
      sources.length = 0;
      vi.stubGlobal(
        'AudioContext',
        class {
          state = 'running';
          destination = {};
          resume = () => Promise.resolve();
          close = () => Promise.resolve();
          decodeAudioData = (data: ArrayBuffer) => Promise.resolve(data);
          createBufferSource = () => {
            const source = { onended: null, connect: vi.fn(), start: vi.fn(), stop: vi.fn() };
            sources.push(source);
            return source;
          };
        },
      );
      load.mockReset().mockImplementation(() => Promise.resolve(new Response('sound')));
      const answered = { ...meeting, naturalVoices: true, entries: [entry(5, 'Orbit. Chhota.')] };
      vi.stubGlobal(
        'fetch',
        vi.fn((address: string, init: RequestInit) =>
          address.endsWith('/speech')
            ? load(address, init)
            : Promise.resolve(Response.json(answered)),
        ),
      );
    });

    it('plays each sentence in turn, and stops when the person cuts in', async () => {
      render(<MeetingRoom initial={{ ...meeting, naturalVoices: true }} withoutPermission={[]} />);
      await passes(3_100);
      expect(sources).toHaveLength(1);
      expect(row('My Muse').getByText('Speaking…')).toBeVisible();
      expect(screen.getByText('Orbit.')).toBeVisible();
      const { id: entryId } = entry(5, '');
      expect(wanted()).toEqual([
        { entryId, part: 0, voice: 'Kore' },
        { entryId, part: 1, voice: 'Kore' },
      ]);
      act(() => sources[0]?.onended?.());
      await passes(0);
      expect(screen.getByText('Chhota.')).toBeVisible();
      press('Interrupt and speak');
      expect(sources[1]?.stop).toHaveBeenCalled();
      await passes(0);
      expect(synthesis.spoken).toEqual([]);
    });

    it('goes on with the voice of the browser when they fail, and says so', async () => {
      load.mockImplementation(() => Promise.resolve(new Response(null, { status: 429 })));
      render(<MeetingRoom initial={{ ...meeting, naturalVoices: true }} withoutPermission={[]} />);
      await passes(3_100);
      expect(synthesis.spoken.map(({ text }) => text)).toEqual(['Orbit.']);
      expect(screen.getByText(/Natural voices do not work right now/)).toBeVisible();
      press('More');
      expect(screen.getByLabelText('Natural voices')).not.toBeChecked();
      fireEvent.click(screen.getByLabelText('Natural voices'));
      expect(screen.queryByText(/Natural voices do not work right now/)).toBeNull();
      expect(screen.getByLabelText('My Claude')).toHaveValue('Puck');
    });
  });

  it('says plainly who is missing and what this browser cannot do', () => {
    synthesis.voices = [{ name: 'Kalpana', lang: 'hi-IN', voiceURI: 'kalpana' }];
    vi.stubGlobal('webkitSpeechRecognition', undefined);
    render(<MeetingRoom initial={meeting} withoutPermission={[CLAUDE]} />);
    expect(row('My Claude').getByText('Cannot join yet')).toBeVisible();
    expect(screen.getByText(/My Claude has no permission for meetings/)).toBeVisible();
    expect(screen.getByText(/No voice for this language in this browser/)).toBeVisible();
    expect(screen.getByText(/cannot turn speech into text/)).toBeVisible();
    press('Chat');
    expect(screen.getByLabelText('Or type')).toBeVisible();
    press('More');
    expect(screen.getByText('Stayed 2 min · 2 answers · 6.2 s on average')).toBeVisible();
  });

  it('ends the meeting only after a second press', async () => {
    render(<MeetingRoom initial={meeting} withoutPermission={[]} />);
    press('End');
    press('Stay');
    expect(endMeetingAction).not.toHaveBeenCalled();
    press('End');
    answerWith({ live: false });
    press('End meeting');
    await passes(0);
    expect(endMeetingAction).toHaveBeenCalledOnce();
    expect(screen.getByText('Ended')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'End' })).toBeNull();
  });

  it('waits for the minutes after the end and shows them without reading them aloud', async () => {
    render(
      <MeetingRoom
        initial={{ ...meeting, entries: [entry(1, 'Orbit.')] }}
        withoutPermission={[]}
      />,
    );
    answerWith({ live: false, minutesBy: 'My Muse' });
    await passes(3_100);
    expect(screen.getByText(/My Muse is writing the minutes/)).toBeVisible();
    answerWith({
      live: false,
      entries: [{ ...entry(2, 'Decided: Orbit.'), kind: 'summary', isMinutes: true }],
    });
    await passes(3_100);
    const minutes = within(screen.getByRole('region', { name: 'Minutes' }));
    expect(minutes.getByText('Decided: Orbit.')).toBeVisible();
    expect(minutes.getByText('Written by My Muse')).toBeVisible();
    expect(synthesis.spoken).toEqual([]);
    const requests = vi.mocked(fetch).mock.calls.length;
    await passes(10_000);
    expect(vi.mocked(fetch).mock.calls).toHaveLength(requests);
  });

  it('never presents a summary or nothing as minutes', () => {
    const ended = { ...meeting, live: false };
    const summary = { ...entry(1, 'So far: Orbit.'), kind: 'summary' as const };
    const { rerender } = render(
      <MeetingRoom key="a" initial={{ ...ended, entries: [summary] }} withoutPermission={[]} />,
    );
    expect(screen.getByText('Summary by My Muse, asked for during the meeting')).toBeVisible();
    rerender(
      <MeetingRoom
        key="b"
        initial={{ ...ended, entries: [entry(1, 'Orbit.')] }}
        withoutPermission={[]}
      />,
    );
    expect(screen.getByText(/No minutes. No agent stayed/)).toBeVisible();
  });

  it('offers no controls once the meeting has ended', () => {
    render(<MeetingRoom initial={{ ...meeting, live: false }} withoutPermission={[]} />);
    expect(screen.getByText('Ended')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Speak' })).toBeNull();
    expect(screen.queryByLabelText('Or type')).toBeNull();
  });
});

describe('what is kept from meetings', () => {
  const memory: MeetingMemory = {
    meetingId: meeting.id,
    organizationId: ORGANIZATION,
    topic: 'Naam',
    language: 'en-US',
    createdAt: meeting.createdAt,
    agentId: MUSE,
    agentName: 'My Muse',
    minutes: null,
    minutesBy: null,
    statementCount: 31,
    statements: [{ id: meeting.id, body: '<b>Orbit</b>', createdAt: meeting.createdAt }],
  };

  it('shows the words of an agent as plain text and says when some are left out', () => {
    render(<MeetingMemorySection name="Muse" memory={{ ok: true, value: [memory] }} />);
    expect(screen.getByText('<b>Orbit</b>')).toBeVisible();
    expect(screen.getByText(/The last 1. The rest is in the meeting/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Open the whole meeting' })).toHaveAttribute(
      'href',
      `/meetings/${ORGANIZATION}/${meeting.id}`,
    );
  });

  it('tells an empty memory from one that could not be loaded', () => {
    const { rerender } = render(
      <MeetingMemorySection name="Muse" memory={{ ok: true, value: [] }} />,
    );
    expect(screen.getByText(/Nothing yet/)).toBeVisible();
    rerender(<MeetingMemorySection name="Muse" memory={{ ok: false }} />);
    expect(screen.getByText(/could not be loaded/)).toBeVisible();
  });

  it('shows the last minutes, and nothing before the first meeting', () => {
    const { container, rerender } = render(<LastMinutes last={{ ok: true, value: null }} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<LastMinutes last={{ ok: true, value: { ...memory, minutesBy: 'My Muse' } }} />);
    expect(screen.getByText(/My Muse is writing the minutes/)).toBeVisible();
    rerender(<LastMinutes last={{ ok: false }} />);
    expect(screen.getByText(/could not be loaded/)).toBeVisible();
  });
});
