'use client';

import {
  MAX_SPOKEN_LENGTH,
  type Meeting,
  type MeetingAction,
  type MeetingEntry,
} from '@platform/contracts';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { actInMeetingAction } from '@/app/(dashboard)/meetings/actions';
import { addresseeOf } from '@/lib/speech/addressee';
import { MICROPHONE_OFF, Microphone, canListen } from '@/lib/speech/microphone';
import { SILENT, Speaker, voicesFor } from '@/lib/speech/speaker';
import { useVoices } from '@/lib/speech/use-voices';
import { useMeeting } from './use-meeting';

const never = () => () => undefined;
/** Lets the sound of the last word fade before the microphone opens. */
const REOPEN_MS = 400;

export type Conversation = ReturnType<typeof useConversation>;

/** Joins the meeting's data with the browser's voices and microphone. */
export function useConversation(initial: Meeting) {
  const [speaker] = useState(() => new Speaker());
  const [microphone] = useState(() => new Microphone());
  const speech = useSyncExternalStore(speaker.subscribe, speaker.state, () => SILENT);
  const mic = useSyncExternalStore(microphone.subscribe, microphone.state, () => MICROPHONE_OFF);
  const microphoneAvailable = useSyncExternalStore(never, canListen, () => false);

  const { id, organizationId, language } = initial;
  const voices = voicesFor(useVoices(), language);
  const [chosenVoices, setChosenVoices] = useState<Readonly<Record<string, string>>>({});
  const [readAloud, setReadAloud] = useState(true);
  const [handsFree, setHandsFree] = useState(false);
  /** Whether agents answer each other when everyone is asked. */
  const [discussing, setDiscussing] = useState(true);
  /** Whether the person opened the microphone, rather than the page after an answer. */
  const [cutIn, setCutIn] = useState(false);
  /** Null asks everyone. Calling an agent by name goes before this. */
  const [target, setTarget] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const positionOf = (agentId: string) =>
    Math.max(
      initial.participants.findIndex((participant) => participant.agentId === agentId),
      0,
    );
  const voiceOf = (agentId: string): SpeechSynthesisVoice | undefined =>
    voices.find(({ voiceURI }) => voiceURI === chosenVoices[agentId]) ??
    voices[positionOf(agentId) % Math.max(voices.length, 1)];

  const readEntries = (entries: MeetingEntry[]) => {
    // The person has the floor. What an agent says meanwhile stands in the chat.
    if (!readAloud || (mic.listening && (cutIn || mic.heard))) return;
    for (const { fromAgent, agentId, body, isMinutes } of entries) {
      const voice = agentId ? voiceOf(agentId) : undefined;
      // Minutes are there to read. The person has already left the conversation.
      if (!fromAgent || !agentId || !voice || isMinutes) continue;
      // Otherwise the microphone would hear the agent and send its words as the person's.
      microphone.cancel();
      const pitch = 1 - Math.floor(positionOf(agentId) / voices.length) * 0.2;
      speaker.say({ agentId, text: body, language, voice, pitch });
    }
  };
  const { meeting, busy, refresh, offline } = useMeeting(initial, readEntries);

  const act = useCallback(
    async (action: MeetingAction): Promise<boolean> => {
      setSending(true);
      setNotice(null);
      try {
        const { error, asked } = await actInMeetingAction(
          { organizationId, meetingId: id },
          action,
        );
        if (error !== null) setNotice(error);
        else if (asked === 0 && action.action !== 'stop')
          setNotice('No agent that you asked is in the meeting now.');
        await refresh();
        return error === null;
      } catch {
        setNotice('That was not sent. Check your connection and try again.');
        return false;
      } finally {
        setSending(false);
      }
    },
    [organizationId, id, refresh],
  );

  /** Whom these words go to, and whether that is because of a name in them. */
  const recipientOf = useCallback(
    (text: string): { agentId: string | null; called: boolean } => {
      const addressee = addresseeOf(text, initial.participants);
      if (addressee === null) return { agentId: target, called: false };
      if (addressee === 'everyone') return { agentId: null, called: false };
      return { agentId: addressee.agentId, called: true };
    },
    [initial.participants, target],
  );
  const say = useCallback(
    (text: string) => {
      const { agentId } = recipientOf(text);
      // Left out, it is a discussion. An API from before that also accepts it then.
      const rounds = agentId === null && !discussing ? { rounds: 1 } : {};
      return act({ action: 'say', text, agentId, ...rounds });
    },
    [act, recipientOf, discussing],
  );

  const open = useCallback(() => {
    speaker.stop();
    microphone.start(language, (text) => {
      void say(text.slice(0, MAX_SPOKEN_LENGTH));
    });
  }, [speaker, microphone, language, say]);
  const listen = () => {
    setCutIn(true);
    open();
  };

  const quiet = !speech.busy && !busy && !sending && !mic.listening;
  const reopen = handsFree && meeting.live && quiet && mic.problem === null;
  useEffect(() => {
    if (!reopen) return;
    const timer = setTimeout(() => {
      setCutIn(false);
      open();
    }, REOPEN_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [reopen, open]);

  useEffect(
    () => () => {
      speaker.stop();
      microphone.cancel();
    },
    [speaker, microphone],
  );

  const silence = () => {
    setHandsFree(false);
    speaker.stop();
    microphone.cancel();
  };

  /** Ends a discussion early. The agent that is thinking may still finish. */
  const stopDiscussion = () => {
    speaker.stop();
    return act({ action: 'stop' });
  };

  return {
    meeting,
    busy,
    offline,
    refresh,
    act,
    say,
    recipientOf,
    stopDiscussion,
    discussing,
    setDiscussing,
    sending,
    notice,
    target,
    setTarget,
    mic,
    microphoneAvailable,
    listen,
    finishListening: () => {
      microphone.finish();
    },
    silence,
    speakingAgentId: speech.agentId,
    spokenWords: speech.text,
    voices,
    voiceOf,
    chooseVoice: (agentId: string, voiceUri: string) => {
      setChosenVoices((known) => ({ ...known, [agentId]: voiceUri }));
    },
    readAloud,
    setReadAloud: (on: boolean) => {
      setReadAloud(on);
      if (!on) speaker.stop();
    },
    handsFree,
    setHandsFree: (on: boolean) => {
      setHandsFree(on);
      if (!on) microphone.cancel();
    },
  };
}
