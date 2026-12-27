import type { MeetingParticipant } from '@platform/contracts';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';

interface VoiceSettingsProps {
  participants: MeetingParticipant[];
  voices: SpeechSynthesisVoice[];
  voiceOf: (agentId: string) => SpeechSynthesisVoice | undefined;
  onChange: (agentId: string, voiceUri: string) => void;
}

/** Which of the browser's voices each agent gets. */
export function VoiceSettings({ participants, voices, voiceOf, onChange }: VoiceSettingsProps) {
  return (
    <details className="text-sm">
      <summary className="min-h-11 cursor-pointer py-3 font-medium">Choose the voices</summary>
      <div className="space-y-3">
        {participants.map(({ agentId, name }) => (
          <div key={agentId} className="space-y-1.5">
            <Label htmlFor={`voice-${agentId}`}>{name}</Label>
            <Select
              id={`voice-${agentId}`}
              value={voiceOf(agentId)?.voiceURI}
              onChange={({ target }) => {
                onChange(agentId, target.value);
              }}
            >
              {voices.map((voice) => (
                <option key={voice.voiceURI} value={voice.voiceURI}>
                  {voice.name}
                </option>
              ))}
            </Select>
          </div>
        ))}
      </div>
    </details>
  );
}
