import { NATURAL_VOICES, naturalVoiceSchema, type MeetingParticipant } from '@platform/contracts';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import type { Conversation } from './use-conversation';

interface VoiceSelectProps {
  participant: MeetingParticipant;
  value: string | undefined;
  options: readonly { value: string; name: string }[];
  onChange: (value: string) => void;
}

function VoiceSelect({ participant, value, options, onChange }: VoiceSelectProps) {
  const id = `voice-${participant.agentId}`;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{participant.name}</Label>
      <Select
        id={id}
        value={value}
        onChange={({ target }) => {
          onChange(target.value);
        }}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.name}
          </option>
        ))}
      </Select>
    </div>
  );
}

/** Which voice each agent gets, natural or from the browser. */
export function VoiceSettings({ conversation }: { conversation: Conversation }) {
  const { meeting, natural, voices, voiceOf, chooseVoice } = conversation;
  if (!natural?.on && voices.length === 0) return null;
  return (
    <details className="rounded-2xl border bg-card px-5 text-sm shadow-raised">
      <summary className="min-h-11 cursor-pointer py-3 font-medium">Choose the voices</summary>
      <div className="space-y-3 pb-5">
        {meeting.participants.map((participant) => {
          const { agentId } = participant;
          return natural?.on ? (
            <VoiceSelect
              key={agentId}
              participant={participant}
              value={natural.voiceOf(agentId)}
              options={NATURAL_VOICES.map((name) => ({ value: name, name }))}
              onChange={(value) => {
                natural.choose(agentId, naturalVoiceSchema.parse(value));
              }}
            />
          ) : (
            <VoiceSelect
              key={agentId}
              participant={participant}
              value={voiceOf(agentId)?.voiceURI}
              options={voices.map(({ voiceURI, name }) => ({ value: voiceURI, name }))}
              onChange={(value) => {
                chooseVoice(agentId, value);
              }}
            />
          );
        })}
      </div>
    </details>
  );
}
