'use client';

import {
  DISCUSSION_ROUNDS,
  MAX_SPOKEN_LENGTH,
  NATURAL_VOICES,
  type Meeting,
  type MeetingAction,
  type MeetingEntry,
  type NaturalVoice,
} from '@platform/contracts';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { actInMeetingAction } from '@/app/(dashboard)/meetings/actions';
import { addresseeOf } from '@/lib/speech/addressee';
import { MICROPHONE_OFF, Microphone, canListen } from '@/lib/speech/microphone';
import { loadSpeech } from '@/lib/speech/natural-voice';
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
  const [chosenNatural, setChosenNatural] = useState<Readonly<Record<string, NaturalVoice>>>({});
  const [wantsNatural, setWantsNatural] = useState(true);
  const [readAloud, setReadAloud] = useState(true);
  const [handsFree, setHandsFree] = useState(false);
  /** How often each agent speaks when everyone is asked. */
  const [rounds, setRounds] = useState(DISCUSSION_ROUNDS);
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

  const naturalVoiceOf = (agentId: string): NaturalVoice =>
    chosenNatural[agentId] ??
    NATURAL_VOICES[positionOf(agentId) % NATURAL_VOICES.length] ??
    NATURAL_VOICES[0];
  const natural = initial.naturalVoices && wantsNatural && !speech.soundFailed;

  const readEntries = (entries: MeetingEntry[]) => {
    // The person has the floor. What an agent says meanwhile stands in the chat.
    if (!readAloud || (mic.listening && (cutIn || mic.heard))) return;
    for (const { id: entryId, fromAgent, agentId, body, isMinutes } of entries) {
      const voice = agentId ? voiceOf(agentId) : undefined;
      // Minutes are there to read. The person has already left the conversation.
      if (!fromAgent || !agentId || !(voice || natural) || isMinutes) continue;
      // Otherwise the microphone would hear the agent and send its words as the person's.
      microphone.cancel();
      const pitch = 1 - Math.floor(positionOf(agentId) / Math.max(voices.length, 1)) * 0.2;
      const naturalVoice = naturalVoiceOf(agentId);
      const sound = natural
        ? (part: number, signal: AbortSignal) =>
            loadSpeech(
              `/api/meetings/${organizationId}/${id}`,
              { entryId, part, voice: naturalVoice },
              signal,
            )
        : undefined;
      speaker.say({ agentId, text: body, language, voice, pitch, sound });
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
      // An older API refuses what it does not know, and then nothing would be said at all.
      const chosen = agentId === null && initial.maxRounds > 0 ? { rounds } : {};
      return act({ action: 'say', text, agentId, ...chosen });
    },
    [act, recipientOf, rounds, initial.maxRounds],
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

  useEffect(() => {
    if (!initial.naturalVoices) return;
    document.addEventListener('pointerdown', speaker.unlock);
    document.addEventListener('keydown', speaker.unlock);
    return () => {
      document.removeEventListener('pointerdown', speaker.unlock);
      document.removeEventListener('keydown', speaker.unlock);
    };
  }, [initial.naturalVoices, speaker]);

  useEffect(
    () => () => {
      speaker.close();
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
    rounds,
    setRounds,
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
    /** Null when this server has none. */
    natural: initial.naturalVoices
      ? {
          on: natural,
          failed: speech.soundFailed,
          turn: (on: boolean) => {
            if (on) speaker.retrySound();
            setWantsNatural(on);
          },
          voiceOf: naturalVoiceOf,
          choose: (agentId: string, voice: NaturalVoice) => {
            setChosenNatural((known) => ({ ...known, [agentId]: voice }));
          },
        }
      : null,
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
